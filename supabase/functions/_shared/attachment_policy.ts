// 电创导航 · 成员社区 Edge Functions
// 附件纯逻辑：上传输入、对象键、magic bytes、可见性、下载 disposition。
// 不访问数据库/网络；由 Edge Function 与 Node/Deno 纯逻辑测试共用。
// 依据：docs/contracts/member-community.md v1.2.0 §11.1、§11.3、§11.6、§14.5

import { AppError } from "./errors.ts";

export const MAX_UPLOAD_BYTES = 52_428_800; // 50 MiB
export const MAX_AVATAR_BYTES = 2_097_152; // 2 MiB
export const MAX_FILE_NAME_LENGTH = 200;
export const ZIP_TAIL_WINDOW_BYTES = 65_558; // 64 KiB 注释 + 22 字节 EOCD

export const UPLOAD_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "application/zip",
] as const;

export type UploadMimeType = (typeof UPLOAD_MIME_TYPES)[number];
export type AttachmentKind = "post_file" | "avatar";

const MIME_EXTENSIONS: Record<UploadMimeType, "jpg" | "png" | "webp" | "pdf" | "zip"> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
  "application/zip": "zip",
};

const IMAGE_MIME_TYPES: readonly string[] = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUploadMimeType(value: unknown): value is UploadMimeType {
  return typeof value === "string" &&
    (UPLOAD_MIME_TYPES as readonly string[]).includes(value);
}

export function extensionForMime(mimeType: UploadMimeType): string {
  return MIME_EXTENSIONS[mimeType];
}

/** 文件名的最后一段后缀（小写、不含点）；无后缀返回 null。 */
export function extensionForFileName(fileName: string): string | null {
  const dot = fileName.lastIndexOf(".");
  if (dot < 0 || dot === fileName.length - 1) return null;
  return fileName.slice(dot + 1).toLowerCase();
}

/** JPEG 允许 jpg/jpeg；其余 MIME 只接受 object_key 使用的唯一扩展名。 */
export function fileNameMatchesMime(
  fileName: string,
  mimeType: UploadMimeType,
): boolean {
  const extension = extensionForFileName(fileName);
  if (!extension) return false;
  if (mimeType === "image/jpeg") {
    return extension === "jpg" || extension === "jpeg";
  }
  return extension === MIME_EXTENSIONS[mimeType];
}

