import { CloudFrontClient, CreateInvalidationCommand } from '@aws-sdk/client-cloudfront'
import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client, S3ServiceException } from '@aws-sdk/client-s3'
import { randomUUID } from 'node:crypto'
import { createPresignedPost } from './post-policy.js'
import { grantSeconds } from './media.js'
import type { MediaStore, StoredAudio } from './media.js'

const publicCacheControl = 'public,max-age=86400'

export function createS3Media(bucket: string, distributionId?: string): MediaStore {
  const s3 = new S3Client()
  const cloudfront = distributionId ? new CloudFrontClient() : undefined
  return {
    async grant(key, bytes, contentType) {
      const target = await createPresignedPost(s3, {
        bucket,
        key,
        expiresAt: Math.floor(Date.now() / 1000) + grantSeconds,
        size: bytes,
        contentType,
      })
      return target
    },
    async head(key) {
      try {
        const object = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
        if (!object.VersionId || object.VersionId === 'null' || object.ContentLength === undefined) {
          throw new Error('Upload staging requires versioned S3 storage')
        }
        return { version: object.VersionId, size: object.ContentLength }
      } catch (error) {
        // Without bucket listing permission, a missing object can also return 403.
        if (error instanceof S3ServiceException && [403, 404].includes(error.$metadata.httpStatusCode ?? 0)) return
        throw error
      }
    },
    async read(key, version, offset, bytes) {
      const result = await s3.send(new GetObjectCommand({
        Bucket: bucket, Key: key, VersionId: version, Range: `bytes=${offset}-${offset + bytes - 1}`,
      }))
      if (!result.Body) throw new Error('S3 returned an empty media range')
      return result.Body.transformToByteArray()
    },
    async copy(source, version, destination, contentType) {
      const path = [bucket, ...source.split('/')].map(encodeURIComponent).join('/')
      await s3.send(new CopyObjectCommand({
        Bucket: bucket,
        Key: destination,
        CopySource: version ? `${path}?versionId=${encodeURIComponent(version)}` : path,
        MetadataDirective: 'REPLACE',
        ContentType: contentType,
        CacheControl: destination.startsWith('public/') ? publicCacheControl : 'private,no-store',
      }))
    },
    async put(key, bytes, contentType) {
      await s3.send(new PutObjectCommand({
        Bucket: bucket, Key: key, Body: bytes, ContentType: contentType,
        CacheControl: key.startsWith('public/') ? publicCacheControl : 'private,no-store',
      }))
    },
    async remove(key) {
      // Versioned buckets keep prior versions; this unlists the current object.
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
    },
    async invalidate(paths) {
      if (!cloudfront || !paths.length) return
      await cloudfront.send(new CreateInvalidationCommand({
        DistributionId: distributionId,
        InvalidationBatch: { CallerReference: randomUUID(), Paths: { Quantity: paths.length, Items: paths } },
      }))
    },
  }
}
