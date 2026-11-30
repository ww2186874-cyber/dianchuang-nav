// 电创导航 · 成员社区 Edge Functions
// 附件纯逻辑：上传输入、对象键、magic bytes、可见性、下载 disposition。
// 不访问数据库/网络；由 Edge Function 与 Node/Deno 纯逻辑测试共用。
// 依据：docs/contracts/member-community.md v1.2.0 §11.1、§11.3、§11.6、§14.5
// S62：新增模型/3D 打印/压缩包格式；客户端 MIME 不可信，按扩展名 + magic 定 canonical MIME。

import { AppError } from "./errors.ts";

export const MAX_UPLOAD_BYTES = 104_857_600; // 100 MiB（S62 由 50 MiB 扩容）
export const MAX_AVATAR_BYTES = 2_097_152; // 2 MiB
export const MAX_HTML_BYTES = 2_097_152; // 2 MiB（工具单文件 HTML；DB 0021 同值约束）
export const MAX_FILE_NAME_LENGTH = 200;
export const ZIP_TAIL_WINDOW_BYTES = 65_558; // 64 KiB 注释 + 22 字节 EOCD

export const UPLOAD_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "application/zip",
  "model/stl",
  "application/step",
  "model/iges",
  "model/3mf",
  "application/x-amf",
  "model/obj",
  "application/x-freecad",
  "text/plain",
  "application/x-7z-compressed",
  "text/html",
] as const;

export type UploadMimeType = (typeof UPLOAD_MIME_TYPES)[number];
export type AttachmentKind = "post_file" | "avatar";

/** 每个 MIME 的首选扩展名（写 object_key 用）。text/plain 以 scad 为首选。 */
const MIME_EXTENSIONS: Record<UploadMimeType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
  "application/zip": "zip",
  "model/stl": "stl",
  "application/step": "step",
  "model/iges": "iges",
  "model/3mf": "3mf",
  "application/x-amf": "amf",
  "model/obj": "obj",
  "application/x-freecad": "fcstd",
  "text/plain": "scad",
  "application/x-7z-compressed": "7z",
  "text/html": "html",
};

/** 扩展名 → canonical MIME；同一 MIME 的多扩展名在此收口（step/stp、iges/igs、scad/gcode）。 */
const EXTENSION_MIME: Record<string, UploadMimeType> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
  zip: "application/zip",
  stl: "model/stl",
  step: "application/step",
  stp: "application/step",
  iges: "model/iges",
  igs: "model/iges",
  "3mf": "model/3mf",
  amf: "application/x-amf",
  obj: "model/obj",
  fcstd: "application/x-freecad",
  scad: "text/plain",
  gcode: "text/plain",
  "7z": "application/x-7z-compressed",
  html: "text/html",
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

/** 文件名后缀是否被某个 canonical MIME 接受（多扩展名一对多）。 */
export function fileNameMatchesMime(
  fileName: string,
  mimeType: UploadMimeType,
): boolean {
  const extension = extensionForFileName(fileName);
  if (!extension) return false;
  return EXTENSION_MIME[extension] === mimeType;
}

/** 由扩展名推导 canonical MIME；未知扩展名返回 null。 */
export function mimeForFileName(fileName: string): UploadMimeType | null {
  const extension = extensionForFileName(fileName);
  if (!extension) return null;
  return EXTENSION_MIME[extension] ?? null;
}

/**
 * 客户端 MIME 不可信：图片/PDF/ZIP 仍要求与扩展名推导值一致；
 * CAD/文本类允许 空 / application/octet-stream / 期望值（浏览器按系统注册表乱报很常见）。
 * 最终 canonical MIME 一律由扩展名决定，再由 magic 复核。
 */
