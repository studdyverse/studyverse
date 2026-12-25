import { createHmac, timingSafeEqual } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Env } from "../env";

export interface UploadTarget {
  url: string;
  headers: Record<string, string>;
}

export type ReadTarget = { kind: "redirect"; url: string } | { kind: "file"; path: string; size: number };

export interface ReadOptions {
  mime: string;
  fileName: string;
  inline: boolean;
}

export interface Storage {
  readonly driver: "local" | "r2";
  createUpload(key: string, mime: string, size: number, now: Date): Promise<UploadTarget>;
  stat(key: string): Promise<{ size: number } | null>;
  remove(key: string): Promise<void>;
  readTarget(key: string, options: ReadOptions): Promise<ReadTarget>;
}

/** Object keys are always `<uuid>.<ext>`, so a key can never point outside the storage folder. */
export const KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]{2,5}$/;

export function contentDisposition(fileName: string, inline: boolean): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

const UPLOAD_TTL_MS = 30 * 60 * 1000;
const READ_TTL_SECONDS = 4 * 60 * 60;

// ---------------------------------------------------------------- local disk (your own computer)

export class LocalStorage implements Storage {
  readonly driver = "local" as const;

  constructor(
    readonly dir: string,
    private readonly publicUrl: string,
    private readonly secret: string,
  ) {}

  pathFor(key: string): string {
    if (!KEY_PATTERN.test(key)) throw new Error("Invalid storage key");
    return path.join(this.dir, key);
  }

  sign(key: string, size: number, exp: number): string {
    return createHmac("sha256", this.secret).update(`upload|${key}|${size}|${exp}`).digest("hex");
  }

  verifyUpload(key: string, size: number, exp: number, sig: string, now: Date): boolean {
    if (!/^[0-9a-f]{64}$/.test(sig) || exp <= now.getTime()) return false;
    return timingSafeEqual(Buffer.from(this.sign(key, size, exp)), Buffer.from(sig));
  }

  async createUpload(key: string, mime: string, size: number, now: Date): Promise<UploadTarget> {
    this.pathFor(key);
    const exp = now.getTime() + UPLOAD_TTL_MS;
    const query = new URLSearchParams({ size: String(size), exp: String(exp), sig: this.sign(key, size, exp) });
    return {
      url: `${this.publicUrl}/api/storage/local/${key}?${query.toString()}`,
      headers: { "Content-Type": mime },
    };
  }

  async stat(key: string): Promise<{ size: number } | null> {
    try {
      return { size: (await fs.stat(this.pathFor(key))).size };
    } catch {
      return null;
    }
  }

  async remove(key: string): Promise<void> {
    await fs.rm(this.pathFor(key), { force: true });
  }

  async readTarget(key: string): Promise<ReadTarget> {
    const file = this.pathFor(key);
    return { kind: "file", path: file, size: (await fs.stat(file)).size };
  }
}

// ---------------------------------------------------------------- Cloudflare R2 (production)

export class R2Storage implements Storage {
  readonly driver = "r2" as const;
  private readonly client: S3Client;

  constructor(
    accountId: string,
    accessKeyId: string,
    secretAccessKey: string,
    private readonly bucket: string,
  ) {
    this.client = new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    });
  }

  async createUpload(key: string, mime: string): Promise<UploadTarget> {
    const url = await getSignedUrl(
      this.client,
      new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: mime }),
      { expiresIn: UPLOAD_TTL_MS / 1000 },
    );
    return { url, headers: { "Content-Type": mime } };
  }

  async stat(key: string): Promise<{ size: number } | null> {
    try {
      const head = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return { size: head.ContentLength ?? 0 };
    } catch (error) {
      const name = (error as { name?: string }).name;
      if (name === "NotFound" || name === "NoSuchKey") return null;
      throw error;
    }
  }

  async remove(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  /** Students download straight from R2, so no video bytes ever pass through our server. */
  async readTarget(key: string, options: ReadOptions): Promise<ReadTarget> {
    const url = await getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentType: options.mime,
        ResponseContentDisposition: contentDisposition(options.fileName, options.inline),
      }),
      { expiresIn: READ_TTL_SECONDS },
    );
    return { kind: "redirect", url };
  }
}

export function createStorage(env: Env): Storage {
  if (env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_BUCKET) {
    return new R2Storage(env.R2_ACCOUNT_ID, env.R2_ACCESS_KEY_ID, env.R2_SECRET_ACCESS_KEY, env.R2_BUCKET);
  }
  return new LocalStorage(
    path.resolve(env.STORAGE_DIR ?? path.join(process.cwd(), ".data", "storage")),
    env.API_PUBLIC_URL ?? `http://localhost:${env.PORT}`,
    env.COOKIE_SECRET,
  );
}
