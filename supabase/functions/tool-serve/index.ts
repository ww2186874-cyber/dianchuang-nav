// 电创导航 · 成员社区 Edge Functions
// tool-serve：工具帖 HTML 直出（二传手）。
// 依据：docs/contracts/maintenance.md S69。
//
// GET /functions/v1/tool-serve?post=<uuid>[&download=1]
//   * 校验：帖子存在、type=tool、status=published、未删除，且有且仅有 1 个 status=ready 的 text/html 附件；
//     任一不符统一 404（不泄露原因）；不需要登录（与浏览帖一致）。
//   * 服务端签名 GET 把对象读回再直出（服务端读取不受 x-oss-force-download 影响）。
//   * 响应头固定：text/html + inline + CSP sandbox + frame-ancestors + nosniff + no-referrer + no-store。
//   * ?download=1 只把 Content-Disposition 改成 attachment，其余头不变。

import { getRequestId } from "../_shared/http.ts";
import { dbSelect } from "../_shared/db.ts";
import { getOssConfig, readObject } from "../_shared/oss.ts";

interface PostRow {
  id: string;
  type: string;
  status: string;
  author_id: string;
}

interface AttachmentRow {
  id: string;
  object_key: string;
  mime_type: string;
  status: string;
  size_bytes: number;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TOOL_CSP =
  "sandbox allow-scripts allow-forms allow-modals allow-downloads; " +
  "frame-ancestors https://ww2186874-cyber.github.io http://127.0.0.1:8123";

function notFound(requestId: string, req: Request): Response {
  return new Response("Not Found", {
    status: 404,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...corsHeaders(req),
      "X-Request-Id": requestId,
    },
  });
}

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin");
  const allowed = [
    "https://ww2186874-cyber.github.io",
    "http://127.0.0.1:8123",
  ];
  if (origin && allowed.includes(origin)) {
    return {
      "Access-Control-Allow-Origin": origin,
      "Vary": "Origin",
    };
  }
  return {};
}

export async function handleToolServe(req: Request): Promise<Response> {
  const requestId = getRequestId(req);

  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...corsHeaders(req),
        "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
        "Access-Control-Max-Age": "600",
      },
    });
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { "Allow": "GET, HEAD, OPTIONS", "X-Request-Id": requestId },
    });
  }

  try {
    const url = new URL(req.url);
    const postId = (url.searchParams.get("post") ?? "").trim();
    const download = url.searchParams.get("download") === "1";
    if (!UUID_PATTERN.test(postId)) return notFound(requestId, req);

    const post = await dbSelect<PostRow>("posts", {
      select: "id,type,status,author_id",
      filters: { id: `eq.${postId}` },
      limit: 1,
    }).then((rows) => rows[0] ?? null);
    if (!post || post.type !== "tool" || post.status !== "published") {
      return notFound(requestId, req);
    }

    const attachments = await dbSelect<AttachmentRow>("attachments", {
      select: "id,object_key,mime_type,status,size_bytes",
      filters: { post_id: `eq.${post.id}`, kind: "eq.post_file" },
    });
    const htmls = attachments.filter((a) =>
      a.mime_type === "text/html" && a.status === "ready"
    );
    if (htmls.length !== 1) return notFound(requestId, req);

    const bytes = await readObject(getOssConfig(), htmls[0].object_key);
    if (!bytes) return notFound(requestId, req);

    const headers: Record<string, string> = {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": download
        ? 'attachment; filename="tool.html"'
        : "inline",
      "Content-Security-Policy": TOOL_CSP,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-store",
      "X-Request-Id": requestId,
      ...corsHeaders(req),
    };

    if (req.method === "HEAD") {
      headers["Content-Length"] = String(bytes.byteLength);
      return new Response(null, { status: 200, headers });
    }
    return new Response(bytes, { status: 200, headers });
  } catch (_error) {
    // 上游读失败/数据库异常：同样按 404 处理，不暴露内部原因
    return notFound(requestId, req);
  }
}

Deno.serve(handleToolServe);
