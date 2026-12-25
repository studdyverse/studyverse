import { createWriteStream, promises as fs } from "node:fs";
import path from "node:path";
import { Transform, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import type { Ctx } from "../app";
import { AppError, badRequest } from "../lib/errors";
import { KEY_PATTERN, LocalStorage } from "../lib/storage";

const MAX_UPLOAD_BYTES = 1100 * 1024 * 1024;

/**
 * Upload endpoint used only when files are stored on this computer (development).
 * The browser sends the file straight here with a signed, expiring link, so large videos
 * never pass through the web server. Production uses Cloudflare R2 instead.
 */
export const localStorageRoutes = (ctx: Ctx, storage: LocalStorage): FastifyPluginAsync => async (app) => {
  const cors = {
    "Access-Control-Allow-Origin": ctx.webOrigin,
    "Access-Control-Allow-Methods": "PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };

  // Pass the raw upload stream through for any content type.
  app.addContentTypeParser("*", (_request, payload, done) => done(null, payload));

  app.options("/api/storage/local/:key", { config: { rateLimit: false } }, async (_request, reply) =>
    reply.status(204).headers(cors).send(),
  );

  app.put("/api/storage/local/:key", { bodyLimit: MAX_UPLOAD_BYTES, config: { rateLimit: false } }, async (request, reply) => {
    reply.headers(cors);
    const { key } = z.object({ key: z.string().regex(KEY_PATTERN) }).parse(request.params);
    const query = z
      .object({ size: z.coerce.number().int().positive(), exp: z.coerce.number().int(), sig: z.string() })
      .parse(request.query);
    if (!storage.verifyUpload(key, query.size, query.exp, query.sig, ctx.now())) {
      throw new AppError(403, "upload_link_invalid", "This upload link has expired. Start the upload again.");
    }
    const declared = request.headers["content-length"];
    if (declared !== undefined && Number(declared) !== query.size) {
      throw badRequest("size_mismatch", "The file size changed. Start the upload again.");
    }

    const finalPath = storage.pathFor(key);
    const partPath = `${finalPath}.part`;
    await fs.mkdir(path.dirname(finalPath), { recursive: true });

    let received = 0;
    const limiter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        received += chunk.length;
        if (received > query.size) callback(new AppError(413, "too_large", "The file is larger than declared."));
        else callback(null, chunk);
      },
    });
    try {
      await pipeline(request.body as Readable, limiter, createWriteStream(partPath));
    } catch (error) {
      await fs.rm(partPath, { force: true });
      throw error;
    }
    if (received !== query.size) {
      await fs.rm(partPath, { force: true });
      throw badRequest("upload_incomplete", "The upload was cut short. Try again.");
    }
    await fs.rename(partPath, finalPath);
    return reply.status(200).send({ ok: true });
  });
};
