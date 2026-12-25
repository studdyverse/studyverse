import { z } from "zod";

export type MaterialKindId = "PDF" | "DOCUMENT" | "VIDEO" | "IMAGE";

const MB = 1024 * 1024;

/** The server decides the content type from the extension. It never trusts what the browser claims. */
export const FILE_TYPES: Record<string, { mime: string; kind: MaterialKindId }> = {
  pdf: { mime: "application/pdf", kind: "PDF" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", kind: "DOCUMENT" },
  pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", kind: "DOCUMENT" },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", kind: "DOCUMENT" },
  txt: { mime: "text/plain", kind: "DOCUMENT" },
  png: { mime: "image/png", kind: "IMAGE" },
  jpg: { mime: "image/jpeg", kind: "IMAGE" },
  jpeg: { mime: "image/jpeg", kind: "IMAGE" },
  webp: { mime: "image/webp", kind: "IMAGE" },
  mp4: { mime: "video/mp4", kind: "VIDEO" },
  webm: { mime: "video/webm", kind: "VIDEO" },
};

export const MAX_BYTES: Record<MaterialKindId, number> = {
  PDF: 100 * MB,
  DOCUMENT: 100 * MB,
  IMAGE: 20 * MB,
  VIDEO: 1024 * MB,
};

export const ACCEPT_ATTRIBUTE = Object.keys(FILE_TYPES).map((e) => `.${e}`).join(",");

export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f"<>|:*?]/g, "").trim();
  return cleaned.slice(-200);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MB) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * MB) return `${Math.round((bytes / MB) * 10) / 10} MB`;
  return `${Math.round((bytes / (1024 * MB)) * 100) / 100} GB`;
}

export type UploadCheck =
  | { ok: true; extension: string; mime: string; kind: MaterialKindId; fileName: string }
  | { ok: false; message: string };

export function classifyUpload(rawFileName: string, sizeBytes: number): UploadCheck {
  const fileName = safeFileName(rawFileName);
  const dot = fileName.lastIndexOf(".");
  const extension = dot > 0 ? fileName.slice(dot + 1).toLowerCase() : "";
  const type = Object.hasOwn(FILE_TYPES, extension) ? FILE_TYPES[extension] : undefined;
  if (!type) {
    return { ok: false, message: "This file type is not supported. Use PDF, Word, PowerPoint, Excel, text, an image, MP4 or WebM." };
  }
  if (!Number.isInteger(sizeBytes) || sizeBytes <= 0) return { ok: false, message: "This file is empty." };
  const max = MAX_BYTES[type.kind];
  if (sizeBytes > max) {
    return { ok: false, message: `This file is ${formatBytes(sizeBytes)}. The limit for ${type.kind === "VIDEO" ? "videos" : "this type"} is ${formatBytes(max)}.` };
  }
  return { ok: true, extension, mime: type.mime, kind: type.kind, fileName };
}

const subjectSchema = z.string().trim().min(2, "Add a subject, like Physics").max(40);

export const createMaterialInputSchema = z.object({
  title: z.string().trim().min(2, "Add a title").max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  subject: subjectSchema,
  fileName: z.string().min(1).max(260),
  sizeBytes: z.number().int().positive(),
});

export const updateMaterialInputSchema = z
  .object({
    title: z.string().trim().min(2).max(120),
    description: z.string().trim().max(1000).nullable(),
    subject: subjectSchema,
    published: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Send at least one field to update");

export const materialSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  subject: z.string(),
  kind: z.enum(["PDF", "DOCUMENT", "VIDEO", "IMAGE"]),
  status: z.enum(["UPLOADING", "READY"]),
  published: z.boolean(),
  fileName: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number(),
  createdAt: z.string(),
});

export const materialListSchema = z.object({
  materials: z.array(materialSchema),
  subjects: z.array(z.string()),
});

export const createMaterialResponseSchema = z.object({
  material: materialSchema,
  upload: z.object({
    method: z.literal("PUT"),
    url: z.string(),
    headers: z.record(z.string(), z.string()),
  }),
});

export type Material = z.infer<typeof materialSchema>;
export type MaterialList = z.infer<typeof materialListSchema>;
export type CreateMaterialInput = z.infer<typeof createMaterialInputSchema>;
export type CreateMaterialResponse = z.infer<typeof createMaterialResponseSchema>;
