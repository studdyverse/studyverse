import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import type { Material as MaterialRow } from "@studyverse/db";
import {
  classifyUpload,
  createMaterialInputSchema,
  hasAccess,
  updateMaterialInputSchema,
  type Material,
} from "@studyverse/shared";
import { z } from "zod";
import type { Ctx } from "../app";
import { AppError, badRequest, forbidden, notFound } from "../lib/errors";
import { contentDisposition } from "../lib/storage";
import type { AuthContext } from "./auth-context";

const idParams = z.object({ id: z.uuid() });

export function toMaterial(row: MaterialRow): Material {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    subject: row.subject,
    kind: row.kind,
    status: row.status,
    published: row.published,
    fileName: row.fileName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Parses "bytes=a-b", "bytes=a-" and "bytes=-n". Returns null when the range cannot be served. */
export function parseRange(header: string, size: number): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === "" && match[2] === "")) return null;
  let start: number;
  let end: number;
  if (match[1] === "") {
    const suffix = Number(match[2]);
    if (suffix === 0) return null;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  if (start >= size || start > end) return null;
  return { start, end };
}

export const materialRoutes = (ctx: Ctx): FastifyPluginAsync => async (app) => {
  const { prisma, now, auth, storage } = ctx;

  async function requireAdmin(request: FastifyRequest): Promise<AuthContext> {
    const session = await auth.requireUser(request);
    if (session.user.role !== "ADMIN") throw forbidden("admin_only", "Only the library admin can do this.");
    return session;
  }

  async function requireAccess(request: FastifyRequest): Promise<AuthContext> {
    const session = await auth.requireUser(request);
    if (session.user.role === "ADMIN" || hasAccess(session.user.subscription, now())) return session;
    throw new AppError(402, "subscription_required", "Subscribe to open the study library.");
  }

  async function findOr404(id: string): Promise<MaterialRow> {
    const row = await prisma.material.findUnique({ where: { id } });
    if (!row) throw notFound("File not found.");
    return row;
  }

  // ---------------------------------------------------------------- admin

  app.get("/api/admin/materials", async (request) => {
    await requireAdmin(request);
    const rows = await prisma.material.findMany({ orderBy: { createdAt: "desc" }, take: 500 });
    return { materials: rows.map(toMaterial), subjects: [...new Set(rows.map((r) => r.subject))].sort() };
  });

  app.post("/api/admin/materials", async (request, reply) => {
    const { user } = await requireAdmin(request);
    const input = createMaterialInputSchema.parse(request.body);
    const check = classifyUpload(input.fileName, input.sizeBytes);
    if (!check.ok) throw badRequest("invalid_file", check.message);

    const id = randomUUID();
    const objectKey = `${id}.${check.extension}`;
    const row = await prisma.material.create({
      data: {
        id,
        title: input.title,
        description: input.description || null,
        subject: input.subject,
        kind: check.kind,
        objectKey,
        fileName: check.fileName,
        mimeType: check.mime,
        sizeBytes: input.sizeBytes,
        uploadedById: user.id,
      },
    });
    const upload = await storage.createUpload(objectKey, check.mime, input.sizeBytes, now());
    return reply.status(201).send({ material: toMaterial(row), upload: { method: "PUT" as const, ...upload } });
  });

  /** The browser calls this after the upload finishes. We check the file really arrived at the right size. */
  app.post("/api/admin/materials/:id/complete", async (request) => {
    await requireAdmin(request);
    const { id } = idParams.parse(request.params);
    const row = await findOr404(id);
    const stored = await storage.stat(row.objectKey);
    if (!stored) throw new AppError(409, "upload_missing", "The file did not arrive. Upload it again.");
    if (stored.size !== row.sizeBytes) {
      await storage.remove(row.objectKey);
      throw new AppError(409, "upload_incomplete", "The upload was cut short. Upload it again.");
    }
    return toMaterial(await prisma.material.update({ where: { id }, data: { status: "READY" } }));
  });

  app.patch("/api/admin/materials/:id", async (request) => {
    await requireAdmin(request);
    const { id } = idParams.parse(request.params);
    const input = updateMaterialInputSchema.parse(request.body);
    const row = await findOr404(id);
    if (input.published === true && row.status !== "READY") {
      throw new AppError(409, "not_ready", "Wait for the upload to finish before publishing.");
    }
    return toMaterial(
      await prisma.material.update({
        where: { id },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined ? { description: input.description || null } : {}),
          ...(input.subject !== undefined ? { subject: input.subject } : {}),
          ...(input.published !== undefined ? { published: input.published } : {}),
        },
      }),
    );
  });

  app.delete("/api/admin/materials/:id", async (request, reply) => {
    await requireAdmin(request);
    const { id } = idParams.parse(request.params);
    const row = await findOr404(id);
    await storage.remove(row.objectKey);
    await prisma.material.delete({ where: { id } });
    return reply.status(204).send();
  });

  // ---------------------------------------------------------------- subscribers

  app.get("/api/materials", async (request) => {
    await requireAccess(request);
    const query = z
      .object({
        subject: z.string().trim().max(40).optional(),
        kind: z.enum(["PDF", "DOCUMENT", "VIDEO", "IMAGE"]).optional(),
        q: z.string().trim().max(80).optional(),
      })
      .parse(request.query);

    const visible = { published: true, status: "READY" as const };
    const [rows, subjectRows] = await Promise.all([
      prisma.material.findMany({
        where: {
          ...visible,
          ...(query.subject ? { subject: { equals: query.subject, mode: "insensitive" as const } } : {}),
          ...(query.kind ? { kind: query.kind } : {}),
          ...(query.q ? { title: { contains: query.q, mode: "insensitive" as const } } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      prisma.material.findMany({ where: visible, distinct: ["subject"], select: { subject: true }, orderBy: { subject: "asc" } }),
    ]);
    return { materials: rows.map(toMaterial), subjects: subjectRows.map((r) => r.subject) };
  });

  app.get("/api/materials/:id", async (request) => {
    const { user } = await requireAccess(request);
    const { id } = idParams.parse(request.params);
    const row = await findOr404(id);
    if ((!row.published || row.status !== "READY") && user.role !== "ADMIN") throw notFound("File not found.");
    return toMaterial(row);
  });

  /** Opens a file. R2 files redirect to a short-lived link; local files stream with Range support for video seeking. */
  app.get("/api/materials/:id/file", async (request, reply) => {
    const { user } = await requireAccess(request);
    const { id } = idParams.parse(request.params);
    const { download } = z.object({ download: z.enum(["1"]).optional() }).parse(request.query);
    const row = await findOr404(id);
    if ((!row.published || row.status !== "READY") && user.role !== "ADMIN") throw notFound("File not found.");

    const inline = !download;
    const target = await storage.readTarget(row.objectKey, { mime: row.mimeType, fileName: row.fileName, inline });
    if (target.kind === "redirect") return reply.redirect(target.url);

    const headers = {
      "Content-Type": row.mimeType,
      "Accept-Ranges": "bytes",
      "Content-Disposition": contentDisposition(row.fileName, inline),
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    };
    const rangeHeader = request.headers.range;
    if (!rangeHeader) {
      return reply.status(200).headers({ ...headers, "Content-Length": String(target.size) }).send(createReadStream(target.path));
    }
    const range = parseRange(rangeHeader, target.size);
    if (!range) {
      return reply.status(416).headers({ "Content-Range": `bytes */${target.size}` }).send();
    }
    return reply
      .status(206)
      .headers({
        ...headers,
        "Content-Range": `bytes ${range.start}-${range.end}/${target.size}`,
        "Content-Length": String(range.end - range.start + 1),
      })
      .send(createReadStream(target.path, { start: range.start, end: range.end }));
  });
};
