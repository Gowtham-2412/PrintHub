import {
  GetObjectCommand,
  HeadObjectCommand,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import env from '../config/env.js';

const getB2Client = () => {
  const { endpoint, region, accessKeyId, secretAccessKey, bucket } = env.b2;
  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) {
    throw new Error('Backblaze B2 is not configured');
  }

  return new S3Client({
    endpoint,
    region,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
    forcePathStyle: true,
  });
};

export const configureB2Cors = async (allowedOrigins) => {
  const client = getB2Client();
  const origins = Array.from(
    new Set(
      allowedOrigins
        .map((origin) => origin.trim().replace(/\/+$/, ''))
        .filter(Boolean)
    )
  );

  await client.send(
    new PutBucketCorsCommand({
      Bucket: env.b2.bucket,
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedOrigins: origins,
            AllowedMethods: ['PUT', 'GET', 'HEAD'],
            AllowedHeaders: ['*'],
            ExposeHeaders: ['ETag', 'Content-Length'],
            MaxAgeSeconds: 3600,
          },
        ],
      },
    })
  );
};

const getObjectKey = (transferId, fileId) =>
  `transfers/${transferId}/${String(fileId).replace(/[^a-zA-Z0-9_-]/g, '_')}`;

export const createB2UploadUrls = async (transferId, files) => {
  const client = getB2Client();
  const signedUrls = [];

  for (const file of files) {
    const objectKey = getObjectKey(transferId, file.fileId);
    const command = new PutObjectCommand({
      Bucket: env.b2.bucket,
      Key: objectKey,
      ContentType: file.mimeType,
      Metadata: {
        sha256: file.checksum,
      },
    });
    const uploadUrl = await getSignedUrl(client, command, {
      expiresIn: env.b2.signedUrlTtlSeconds,
      signableHeaders: new Set(['host', 'x-amz-meta-sha256']),
      unhoistableHeaders: new Set(['x-amz-meta-sha256']),
    });

    signedUrls.push({
      fileId: file.fileId,
      objectKey,
      uploadUrl,
      requiredHeaders: {
        'Content-Type': file.mimeType,
        'x-amz-meta-sha256': file.checksum,
      },
    });
  }

  return signedUrls;
};

export const verifyB2Object = async (file, objectKey) => {
  const client = getB2Client();
  const result = await client.send(
    new HeadObjectCommand({
      Bucket: env.b2.bucket,
      Key: objectKey,
    })
  );

  const uploadedChecksum = result.Metadata?.sha256 || '';
  if (result.ContentLength !== file.size) {
    throw new Error(`Uploaded size mismatch for ${file.originalName}`);
  }
  if (!file.checksum || uploadedChecksum !== file.checksum) {
    throw new Error(`Uploaded checksum mismatch for ${file.originalName}`);
  }

  return {
    objectKey,
    size: result.ContentLength,
    checksum: uploadedChecksum,
  };
};

export const createB2DownloadUrls = async (transferId, files) => {
  const client = getB2Client();
  const signedUrls = [];

  for (const file of files) {
    const objectKey = file.objectKey || getObjectKey(transferId, file.fileId);
    const downloadUrl = await getSignedUrl(
      client,
      new GetObjectCommand({
        Bucket: env.b2.bucket,
        Key: objectKey,
      }),
      { expiresIn: env.b2.signedUrlTtlSeconds }
    );
    signedUrls.push({
      fileId: file.fileId,
      objectKey,
      downloadUrl,
    });
  }

  return signedUrls;
};