export function isUuidText(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

/** 去掉路径分隔符与控制字符；保留原始展示名，长度按 1–200 校验。 */
export function sanitizeFileName(value: unknown): string {
  if (typeof value !== "string") throw new AppError("VALIDATION_FAILED");
  const cleaned = value
    .replace(/[\\/]/g, "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();
  if (cleaned.length < 1 || cleaned.length > MAX_FILE_NAME_LENGTH) {
    throw new AppError("VALIDATION_FAILED");
  }
  return cleaned;
}

export interface UploadInitInput {
  kind: AttachmentKind;
  postId: string | null;
  fileName: string;
  mimeType: UploadMimeType;
  sizeBytes: number;
  /** 重签时携带；新上传为 null。 */
  attachmentId: string | null;
}

export function validateUploadInitInput(
  body: Record<string, unknown>,
): UploadInitInput {
  const kind = body.kind;
  if (kind !== "post_file" && kind !== "avatar") {
    throw new AppError("VALIDATION_FAILED");
  }

  const fileName = sanitizeFileName(body.file_name);

  if (!isUploadMimeType(body.mime_type)) {
    throw new AppError("FILE_TYPE_UNSUPPORTED");
  }
  const mimeType = body.mime_type;
  if (!fileNameMatchesMime(fileName, mimeType)) {
    throw new AppError("VALIDATION_FAILED");
  }

  const sizeBytes = body.size_bytes;
  if (
    typeof sizeBytes !== "number" || !Number.isFinite(sizeBytes) ||
    !Number.isInteger(sizeBytes) || sizeBytes < 1
  ) {
    throw new AppError("VALIDATION_FAILED");
  }
  if (sizeBytes > MAX_UPLOAD_BYTES) throw new AppError("FILE_TOO_LARGE");
  if (kind === "avatar" && sizeBytes > MAX_AVATAR_BYTES) {
    throw new AppError("FILE_TOO_LARGE");
  }

  let postId: string | null = null;
  if (body.post_id !== undefined && body.post_id !== null) {
    if (!isUuidText(body.post_id)) throw new AppError("VALIDATION_FAILED");
    postId = body.post_id;
  }
  if (kind === "avatar" && postId !== null) {
    throw new AppError("VALIDATION_FAILED");
  }
  if (kind === "post_file" && postId === null) {
    throw new AppError("VALIDATION_FAILED");
  }

  let attachmentId: string | null = null;
  if (body.attachment_id !== undefined && body.attachment_id !== null) {
    if (!isUuidText(body.attachment_id)) {
      throw new AppError("VALIDATION_FAILED");
    }
    attachmentId = body.attachment_id;
  }

  return { kind, postId, fileName, mimeType, sizeBytes, attachmentId };
}

/** 只由服务端 UUID 生成；扩展名由 MIME 决定，不信任客户端文件名。 */
export function buildObjectKey(
  ownerId: string,
  objectUuid: string,
  mimeType: UploadMimeType,
): string {
  if (!isUuidText(ownerId) || !isUuidText(objectUuid)) {
    throw new AppError("INTERNAL");
  }
  return `u/${ownerId.toLowerCase()}/${objectUuid.toLowerCase()}.${extensionForMime(mimeType)}`;
}

function startsWithBytes(data: Uint8Array, prefix: readonly number[]): boolean {
  if (data.length < prefix.length) return false;
  for (let index = 0; index < prefix.length; index += 1) {
    if (data[index] !== prefix[index]) return false;
  }
  return true;
}

function indexOfBytes(
  data: Uint8Array,
  needle: readonly number[],
  start = 0,
): number {
  if (needle.length === 0) return start;
  const last = data.length - needle.length;
  for (let index = Math.max(0, start); index <= last; index += 1) {
    let matched = true;
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (data[index + offset] !== needle[offset]) {
        matched = false;
        break;
      }
    }
    if (matched) return index;
  }
  return -1;
}

const JPEG_MAGIC = [0xff, 0xd8, 0xff] as const;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const RIFF_MAGIC = [0x52, 0x49, 0x46, 0x46] as const;
const WEBP_MAGIC = [0x57, 0x45, 0x42, 0x50] as const;
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // %PDF-
const ZIP_LOCAL_MAGIC = [0x50, 0x4b, 0x03, 0x04] as const;
const ZIP_EMPTY_MAGIC = [0x50, 0x4b, 0x05, 0x06] as const;
const ZIP_EOCD_MAGIC = [0x50, 0x4b, 0x05, 0x06] as const;
const ZIP64_EOCD_MAGIC = [0x50, 0x4b, 0x06, 0x06] as const;
const ZIP64_LOCATOR_MAGIC = [0x50, 0x4b, 0x06, 0x07] as const;

/**
 * magic bytes 只证明头/尾特征基本一致，不能证明内容安全。
 * head 取前 1024 字节（PDF 在前 1024 字节内查找）；ZIP 另取尾部窗口。
 */
export function isMagicBytesValid(
  mimeType: UploadMimeType,
  head: Uint8Array,
  tail: Uint8Array = new Uint8Array(),
): boolean {
  switch (mimeType) {
    case "image/jpeg":
      return startsWithBytes(head, JPEG_MAGIC);
    case "image/png":
      return startsWithBytes(head, PNG_MAGIC);
    case "image/webp":
      return startsWithBytes(head, RIFF_MAGIC) &&
        head.length >= 12 &&
        startsWithBytes(head.subarray(8, 12), WEBP_MAGIC);
    case "application/pdf": {
      const window = head.subarray(0, Math.min(head.length, 1024));
      return indexOfBytes(window, PDF_MAGIC) >= 0;
    }
    case "application/zip": {
      if (
        !startsWithBytes(head, ZIP_LOCAL_MAGIC) &&
        !startsWithBytes(head, ZIP_EMPTY_MAGIC)
      ) {
        return false;
      }
      return indexOfBytes(tail, ZIP_EOCD_MAGIC) >= 0 ||
        indexOfBytes(tail, ZIP64_EOCD_MAGIC) >= 0 ||
        indexOfBytes(tail, ZIP64_LOCATOR_MAGIC) >= 0;
    }
    default:
      return false;
  }
}

export interface AttachmentVisibilityContext {
  kind: AttachmentKind;
  status: string;
  ownerId: string;
  ownerStatus: string | null;
  postStatus: string | null;
  postAuthorStatus: string | null;
  viewerId: string | null;
  viewerIsApprovedAdmin: boolean;
}

/**
 * 可见性表：
 *   post_file：公开已发布帖（作者 approved）或 owner 本人 approved；管理员可审阅。
 *   avatar：仅 owner approved 时对所有人开放。
 * 其他一律 false，由调用方映射 NOT_FOUND。
 */
export function isAttachmentDownloadAllowed(
  context: AttachmentVisibilityContext,
): boolean {
  if (context.status !== "ready") return false;
  if (context.kind === "avatar") {
    return context.ownerStatus === "approved";
  }
  if (context.kind !== "post_file") return false;

  if (
    context.postStatus === "published" &&
    context.postAuthorStatus === "approved"
  ) {
    return true;
  }
  if (
    context.viewerId !== null &&
    context.viewerId === context.ownerId &&
    context.ownerStatus === "approved"
  ) {
    return true;
  }
  return context.viewerIsApprovedAdmin;
}

/** RFC 5987 文件名编码；PDF/ZIP 强制 attachment，图片 inline。 */
export function buildDownloadDisposition(
  mimeType: string,
  fileName: string,
): string {
  const mode = IMAGE_MIME_TYPES.includes(mimeType) ? "inline" : "attachment";
  return `${mode}; filename*=UTF-8''${encodeRfc5987(fileName)}`;
}

export function encodeRfc5987(value: string): string {
  return encodeURIComponent(value).replace(/['()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );
}