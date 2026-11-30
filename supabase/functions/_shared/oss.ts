// 电创导航 · 成员社区 Edge Functions
// 阿里云 OSS：PostPolicy 直传签名、HEAD/Range 核验、签名下载、删除与分页列举。
// 不引入 npm/JSR；只使用 Web API + 本地 HMAC-SHA1。
// 依据：docs/contracts/member-community.md v1.2.0 §11.2、§11.3、§14.1、§14.4、§14.5
//
// 需要的 Edge secrets（只从环境变量读取，绝不返回/记录）：
//   OSS_BUCKET、OSS_REGION、OSS_ACCESS_KEY_ID、OSS_ACCESS_KEY_SECRET
//   OSS_ENDPOINT（可选，完整 bucket 域名或 origin；默认 bucket.oss-<region>.aliyuncs.com）
//
// 签名 URL 的 response-* 参数属于 OSS V1 子资源，必须参与 CanonicalizedResource；
// 对齐官方 V1 规则：/bucket/key?response-cache-control=...&...。

import { AppError } from "./errors.ts";

export interface OssConfig {
  bucket: string;
  accessKeyId: string;
  accessKeySecret: string;
  host: string;
  origin: string;
  /** PostObject 的 action：桶根、以 / 结尾、不含对象路径。 */
  actionUrl: string;
}

export interface PostPolicyResult {
  /** PostObject 的 action：桶根、以 / 结尾、不含对象路径。 */
  host: string;
  policy: string;
  OSSAccessKeyId: string;
  signature: string;
  key: string;
  success_action_status: "201";
  expires_at: string;
}

export interface SignedDownloadUrl {
  url: string;
  expires_at: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function getOssConfig(): OssConfig {
  const bucket = requireEnv("OSS_BUCKET");
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) {
    throw new AppError("INTERNAL");
  }
  const accessKeyId = requireEnv("OSS_ACCESS_KEY_ID");
  const accessKeySecret = requireEnv("OSS_ACCESS_KEY_SECRET");
  const region = requireEnv("OSS_REGION");
  const endpoint = resolveOssEndpoint(
    bucket,
    region,
    Deno.env.get("OSS_ENDPOINT")?.trim(),
  );

  return {
    bucket,
    accessKeyId,
    accessKeySecret,
    host: endpoint.host,
    origin: endpoint.origin,
    actionUrl: endpoint.actionUrl,
  };
}

/**
 * 解析 OSS_ENDPOINT，兼容两种常见配置：
 *   * 完整 bucket 域名：bucket.oss-cn-hangzhou.aliyuncs.com
 *   * 地域 endpoint：oss-cn-hangzhou.aliyuncs.com（自动补 bucket 子域）
 * 若显式给了别的 bucket 的 aliyuncs 域名则拒绝，避免把对象传到错误桶。
 * 自定义 CNAME 原样保留。PostObject action 始终是桶根 + 结尾 /。
 */
