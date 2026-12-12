import type { APIGatewayProxyHandlerV2, SQSHandler } from 'aws-lambda'
import { randomUUID } from 'node:crypto'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, DeleteCommand, GetCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm'
import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs'
import { createAuthHandler } from './auth.js'
import type { AuthStore } from './auth.js'
import { createCatalogHandler } from './catalog.js'
import { createDynamoCatalog } from './dynamo-catalog.js'
import { createS3Media } from './s3-media.js'

const db = DynamoDBDocumentClient.from(new DynamoDBClient(), { marshallOptions: { removeUndefinedValues: true } })
const ssm = new SSMClient()
const sqs = new SQSClient()
const table = process.env.DTP_MIX_TABLE
const origin = process.env.DTP_MIX_ORIGIN
const passwordParameter = process.env.DTP_MIX_PASSWORD_PARAMETER
const bucket = process.env.DTP_MIX_MEDIA_BUCKET
const queue = process.env.DTP_MIX_UPLOAD_QUEUE
const distributionId = process.env.DTP_MIX_DISTRIBUTION_ID
if (!table || !origin || !passwordParameter || !bucket || !queue) throw new Error('Missing DTP Mix API configuration')

const sessionKey = (hash: string) => ({ PK: `SESSION#${hash}`, SK: 'AUTH' })
const store: AuthStore = {
  async recordLoginAttempt(key, windowEnd) {
    const record = await db.send(new UpdateCommand({
      TableName: table,
      Key: { PK: `RATE#${key}`, SK: `LOGIN#${windowEnd}` },
      UpdateExpression: 'SET expiresAt = :expiration ADD attempts :one',
      ExpressionAttributeValues: { ':expiration': windowEnd, ':one': 1 },
      ReturnValues: 'UPDATED_NEW',
    }))
    return Number(record.Attributes?.attempts)
  },
  async createSession(hash, expiresAt) {
    await db.send(new PutCommand({ TableName: table, Item: { ...sessionKey(hash), expiresAt } }))
  },
  async getSessionExpiration(hash) {
    const session = await db.send(new GetCommand({ TableName: table, Key: sessionKey(hash), ConsistentRead: true }))
    return session.Item?.expiresAt
  },
  async deleteSession(hash) {
    await db.send(new DeleteCommand({ TableName: table, Key: sessionKey(hash) }))
  },
}

let cachedHash: { value?: string; refreshAt: number } | undefined
const auth = createAuthHandler({
  store,
  origin,
  secure: true,
  async getPasswordHash() {
    if (!cachedHash || Date.now() >= cachedHash.refreshAt) {
      const result = await ssm.send(new GetParameterCommand({ Name: passwordParameter, WithDecryption: true }))
      cachedHash = { value: result.Parameter?.Value, refreshAt: Date.now() + 60_000 }
    }
    return cachedHash.value
  },
})
const catalog = createCatalogHandler({
  store: createDynamoCatalog(db, table), media: createS3Media(bucket, distributionId), origin, isAdmin: auth.isAdmin,
  async enqueueUpload(id) {
    await sqs.send(new SendMessageCommand({
      QueueUrl: queue, MessageBody: id, MessageGroupId: id, MessageDeduplicationId: randomUUID(),
    }))
  },
})

export const processUpload: SQSHandler = async (event) => {
  for (const record of event.Records) await catalog.finalize(record.body)
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    const headers = new Headers()
    for (const [name, value] of Object.entries(event.headers)) if (value !== undefined) headers.set(name, value)
    if (event.cookies?.length) headers.set('Cookie', event.cookies.join('; '))
    const body = event.body && event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body
    const request = new Request(`${origin}${event.rawPath}`, {
      method: event.requestContext.http.method,
      headers,
      body,
    })
    const response = event.rawPath.startsWith('/api/auth/')
      ? await auth.handle(request, event.requestContext.http.sourceIp)
      : await catalog.handle(request)
    const cookies = response.headers.getSetCookie()
    response.headers.delete('Set-Cookie')
    return { statusCode: response.status, headers: Object.fromEntries(response.headers), cookies, body: await response.text() }
  } catch (error) {
    console.error(error)
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: JSON.stringify({ message: 'DTP Mix API unavailable.' }),
    }
  }
}
