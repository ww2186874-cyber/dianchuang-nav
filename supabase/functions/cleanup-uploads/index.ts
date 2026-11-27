// 电创导航 · 成员社区 Edge Functions
// cleanup-uploads：超时 reservation / failed-deleting 重试 / u/ 前缀孤儿对象对账。
// 鉴权：x-cleanup-token（常量时间比较）或实时管理员 JWT；每轮写 cleanup_run 审计。
// 依据：docs/contracts/member-community.md v1.2.0 §11.2 第 4 步、§11.6、§12.2 #16、§14.3

import { AppError } from "../_shared/errors.ts";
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
import { dbRpc, dbSelect } from "../_shared/db.ts";
import { dbSelectAll } from "../_shared/read_all.ts";
import { dbInsertRow } from "../_shared/store.ts";
import {
  deleteObject,
  getOssConfig,
  listAllObjectKeys,
  type OssConfig,
} from "../_shared/oss.ts";
import { constantTimeEqual } from "../_shared/security.ts";
import {
  CLEANUP_TOKEN_HEADER,
  validateCleanupInput,
} from "../_shared/stage3_validate.ts";

interface AttachmentRow {
  id: string;
  owner_id: string;
  object_key: string;
  status: string;
}

interface Counts {
  scanned: number;
  deleted: number;
  failed: number;
}

// 单轮预算：cron 使用 30 秒超时，但函数自身限制在数秒内完成，
// 剩余项留给下一轮（状态与时间窗收敛，幂等）。
const MAX_STALE_ROWS_PER_RUN = 50;
const MAX_ORPHAN_SCAN_KEYS = 1_000;
const MAX_ORPHAN_DELETES_PER_RUN = 50;

export async function handleCleanupUploads(req: Request): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    let actorUserId: string | null = null;
    const providedToken = req.headers.get(CLEANUP_TOKEN_HEADER) ?? "";
    const expectedToken = Deno.env.get("CLEANUP_TOKEN")?.trim() ?? "";
    const tokenValid = providedToken.length > 0 && expectedToken.length > 0 &&
      constantTimeEqual(providedToken, expectedToken);
    if (!tokenValid) {
      const admin = await requireAdmin(req);
      actorUserId = admin.user.id;
    }

    const input = validateCleanupInput(await parseJsonObject(req));
    const oss = getOssConfig();
    const counts: Counts = { scanned: 0, deleted: 0, failed: 0 };

    const newlyFailed = new Set<string>();
    let operationError: unknown = null;
    try {
      if (input.mode === "expired" || input.mode === "all") {
        await cleanExpired(oss, counts, newlyFailed);
        // expired 轮也清扫历史 failed/deleting；cron 不再运行 mode=all。
        await retryFailedAndDeleting(oss, counts, newlyFailed);
      }
      if (input.mode === "orphans" || input.mode === "all") {
        await cleanOrphans(oss, counts);
      }
    } catch (error) {
      operationError = error;
    }

    // 即使列举/删除失败也落审计，避免 cron 超时后完全没有 cleanup_run。
    try {
      await dbInsertRow("admin_actions", {
        actor_user_id: actorUserId,
        action: "cleanup_run",
        target_type: "system",
        target_id: crypto.randomUUID(),
        request_id: requestId,
        metadata: {
          mode: input.mode,
          scanned: counts.scanned,
          deleted: counts.deleted,
          failed: counts.failed,
        },
      }, "id");
    } catch (auditError) {
      if (!operationError) operationError = auditError;
    }

    if (operationError) {
      if (operationError instanceof AppError) throw operationError;
      throw new AppError("UPSTREAM_ERROR");
    }

    return jsonSuccess(counts, requestId, req);
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

async function cleanExpired(
  oss: OssConfig,
  counts: Counts,
  newlyFailed: Set<string>,
): Promise<void> {
  const now = Date.now();
  const expiredBefore = new Date(now - 3_600_000).toISOString();
  const stuckBefore = new Date(now - 30 * 60_000).toISOString();

  const [expired, stuckVerifying] = await Promise.all([
    dbSelect<AttachmentRow>("attachments", {
      select: "id,owner_id,object_key,status",
      filters: {
        status: "in.(reserved,uploading,verifying)",
        upload_expires_at: `lt.${expiredBefore}`,
      },
      order: "id.asc",
      limit: MAX_STALE_ROWS_PER_RUN,
    }),
    dbSelect<AttachmentRow>("attachments", {
      select: "id,owner_id,object_key,status",
      filters: {
        status: "eq.verifying",
        updated_at: `lt.${stuckBefore}`,
      },
      order: "id.asc",
      limit: MAX_STALE_ROWS_PER_RUN,
    }),
  ]);

  const merged = new Map<string, AttachmentRow>();
  for (const row of [...expired, ...stuckVerifying]) merged.set(row.id, row);

  for (const row of merged.values()) {
    counts.scanned += 1;
    try {
      await deleteObject(oss, row.object_key);
      counts.deleted += 1;
      await dbRpc("release_upload", {
        p_attachment_id: row.id,
        p_owner_id: row.owner_id,
        p_target_status: "failed",
      });
      newlyFailed.add(row.id);
    } catch {
      counts.failed += 1;
    }
  }
}

async function retryFailedAndDeleting(
  oss: OssConfig,
  counts: Counts,
  skipIds: Set<string>,
): Promise<void> {
  const rows = await dbSelect<AttachmentRow>("attachments", {
    select: "id,owner_id,object_key,status",
    filters: { status: "in.(failed,deleting)" },
    order: "id.asc",
    limit: MAX_STALE_ROWS_PER_RUN,
  });

  for (const row of rows) {
    if (skipIds.has(row.id)) continue;
    counts.scanned += 1;
    try {
      await deleteObject(oss, row.object_key);
      counts.deleted += 1;
      await dbRpc("release_upload", {
        p_attachment_id: row.id,
        p_owner_id: row.owner_id,
        p_target_status: "deleted",
      });
    } catch {
      counts.failed += 1;
    }
  }
}

async function cleanOrphans(
  oss: OssConfig,
  counts: Counts,
): Promise<void> {
  const knownBefore = await loadKnownObjectKeys();
  const objectKeys = await listAllObjectKeys(
    oss,
    "u/",
    MAX_ORPHAN_SCAN_KEYS,
  );
  const knownAfter = await loadKnownObjectKeys();
  const known = new Set([...knownBefore, ...knownAfter]);

  let orphanDeletes = 0;
  for (const key of objectKeys) {
    counts.scanned += 1;
    if (known.has(key)) continue;
    if (orphanDeletes >= MAX_ORPHAN_DELETES_PER_RUN) break;
    try {
      await deleteObject(oss, key);
      orphanDeletes += 1;
      counts.deleted += 1;
    } catch {
      counts.failed += 1;
    }
  }
}

async function loadKnownObjectKeys(): Promise<string[]> {
  const rows = await dbSelectAll<{ object_key: string }>("attachments", {
    select: "object_key",
    filters: { status: "neq.deleted" },
    order: "id.asc",
  });
  return rows.map((row) => row.object_key);
}

Deno.serve(handleCleanupUploads);