export function resolveUploadMime(
  fileName: string,
  declaredMime: unknown,
): UploadMimeType {
  const canonical = mimeForFileName(fileName);
  /* 无后缀或后缀不在白名单：沿用 VALIDATION_FAILED（与原 fileNameMatchesMime 语义一致） */
  if (!canonical) throw new AppError("VALIDATION_FAILED");
  const declared = typeof declaredMime === "string" ? declaredMime.trim().toLowerCase() : "";
  /* 完全未知的客户端 MIME 仍按「不支持的类型」处理（兼容既有错误码语义） */
  if (declared !== "" && declared !== "application/octet-stream" && !isUploadMimeType(declared)) {
    throw new AppError("FILE_TYPE_UNSUPPORTED");
  }
  const isCadOrText = canonical !== "image/jpeg" && canonical !== "image/png" &&
    canonical !== "image/webp" && canonical !== "application/pdf" &&
    canonical !== "application/zip";
  if (declared === "") {
    if (!isCadOrText) throw new AppError("VALIDATION_FAILED");
    return canonical;
  }
  if (declared === canonical) return canonical;
  if (isCadOrText && declared === "application/octet-stream") return canonical;
  throw new AppError("VALIDATION_FAILED");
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
  const mimeType = resolveUploadMime(fileName, body.mime_type);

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
  if (mimeType === "text/html" && sizeBytes > MAX_HTML_BYTES) {
    throw new AppError("FILE_TOO_LARGE");
  }
  if (kind === "avatar" && !IMAGE_MIME_TYPES.includes(mimeType)) {
    throw new AppError("FILE_TYPE_UNSUPPORTED");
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

/** 只由服务端 UUID 生成；扩展名由 canonical MIME 决定，不信任客户端文件名后缀。 */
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
const SEVEN_Z_MAGIC = [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c] as const;

/** 头部是否为可解码文本（无 NUL、控制字符比例低）。 */
export function looksLikeText(head: Uint8Array): boolean {
  if (head.length === 0) return false;
  let control = 0;
  for (let index = 0; index < head.length; index += 1) {
    const byte = head[index];
    if (byte === 0) return false;
    if (byte < 0x09 || (byte > 0x0d && byte < 0x20)) control += 1;
  }
  return control / head.length < 0.02;
}

function textOf(head: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: false }).decode(head)
    .replace(/^\uFEFF/, "");
}

function firstNonEmptyLine(text: string): string {
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed) return trimmed;
  }
  return "";
}

function isZipContainer(head: Uint8Array, tail: Uint8Array): boolean {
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

/**
 * magic bytes 只证明头/尾特征基本一致，不能证明内容安全。
 * head 取前 1024 字节；ZIP 类另取尾部窗口；STL 二进制需要总长度（sizeBytes）。
 */
export function isMagicBytesValid(
  mimeType: UploadMimeType,
  head: Uint8Array,
  tail: Uint8Array = new Uint8Array(),
  sizeBytes: number | null = null,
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
    case "application/zip":
      return isZipContainer(head, tail);
    case "model/stl": {
      const text = textOf(head);
      if (/^solid\b/i.test(text.trimStart()) && looksLikeText(head)) return true;
      // 二进制 STL：80 字节头 + uint32 三角面数，随后每面 50 字节
      if (head.length >= 84) {
        const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
        const facets = view.getUint32(80, true);
        if (facets === 0) return false;
        if (sizeBytes === null) return true;
        return sizeBytes === 84 + 50 * facets;
      }
      return false;
    }
    case "application/step": {
      const text = textOf(head).trimStart().toUpperCase();
      return text.startsWith("ISO-10303-21;");
    }
    case "model/iges": {
      // IGES：固定 80 列记录，第 73 列（索引 72）为段标识 S/G/D/P/T
      if (!looksLikeText(head)) return false;
      const text = textOf(head);
      return text.split(/\r?\n/).some((line) =>
        line.length >= 73 && /[SGDT]/.test(line.charAt(72))
      );
    }
    case "model/3mf":
      return isZipContainer(head, tail) && textOf(head).includes("[Content_Types].xml");
    case "application/x-freecad":
      return isZipContainer(head, tail) && textOf(head).includes("Document.xml");
    case "application/x-amf": {
      if (isZipContainer(head, tail)) return true; // AMF 允许 zip 容器
      const text = textOf(head).toLowerCase();
      return looksLikeText(head) && text.includes("<amf");
    }
    case "model/obj": {
      if (!looksLikeText(head)) return false;
      const text = textOf(head);
      return /(^|\n)\s*(v|vn|vt|f|o|g|#|mtllib)\s/.test(text);
    }
    case "text/plain": {
      // scad / gcode 共用 text/plain：按首行特征 + 文本可解码判定
      if (!looksLikeText(head)) return false;
      const first = firstNonEmptyLine(textOf(head));
      return /^([;#]|G\d|M\d|T\d|module\b|include\b|use\b|\$\w+|\/\/|\/\*|\{)/i.test(first);
    }
    case "application/x-7z-compressed":
      return startsWithBytes(head, SEVEN_Z_MAGIC);
    case "text/html": {
      /* HTML 无魔数：前 512 字节去掉 BOM/空白后必须以 <!doctype html / <html / <!-- 开头 */
      const window = head.subarray(0, Math.min(head.length, 512));
      const text = new TextDecoder("utf-8", { fatal: false }).decode(window)
        .replace(/^﻿/, "")
        .trimStart()
        .toLowerCase();
      return text.startsWith("<!doctype html") ||
        text.startsWith("<html") ||
        text.startsWith("<!--");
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

/** RFC 5987 文件名编码；仅图片 inline，其余（含 CAD/文本/压缩）一律 attachment。 */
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