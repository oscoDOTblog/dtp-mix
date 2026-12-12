import { CopyObjectCommand, GetObjectCommand, HeadObjectCommand, S3Client, S3ServiceException } from '@aws-sdk/client-s3'
import { createPresignedPost } from './post-policy.js'
import { grantSeconds, stagingKey } from './media.js'
import type { MediaStore } from './media.js'

export function createS3Media(bucket: string): MediaStore {
  const s3 = new S3Client()
  return {
    async grant(id, bytes) {
      const target = await createPresignedPost(s3, {
        bucket,
        key: stagingKey(id),
        expiresAt: Math.floor(Date.now() / 1000) + grantSeconds,
        size: bytes,
        contentType: 'audio/mpeg',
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
      if (!result.Body) throw new Error('S3 returned an empty audio range')
      return result.Body.transformToByteArray()
    },
    async copy(source, version, destination) {
      const path = [bucket, ...source.split('/')].map(encodeURIComponent).join('/')
      await s3.send(new CopyObjectCommand({
        Bucket: bucket,
        Key: destination,
        CopySource: `${path}?versionId=${encodeURIComponent(version)}`,
        MetadataDirective: 'REPLACE',
        ContentType: 'audio/mpeg',
        CacheControl: destination.startsWith('public/') ? 'public,max-age=31536000,immutable' : 'private,no-store',
      }))
    },
  }
}
