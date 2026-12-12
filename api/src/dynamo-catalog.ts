import { DeleteCommand, GetCommand, PutCommand, QueryCommand, TransactWriteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import type { DynamoDBDocumentClient, QueryCommandOutput } from '@aws-sdk/lib-dynamodb'
import type { ArtistProfile, PublicSiteSettings } from '@dtp-mix/shared'
import type { CatalogStore, TrackRecord, UploadRecord } from './catalog.js'
import { trackOrder } from './catalog.js'

const profileKey = { PK: 'SITE', SK: 'PROFILE' }
const settingsKey = { PK: 'SITE', SK: 'SETTINGS' }
const imageCounterKey = { PK: 'SITE', SK: 'IMAGES' }
const trackKey = (id: string) => ({ PK: 'TRACKS', SK: `TRACK#${id}` })
const slugKey = (slug: string) => ({ PK: `SLUG#${slug}`, SK: 'META' })
const uploadKey = (id: string) => ({ PK: `UPLOAD#${id}`, SK: 'META' })

function isConditionalFailure(error: unknown) {
  return error instanceof Error && error.name === 'ConditionalCheckFailedException'
}

export function createDynamoCatalog(db: DynamoDBDocumentClient, table: string): CatalogStore {
  async function get<T>(key: { PK: string; SK: string }) {
    const result = await db.send(new GetCommand({ TableName: table, Key: key, ConsistentRead: true }))
    return result.Item?.data as T | undefined
  }

  async function put<T>(key: { PK: string; SK: string }, data: T) {
    await db.send(new PutCommand({ TableName: table, Item: { ...key, data } }))
  }

  return {
    getProfile: () => get<ArtistProfile>(profileKey),
    saveProfile: (profile) => put(profileKey, profile),
    getSettings: () => get<PublicSiteSettings>(settingsKey),
    saveSettings: (settings) => put(settingsKey, settings),
    async listTracks() {
      const tracks: TrackRecord[] = []
      let start: QueryCommandOutput['LastEvaluatedKey']
      do {
        const page = await db.send(new QueryCommand({
          TableName: table,
          KeyConditionExpression: 'PK = :tracks AND begins_with(SK, :prefix)',
          ExpressionAttributeValues: { ':tracks': 'TRACKS', ':prefix': 'TRACK#' },
          ConsistentRead: true,
          ExclusiveStartKey: start,
        }))
        for (const item of page.Items ?? []) tracks.push(item.data as TrackRecord)
        start = page.LastEvaluatedKey
      } while (start)
      return tracks.sort(trackOrder)
    },
    async getTrack(slug) {
      const id = await get<string>(slugKey(slug))
      return id ? get<TrackRecord>(trackKey(id)) : undefined
    },
    getTrackById: (id) => get<TrackRecord>(trackKey(id)),
    saveTrack: (track) => put(trackKey(track.id), track),
    async deleteTrack(id, slug) {
      try {
        await db.send(new TransactWriteCommand({
          TransactItems: [
            { Delete: { TableName: table, Key: trackKey(id), ConditionExpression: 'attribute_exists(PK)' } },
            { Delete: { TableName: table, Key: slugKey(slug) } },
          ],
        }))
        return true
      } catch (error) {
        if (isConditionalFailure(error)) return false
        throw error
      }
    },
    async setTrackOrder(ids) {
      for (const [index, id] of ids.entries()) {
        await db.send(new UpdateCommand({
          TableName: table,
          Key: trackKey(id),
          UpdateExpression: 'SET #data.sortOrder = :order',
          ExpressionAttributeNames: { '#data': 'data' },
          ExpressionAttributeValues: { ':order': index },
        }))
      }
    },
    async nextImageVersion() {
      const counter = await db.send(new UpdateCommand({
        TableName: table,
        Key: imageCounterKey,
        UpdateExpression: 'ADD version :one',
        ExpressionAttributeValues: { ':one': 1 },
        ReturnValues: 'UPDATED_NEW',
      }))
      return Number(counter.Attributes?.version ?? 1)
    },
    async saveArtwork(id, artwork) {
      try {
        await db.send(new UpdateCommand({
          TableName: table,
          Key: uploadKey(id),
          ConditionExpression: 'attribute_exists(PK) AND attribute_not_exists(artwork) AND attribute_not_exists(completed)',
          UpdateExpression: 'SET artwork = :artwork',
          ExpressionAttributeValues: { ':artwork': artwork },
        }))
        return true
      } catch (error) {
        if (isConditionalFailure(error)) return false
        throw error
      }
    },
    async saveWaveform(trackId, waveformKey) {
      await db.send(new UpdateCommand({
        TableName: table,
        Key: trackKey(trackId),
        UpdateExpression: 'SET #data.waveformKey = :key',
        ExpressionAttributeNames: { '#data': 'data' },
        ExpressionAttributeValues: { ':key': waveformKey },
      }))
    },
    async createUpload(upload) {
      const { expiresAt, ...data } = upload
      await db.send(new PutCommand({
        TableName: table,
        Item: { ...uploadKey(upload.id), data, expiresAt },
        ConditionExpression: 'attribute_not_exists(PK)',
      }))
    },
    async getUpload(id) {
      const { Item: item } = await db.send(new GetCommand({
        TableName: table, Key: uploadKey(id), ConsistentRead: true,
      }))
      if (item) return { ...item.data, expiresAt: item.expiresAt, prepared: item.prepared, artwork: item.artwork, completed: item.completed } as UploadRecord
    },
    async prepareUpload(id, prepared) {
      try {
        await db.send(new UpdateCommand({
          TableName: table,
          Key: uploadKey(id),
          ConditionExpression: 'expiresAt > :now AND attribute_not_exists(prepared)',
          UpdateExpression: 'SET prepared = :audio',
          ExpressionAttributeValues: { ':now': Math.floor(Date.now() / 1000), ':audio': prepared },
        }))
        return true
      } catch (error) {
        if (isConditionalFailure(error)) return false
        throw error
      }
    },
    async commitUpload(id, track, summary) {
      try {
        await db.send(new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: table,
                Key: uploadKey(id),
                ConditionExpression: 'attribute_exists(prepared) AND attribute_not_exists(completed)',
                UpdateExpression: 'SET completed = :summary, expiresAt = :expires',
                ExpressionAttributeValues: { ':summary': summary, ':expires': Math.floor(Date.now() / 1000) + 86400 },
              },
            },
            {
              Put: {
                TableName: table,
                Item: { ...trackKey(track.id), data: track },
                ConditionExpression: 'attribute_not_exists(PK)',
              },
            },
            {
              Put: {
                TableName: table,
                Item: { ...slugKey(track.slug), data: track.id },
                ConditionExpression: 'attribute_not_exists(PK)',
              },
            },
          ],
        }))
        return true
      } catch (error) {
        if (error instanceof Error && error.name === 'TransactionCanceledException') return false
        throw error
      }
    },
    async cancelUpload(id) {
      try {
        await db.send(new DeleteCommand({
          TableName: table, Key: uploadKey(id), ConditionExpression: 'attribute_not_exists(prepared)',
        }))
        return true
      } catch (error) {
        if (isConditionalFailure(error)) return false
        throw error
      }
    },
  }
}
