import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

export interface StoredArtifact {
  provider: 's3' | 'local';
  key: string;
  byteSize: number;
  sha256: string;
  mimeType: string;
}

export class ObjectStorageService {
  private readonly s3: S3Client | null;
  private readonly bucket: string;
  private readonly localBaseDir: string;

  constructor(options?: { localBaseDir?: string }) {
    this.localBaseDir = resolve(options?.localBaseDir ?? process.env.LOCAL_STORAGE_DIR ?? './storage/local-artifacts');
    this.bucket = process.env.S3_BUCKET ?? 'seo-auditor-artifacts';

    const accessKeyId = process.env.S3_ACCESS_KEY_ID;
    const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;

    if (accessKeyId && secretAccessKey) {
      this.s3 = new S3Client({
        region: process.env.S3_REGION ?? 'us-east-1',
        endpoint: process.env.S3_ENDPOINT || undefined,
        forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
        credentials: { accessKeyId, secretAccessKey },
      });
    } else {
      this.s3 = null;
    }
  }

  get provider(): 's3' | 'local' {
    return this.s3 ? 's3' : 'local';
  }

  async putObject(key: string, data: Buffer | string, mimeType: string): Promise<StoredArtifact> {
    const buffer = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
    const sha256 = createHash('sha256').update(buffer).digest('hex');

    if (this.s3) {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: buffer,
          ContentType: mimeType,
        }),
      );
      return { provider: 's3', key, byteSize: buffer.byteLength, sha256, mimeType };
    }

    const safeRel = key.replace(/^\/+/, '').replace(/\.\./g, '_');
    const targetPath = join(this.localBaseDir, safeRel);
    await mkdir(dirname(targetPath), { recursive: true });
    await writeFile(targetPath, buffer);
    return { provider: 'local', key: safeRel, byteSize: buffer.byteLength, sha256, mimeType };
  }

  async getObject(key: string): Promise<Buffer> {
    if (this.s3) {
      const res = await this.s3.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
      const bytes = await res.Body?.transformToByteArray();
      if (!bytes) throw new Error(`Artifact "${key}" has empty body`);
      return Buffer.from(bytes);
    }

    const safeRel = key.replace(/^\/+/, '').replace(/\.\./g, '_');
    return readFile(join(this.localBaseDir, safeRel));
  }
}
