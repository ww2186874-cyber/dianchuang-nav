// 电创导航 · 成员社区 Edge Functions
// admin-read：管理员只读数据，字段白名单 + 分页 ≤200 + no-store/Vary。
// 依据：docs/contracts/member-community.md §7.9、§12.2 #11、§12.2.1
//
// 只返回契约白名单字段；application_detail 才含真名/学号/备注/联系方式；
// 其他 action 不返回私密字段，任何 action 都不返回 attachments.object_key。

import {
  enforceAllowedOrigin,
  getRequestId,
  handlePreflight,
  jsonError,
  jsonSuccess,
  parseJsonObject,
  requirePost,
} from "../_shared/http.ts";
import { requireAdmin } from "../_shared/auth.ts";
import { dbSelect, dbSelectOne } from "../_shared/db.ts";
import { enforceUserRateLimit } from "../_shared/ratelimit.ts";
import {
  validateAdminReadInput,
  type AdminReadInput,
} from "../_shared/validate.ts";
import { AppError } from "../_shared/errors.ts";

const QUOTA_LIMIT = 524_288_000;

interface ProfileRow {
  id: string;
  nickname: string | null;
  status: string;
  created_at: string;
  approved_at: string | null;
}

interface PrivateRow {
  real_name: string | null;
  student_id: string | null;
  apply_note: string | null;
  contact: string | null;
}

interface QuotaRow {
  id: string;
  nickname: string | null;
  status: string;
  quota_bytes_used: number;
  quota_reserved_bytes: number;
}

interface AttachmentRow {
  id: string;
  post_id: string | null;
  kind: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  status: string;
}

export async function handleAdminRead(req: Request): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const admin = await requireAdmin(req);
    const input = validateAdminReadInput(await parseJsonObject(req));
    await enforceUserRateLimit("admin-read", admin.user.id, 120, 3_600);

    switch (input.action) {
      case "pending_applications":
        return jsonSuccess(await pendingApplications(input), requestId, req);
      case "application_detail":
        return jsonSuccess(await applicationDetail(input), requestId, req);
      case "audit":
        return jsonSuccess(await auditRows(input), requestId, req);
      case "member_quota":
        return jsonSuccess(await memberQuota(input), requestId, req);
      case "hidden_content":
        return jsonSuccess(await hiddenContent(input), requestId, req);
      default:
        throw new AppError("VALIDATION_FAILED");
    }
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

async function pendingApplications(input: AdminReadInput) {
  const rows = await dbSelect<{
    id: string;
    nickname: string | null;
    status: string;
    created_at: string;
  }>("profiles", {
    select: "id,nickname,status,created_at",
    filters: { status: "eq.pending" },
    order: "created_at.asc",
    limit: input.limit,
    offset: input.offset,
  });

  return rows.map((row) => ({
    user_id: row.id,
    nickname: row.nickname,
    status: row.status,
    created_at: row.created_at,
  }));
}

async function applicationDetail(input: AdminReadInput) {
  if (!input.targetUserId) throw new AppError("VALIDATION_FAILED");

  const profile = await dbSelectOne<ProfileRow>("profiles", {
    select: "id,nickname,status,created_at,approved_at",
    filters: { id: `eq.${input.targetUserId}` },
  });
  if (!profile) throw new AppError("NOT_FOUND");

  const privateRow = await dbSelectOne<PrivateRow>("profile_private", {
    select: "real_name,student_id,apply_note,contact",
    filters: { user_id: `eq.${input.targetUserId}` },
  });

  return {
    user_id: profile.id,
    nickname: profile.nickname,
    status: profile.status,
    created_at: profile.created_at,
    approved_at: profile.approved_at,
    real_name: privateRow?.real_name ?? null,
    student_id: privateRow?.student_id ?? null,
    apply_note: privateRow?.apply_note ?? null,
    contact: privateRow?.contact ?? null,
  };
}

async function auditRows(input: AdminReadInput) {
  return await dbSelect<{
    id: number;
    actor_user_id: string | null;
    action: string;
    target_type: string;
    target_id: string;
    reason: string | null;
    request_id: string | null;
    created_at: string;
    metadata: Record<string, unknown>;
  }>("admin_actions", {
    select:
      "id,actor_user_id,action,target_type,target_id,reason,request_id,created_at,metadata",
    order: "created_at.desc",
    limit: input.limit,
    offset: input.offset,
  });
}

async function memberQuota(input: AdminReadInput) {
  if (input.targetUserId) {
    const row = await dbSelectOne<QuotaRow>("profiles", {
      select: "id,nickname,status,quota_bytes_used,quota_reserved_bytes",
      filters: { id: `eq.${input.targetUserId}` },
    });
    if (!row) throw new AppError("NOT_FOUND");
    return [mapQuota(row)];
  }

  const rows = await dbSelect<QuotaRow>("profiles", {
    select: "id,nickname,status,quota_bytes_used,quota_reserved_bytes",
    order: "id.asc",
    limit: input.limit,
    offset: input.offset,
  });
  return rows.map(mapQuota);
}

function mapQuota(row: QuotaRow) {
  return {
    user_id: row.id,
    nickname: row.nickname,
    status: row.status,
    quota_bytes_used: row.quota_bytes_used,
    quota_reserved_bytes: row.quota_reserved_bytes,
    quota_limit: QUOTA_LIMIT,
  };
}

async function hiddenContent(input: AdminReadInput) {
  // 三个集合共用一个 limit 预算，避免一次返回 >200 条；每类至少 1 条。
  const perTypeLimit = Math.max(1, Math.floor(input.limit / 3));

  const posts = await dbSelect<{
    id: string;
    type: string;
    title: string;
    status: string;
    author_id: string;
    is_featured: boolean;
    updated_at: string;
  }>("posts", {
    select: "id,type,title,status,author_id,is_featured,updated_at",
    filters: { status: "eq.hidden" },
    order: "updated_at.desc",
    limit: perTypeLimit,
    offset: input.offset,
  });

  const comments = await dbSelect<{
    id: string;
    post_id: string;
    author_id: string;
    body: string;
    status: string;
    created_at: string;
  }>("comments", {
    select: "id,post_id,author_id,body,status,created_at",
    filters: { status: "eq.hidden" },
    order: "created_at.desc",
    limit: perTypeLimit,
    offset: input.offset,
  });

  // 非公开/待处理的附件；不返回 object_key。
  const nonReadyAttachments = await dbSelect<AttachmentRow>("attachments", {
    select: "id,post_id,kind,file_name,mime_type,size_bytes,status",
    filters: {
      status: "in.(reserved,uploading,verifying,deleting,failed)",
    },
    order: "id.asc",
    limit: perTypeLimit,
    offset: input.offset,
  });

  // 隐藏帖子下的 ready 附件也应让管理员看到，便于处置。
  const hiddenPostIds = posts.map((post) => post.id);
  const hiddenPostAttachments = hiddenPostIds.length === 0
    ? []
    : await dbSelect<AttachmentRow>("attachments", {
      select: "id,post_id,kind,file_name,mime_type,size_bytes,status",
      filters: { post_id: `in.(${hiddenPostIds.join(",")})` },
      order: "id.asc",
      limit: perTypeLimit,
      offset: input.offset,
    });

  const merged = new Map<string, AttachmentRow>();
  for (const row of [...nonReadyAttachments, ...hiddenPostAttachments]) {
    merged.set(row.id, row);
  }
  const attachments = [...merged.values()].slice(0, perTypeLimit);

  return { posts, comments, attachments };
}

Deno.serve(handleAdminRead);