export function resolveOssEndpoint(
  bucket: string,
  regionRaw: string,
  explicit: string | undefined,
): { host: string; origin: string; actionUrl: string } {
  const normalizedRegion = regionRaw.trim().toLowerCase()
    .replace(/^oss-/, "")
    .replace(/\.aliyuncs\.com$/, "");
  if (!normalizedRegion) throw new AppError("INTERNAL");
  const regionalHost = `oss-${normalizedRegion}.aliyuncs.com`;

  let host: string;
  if (explicit) {
    host = explicit.replace(/^https?:\/\//i, "").replace(/\/+$/, "")
      .toLowerCase();
    if (!host || host.includes("/") || host.includes("?") || host.includes("#")) {
      throw new AppError("INTERNAL");
    }
    const bucketPrefix = `${bucket.toLowerCase()}.`;
    if (host.startsWith(bucketPrefix)) {
      // 已是本桶的虚拟主机地址。
    } else if (host === regionalHost || /^oss-[a-z0-9-]+\.aliyuncs\.com$/.test(host)) {
      // 地域 endpoint（可能不是当前地域，但由部署者显式配置）。
      host = `${bucket}.${host}`;
    } else if (host.endsWith(".aliyuncs.com")) {
      // 其他 bucket 的域名：拒绝，防止跨桶写入。
      throw new AppError("INTERNAL");
    }
    // 非 aliyuncs 域名按自定义 CNAME 原样使用。
  } else {
    host = `${bucket}.${regionalHost}`;
  }

  const origin = `https://${host}`;
  return { host, origin, actionUrl: `${origin}/` };
}

function requireEnv(name: string): string {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new AppError("INTERNAL");
  return value;
}

// ---------------------------------------------------------------------------
// HMAC-SHA1（OSS V1 签名所必需；WebCrypto 在部分运行时对 SHA-1 策略不一致）
// ---------------------------------------------------------------------------

export function sha1(data: Uint8Array): Uint8Array {
  const bitLength = BigInt(data.length) * 8n;
  const paddedLength = (((data.length + 8) >> 6) + 1) << 6;
  const message = new Uint8Array(paddedLength);
  message.set(data);
  message[data.length] = 0x80;
  const view = new DataView(message.buffer);
  view.setUint32(paddedLength - 8, Number((bitLength >> 32n) & 0xffffffffn));
  view.setUint32(paddedLength - 4, Number(bitLength & 0xffffffffn));

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const words = new Uint32Array(80);

  for (let offset = 0; offset < message.length; offset += 64) {
    for (let index = 0; index < 16; index += 1) {
      words[index] = view.getUint32(offset + index * 4);
    }
    for (let index = 16; index < 80; index += 1) {
      words[index] = rotateLeft(
        words[index - 3] ^ words[index - 8] ^ words[index - 14] ^
          words[index - 16],
        1,
      );
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;

    for (let index = 0; index < 80; index += 1) {
      let f: number;
      let k: number;
      if (index < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (index < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (index < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const temp = (rotateLeft(a, 5) + f + e + k + words[index]) >>> 0;
      e = d;
      d = c;
      c = rotateLeft(b, 30);
      b = a;
      a = temp;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }

  const digest = new Uint8Array(20);
  const digestView = new DataView(digest.buffer);
  digestView.setUint32(0, h0);
  digestView.setUint32(4, h1);
  digestView.setUint32(8, h2);
  digestView.setUint32(12, h3);
  digestView.setUint32(16, h4);
  return digest;
}

function rotateLeft(value: number, bits: number): number {
  return ((value << bits) | (value >>> (32 - bits))) >>> 0;
}

export function hmacSha1(key: Uint8Array, message: Uint8Array): Uint8Array {
  let normalizedKey = key;
  if (normalizedKey.length > 64) normalizedKey = sha1(normalizedKey);
  const block = new Uint8Array(64);
  block.set(normalizedKey);

  const inner = new Uint8Array(64 + message.length);
  const outer = new Uint8Array(64 + 20);
  for (let index = 0; index < 64; index += 1) {
    inner[index] = block[index] ^ 0x36;
    outer[index] = block[index] ^ 0x5c;
  }
  inner.set(message, 64);
  outer.set(sha1(inner), 64);
  return sha1(outer);
}

export function hmacSha1Base64(secret: string, message: string): string {
  return encodeBase64(hmacSha1(encoder.encode(secret), encoder.encode(message)));
}

export function encodeBase64(data: Uint8Array): string {
  const table =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let output = "";
  for (let index = 0; index < data.length; index += 3) {
    const first = data[index];
    const second = data[index + 1] ?? 0;
    const third = data[index + 2] ?? 0;
    output += table[first >> 2];
    output += table[((first & 0x03) << 4) | (second >> 4)];
    output += index + 1 < data.length
      ? table[((second & 0x0f) << 2) | (third >> 6)]
      : "=";
    output += index + 2 < data.length ? table[third & 0x3f] : "=";
  }
  return output;
}

// ---------------------------------------------------------------------------
// PostPolicy
// ---------------------------------------------------------------------------

export interface PostPolicyInput {
  bucket: string;
  key: string;
  mimeType: string;
  sizeBytes: number;
  accessKeyId: string;
  accessKeySecret: string;
  expiresAt: Date;
}

export function buildPostPolicy(input: PostPolicyInput): {
  policy: string;
  signature: string;
  expiration: string;
} {
  const expiration = input.expiresAt.toISOString();
  const document = {
    expiration,
    conditions: [
      { bucket: input.bucket },
      { key: input.key },
      { "Content-Type": input.mimeType },
      ["content-length-range", input.sizeBytes, input.sizeBytes],
    ],
  };
  const policy = encodeBase64(encoder.encode(JSON.stringify(document)));
  const signature = hmacSha1Base64(input.accessKeySecret, policy);
  return { policy, signature, expiration };
}

export function createPostPolicy(
  config: OssConfig,
  key: string,
  mimeType: string,
  sizeBytes: number,
  now: Date = new Date(),
  ttlSeconds = 300,
): PostPolicyResult {
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
  const built = buildPostPolicy({
    bucket: config.bucket,
    key,
    mimeType,
    sizeBytes,
    accessKeyId: config.accessKeyId,
    accessKeySecret: config.accessKeySecret,
    expiresAt,
  });
  return {
    host: config.actionUrl,
    policy: built.policy,
    OSSAccessKeyId: config.accessKeyId,
    signature: built.signature,
    key,
    success_action_status: "201",
    expires_at: built.expiration,
  };
}

// ---------------------------------------------------------------------------
// URL 签名（下载，120 秒）+ Header 签名（HEAD/GET/DELETE/LIST）
// ---------------------------------------------------------------------------

export interface DownloadUrlInput {
  key: string;
  ttlSeconds: number;
  disposition: string;
  /** 需覆盖响应 Content-Type 时传（工具 HTML 直出 text/html；其他类型不传，行为不变） */
  contentType?: string;
  now?: Date;
}

export function signDownloadUrl(
  config: OssConfig,
  input: DownloadUrlInput,
): SignedDownloadUrl {
  if (!Number.isInteger(input.ttlSeconds) || input.ttlSeconds < 1) {
    throw new AppError("INTERNAL");
  }
  const now = input.now ?? new Date();
  const expires = Math.floor(now.getTime() / 1000) + input.ttlSeconds;
  // Content-Type 已在 PostPolicy 中锁定为数据库 mime_type；不再使用
  // response-content-type（OSS 近年对该响应头覆盖有限制，契约也标注为未实测）。
  const responseParams: Record<string, string> = {
    "response-cache-control": "private, no-store",
    "response-content-disposition": input.disposition,
  };
  if (input.contentType) {
    responseParams["response-content-type"] = input.contentType;
  }
  const sorted = Object.keys(responseParams).sort();
  const canonicalSubresources = sorted
    .map((name) => `${name}=${responseParams[name]}`)
    .join("&");
  const canonicalResource = `/${config.bucket}/${input.key}?${canonicalSubresources}`;
  const stringToSign = `GET\n\n\n${expires}\n${canonicalResource}`;
  const signature = hmacSha1Base64(config.accessKeySecret, stringToSign);

  const query = sorted
    .map((name) =>
      `${encodeURIComponent(name)}=${encodeURIComponent(responseParams[name])}`
    )
    .join("&");
  const url = `${config.origin}/${encodeObjectPath(input.key)}?${query}` +
    `&OSSAccessKeyId=${encodeURIComponent(config.accessKeyId)}` +
    `&Expires=${expires}&Signature=${encodeURIComponent(signature)}`;

  return {
    url,
    expires_at: new Date(expires * 1000).toISOString(),
  };
}

export interface OssHead {
  contentLength: number | null;
}

export async function headObject(
  config: OssConfig,
  key: string,
  timeoutMs = 15_000,
): Promise<OssHead | null> {
  const res = await signedFetch(config, "HEAD", key, {}, "", timeoutMs);
  if (res.status === 404) return null;
  if (!res.ok) throw new AppError("UPSTREAM_ERROR");
  const raw = res.headers.get("content-length");
  if (raw === null) return { contentLength: null };
  const value = Number(raw);
  return { contentLength: Number.isSafeInteger(value) ? value : null };
}

export async function readRange(
  config: OssConfig,
  key: string,
  range: string,
  timeoutMs = 15_000,
): Promise<Uint8Array | null> {
  const res = await signedFetch(config, "GET", key, { Range: range }, "", timeoutMs);
  if (res.status === 404 || res.status === 416) return null;
  if (!res.ok) throw new AppError("UPSTREAM_ERROR");
  return new Uint8Array(await res.arrayBuffer());
}

/** 读回整个对象（tool-serve 二传手用）；404 返回 null，其他非 2xx 抛 UPSTREAM_ERROR。 */
export async function readObject(
  config: OssConfig,
  key: string,
  timeoutMs = 15_000,
): Promise<Uint8Array | null> {
  const res = await signedFetch(config, "GET", key, {}, "", timeoutMs);
  if (res.status === 404) return null;
  if (!res.ok) throw new AppError("UPSTREAM_ERROR");
  return new Uint8Array(await res.arrayBuffer());
}

/** 404 视为已删除；网络/5xx 抛 UPSTREAM_ERROR。 */
export async function deleteObject(
  config: OssConfig,
  key: string,
): Promise<boolean> {
  const res = await signedFetch(config, "DELETE", key);
  if (res.status === 404) return true;
  if (!res.ok) throw new AppError("UPSTREAM_ERROR");
  return true;
}

export interface OssObjectPage {
  keys: string[];
  nextToken: string | null;
}

/**
 * 使用 ListObjects V1（marker 分页），不引入 list-type=V2 的签名差异；
 * RAM 策略仍只需 oss:ListObjects。
 */
export async function listObjectKeysPage(
  config: OssConfig,
  prefix: string,
  marker: string | null,
  maxKeys = 1000,
  timeoutMs = 15_000,
): Promise<OssObjectPage> {
  const params = new URLSearchParams();
  params.set("prefix", prefix);
  params.set("max-keys", String(maxKeys));
  if (marker) params.set("marker", marker);

  const res = await signedFetch(
    config,
    "GET",
    "",
    undefined,
    `?${params.toString()}`,
    timeoutMs,
  );
  if (!res.ok) throw new AppError("UPSTREAM_ERROR");
  const xml = await res.text();
  const keys = extractXmlValues(xml, "Key").map(decodeXml);
  const truncated = extractXmlValues(xml, "IsTruncated")[0] === "true";
  const nextMarkerRaw = extractXmlValues(xml, "NextMarker")[0];
  // 无 delimiter 时 OSS 可能不返回 NextMarker；用本页最后一个 Key 继续。
  const nextToken = !truncated
    ? null
    : nextMarkerRaw
    ? decodeXml(nextMarkerRaw)
    : (keys[keys.length - 1] ?? null);
  return { keys, nextToken };
}

/**
 * 列出 u/ 前缀对象；默认最多 5,000 个，供清理单轮预算使用。
 * 分页直到 IsTruncated=false 或达到 maxKeys；不用于完整导出。
 */
export async function listAllObjectKeys(
  config: OssConfig,
  prefix = "u/",
  maxKeys = 5_000,
  timeoutMs = 2_500,
): Promise<string[]> {
  if (!Number.isInteger(maxKeys) || maxKeys < 1) {
    throw new AppError("INTERNAL");
  }

  // 清理单轮最多尝试两次；首连偶发挂起时 2.5s 中止并重试，
  // 把 cold-start/DNS/HTTP 异常限制在 5s 预算内。
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const result: string[] = [];
    let token: string | null = null;
    let pageCount = 0;
    try {
      do {
        const page = await listObjectKeysPage(
          config,
          prefix,
          token,
          1000,
          timeoutMs,
        );
        result.push(...page.keys);
        token = page.nextToken;
        pageCount += 1;
        if (result.length >= maxKeys) {
          result.length = maxKeys;
          break;
        }
        if (pageCount > 10_000) throw new AppError("UPSTREAM_ERROR");
      } while (token);
      return result;
    } catch (error) {
      if (attempt === 1) throw error;
    }
  }
  return [];
}

async function signedFetch(
  config: OssConfig,
  method: string,
  key: string,
  extraHeaders: Record<string, string> = {},
  query = "",
  timeoutMs = 15_000,
): Promise<Response> {
  const date = new Date().toUTCString();
  const canonicalResource = key
    ? `/${config.bucket}/${key}`
    : `/${config.bucket}/`;
  const stringToSign = `${method}\n\n\n${date}\n${canonicalResource}`;
  const signature = hmacSha1Base64(config.accessKeySecret, stringToSign);
  const path = key ? `/${encodeObjectPath(key)}` : "/";
  return await fetch(`${config.origin}${path}${query}`, {
    method,
    headers: {
      "Authorization": `OSS ${config.accessKeyId}:${signature}`,
      "Date": date,
      /* 要求 OSS 返回未压缩字节：text/html 等文本对象超过阈值会被 gzip，
         直接读 head 会拿到 gzip 头而误判 magic（S69 实测 1024B 门槛）。 */
      "Accept-Encoding": "identity",
      ...extraHeaders,
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
}

function encodeObjectPath(key: string): string {
  return key.split("/").map((part) => encodeURIComponent(part)).join("/");
}

function extractXmlValues(xml: string, tag: string): string[] {
  const expression = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "g");
  const values: string[] = [];
  for (const match of xml.matchAll(expression)) values.push(match[1]);
  return values;
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** 测试辅助：避免 Node 类型检查缺失；不进入网络路径。 */
export function _utf8(value: string): Uint8Array {
  return encoder.encode(value);
}

export function _text(value: Uint8Array): string {
  return decoder.decode(value);
}