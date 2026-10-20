import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ENV, type Env } from '../config/env';

/** How long a link to a private file works. */
export const FILE_LINK_SECONDS = 15 * 60;

/**
 * Private file storage behind one small interface (decision 0018). `s3` is Cloudflare R2 or any
 * S3-compatible store: files are read through short-lived presigned links. `local` keeps files
 * on this machine for development and tests; its links are signed tokens that the web app's
 * /f/[token] route fetches from the API. Files are never public and never deleted: a removed
 * photo is kept for audit.
 */
@Injectable()
export class StorageService {
  private readonly s3: S3Client | null;
  private readonly root: string;

  constructor(@Inject(ENV) private readonly env: Env) {
    this.root = resolve(env.STORAGE_LOCAL_DIR);
    this.s3 =
      env.STORAGE_DRIVER === 's3'
        ? new S3Client({
            endpoint: env.S3_ENDPOINT,
            region: env.S3_REGION,
            credentials: {
              accessKeyId: env.S3_ACCESS_KEY_ID as string,
              secretAccessKey: env.S3_SECRET_ACCESS_KEY as string,
            },
          })
        : null;
  }

  /** A hosted server's disk is wiped on every deploy, so production needs object storage. */
  assertReady() {
    if (!this.s3 && this.env.NODE_ENV === 'production') {
      throw new ServiceUnavailableException(
        'Photo storage is not set up yet. Ask the administrator to connect Cloudflare R2.',
      );
    }
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    this.assertReady();
    if (this.s3) {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.env.S3_BUCKET,
          Key: key,
          Body: body,
          ContentType: contentType,
        }),
      );
      return;
    }
    const path = this.localPath(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, body);
  }

  /** A link the browser can open for a few minutes. */
  async link(key: string, contentType: string, seconds = FILE_LINK_SECONDS): Promise<string> {
    if (this.s3) {
      return getSignedUrl(
        this.s3,
        new GetObjectCommand({
          Bucket: this.env.S3_BUCKET,
          Key: key,
          ResponseContentType: contentType,
        }),
        { expiresIn: seconds },
      );
    }
    const payload = Buffer.from(
      JSON.stringify({ k: key, t: contentType, e: Math.floor(Date.now() / 1000) + seconds }),
    ).toString('base64url');
    return `/f/${payload}.${this.sign(payload)}`;
  }

  /** Reads a local file from a token made by `link`, or null if it is wrong or expired. */
  async readLocal(token: string): Promise<{ body: Buffer; contentType: string } | null> {
    if (this.s3) return null;
    const [payload, signature] = token.split('.');
    if (!payload || !signature) return null;
    const expected = Buffer.from(this.sign(payload));
    const given = Buffer.from(signature);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    let data: { k: string; t: string; e: number };
    try {
      data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    } catch {
      return null;
    }
    if (typeof data.e !== 'number' || data.e < Date.now() / 1000) return null;
    try {
      return { body: await readFile(this.localPath(data.k)), contentType: data.t };
    } catch {
      return null;
    }
  }

  private sign(payload: string) {
    return createHmac('sha256', `files:${this.env.JWT_SECRET}`).update(payload).digest('base64url');
  }

  /** Keys are made by the API, but a key must never point outside the storage folder. */
  private localPath(key: string) {
    const path = resolve(join(this.root, key));
    if (!path.startsWith(this.root + sep)) throw new Error('Bad storage key');
    return path;
  }
}
