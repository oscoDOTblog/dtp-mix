import { createHmac } from 'node:crypto'
import type { S3Client } from '@aws-sdk/client-s3'
import type { UploadGrant } from '@dtp-mix/shared'

interface PostPolicyCredentials {
  accessKeyId: string
  secretAccessKey: string
  sessionToken?: string
}

function hmac(key: Buffer | string, value: string) {
  return createHmac('sha256', key).update(value, 'utf8').digest()
}

/**
 * Creates an S3 presigned POST upload (browser form) without the
 * s3-presigned-post package, whose SDK dependency cannot be bundled for
 * Lambda. The signing follows the S3 SigV4 POST policy steps and is checked
 * against the worked example in the AWS SigV4 documentation.
 */
export async function createPresignedPost(
  client: S3Client,
  { bucket, key, expiresAt, size, contentType }: {
    bucket: string
    key: string
    expiresAt: number
    size: number
    contentType: string
  },
): Promise<UploadGrant['target']> {
  const [credentials, region] = await Promise.all([
    client.config.credentials() as Promise<PostPolicyCredentials>,
    typeof client.config.region === 'function' ? client.config.region() : Promise.resolve(client.config.region),
  ])
  const now = new Date()
  const signingDate = now.toISOString().slice(0, 10).replace(/-/g, '')
  const amzDate = `${signingDate}T000000Z`
  const credential = `${credentials.accessKeyId}/${signingDate}/${region}/s3/aws4_request`
  const conditions: (object | (string | number)[])[] = [
    { bucket },
    { 'x-amz-algorithm': 'AWS4-HMAC-SHA256' },
    { 'x-amz-credential': credential },
    { 'x-amz-date': amzDate },
    { 'Content-Type': contentType },
    ['eq', '$key', key],
    ['content-length-range', size, size],
  ]
  if (credentials.sessionToken) conditions.push({ 'x-amz-security-token': credentials.sessionToken })
  const policy = Buffer.from(JSON.stringify({ expiration: new Date(expiresAt * 1000).toISOString(), conditions }), 'utf8').toString('base64')
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${credentials.secretAccessKey}`, signingDate), region), 's3'), 'aws4_request')
  const target = {
    method: 'POST',
    url: `https://${bucket}.s3.${region}.amazonaws.com/`,
    fields: {
      key,
      policy,
      'x-amz-algorithm': 'AWS4-HMAC-SHA256',
      'x-amz-credential': credential,
      'x-amz-date': amzDate,
      'x-amz-signature': hmac(signingKey, policy).toString('hex'),
      'Content-Type': contentType,
      ...(credentials.sessionToken ? { 'x-amz-security-token': credentials.sessionToken } : {}),
    },
  } satisfies UploadGrant['target']
  return target
}
