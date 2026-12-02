-- 0029_quota_delete_fallback.sql
-- 依据：maintenance §G.2 T40「profiles.quota_bytes_used 无删除兜底」。
--
-- 方案（iris）：attachments 加 AFTER DELETE 触发器；只有 OLD.quota_settled=true
-- 才回退 profiles.quota_bytes_used，回退值用 greatest(0, used - size) 兜底。
--
-- 语义核实（对照 0012_quota_functions.sql，实际字段名/语义与本方案一致）：
--   * quota_settled=true 的含义就是「该行 size_bytes 已计入 profiles.quota_bytes_used」
--     （commit_upload 置 true；0012 头注释与 0005 列注释同口径）；
--   * release_upload 在 deleting → deleted 分支里把「used -= size」与
--     「quota_settled = false」放在**同一个 UPDATE**：
--       update public.attachments set status='deleted', quota_settled=false ...
--     因此正常释放路径留下的行必然是 settled=false，本触发器不会再扣一次（不双扣）；
--   * 0005 的 attachments_settled_flag 约束保证 settled=true 只出现在 ready/deleting，
--     即「settled 必已计入 used」，触发器条件与约束口径一致；
--   * failed / reserved / uploading / verifying / deleted 行一律 settled=false，
--     删除时触发器为空操作。
--
-- 兜底覆盖的场景：绕过 Edge 的直接行删除（历史清库脚本、控制台手删、将来任何
-- 直接 `delete from public.attachments` 或级联路径）此前不会经过 release_upload，
-- 配额只增不减；本触发器在同一事务内把 used 扣回。
--
-- 边界：
--   * security definer：需要写 profiles.quota_bytes_used。函数不接受任何外部入参，
--     只按「被删行自身的 size_bytes / owner_id」扣减，无法用于给他人加/减任意额度；
--     与 0005 的防误删触发器（security invoker，只抛错不写表）不同，理由记录在此。
--   * 兜底逻辑**绝不阻断删除**：profiles 行在同一条语句中被级联删除等异常场景下
--     静默跳过（exception 分支只吞掉写 profiles 的失败，不吞触发器外层的错误）。
--   * 只回退 used，不碰 reserved：reserved 只存在于未结算行，删除时由 release_upload 释放。
--   * 只用于触发器调用，不向任何角色授 EXECUTE（与 0005 的触发器函数同口径）。
--
-- 回滚（down）：
--   drop trigger if exists attachments_refund_quota_on_delete on public.attachments;
--   drop function if exists public.refund_attachment_quota_on_delete();
--
-- 应用（dev）：supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/migrations/0029_quota_delete_fallback.sql
-- 行为断言：supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/tests/007_quota_fallback_checks.sql

-- ---------------------------------------------------------------------------
-- 1. 回退函数（仅触发器调用）
-- ---------------------------------------------------------------------------
create or replace function public.refund_attachment_quota_on_delete()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.quota_settled then
    begin
      update public.profiles
        set quota_bytes_used = greatest(0, quota_bytes_used - old.size_bytes)
      where id = old.owner_id;
    exception
      when others then
        -- 兜底不得阻断删除：例如 profiles 行在同一条语句里被级联删除时，
        -- 回退已无意义且不应让父语句失败。
        null;
    end;
  end if;
  return old;
end;
$$;

-- 幂等重建触发器（迁移重放安全）
drop trigger if exists attachments_refund_quota_on_delete on public.attachments;

create trigger attachments_refund_quota_on_delete
  after delete on public.attachments
  for each row execute function public.refund_attachment_quota_on_delete();

-- ---------------------------------------------------------------------------
-- 2. EXECUTE：只由触发器调用，不授任何角色
-- ---------------------------------------------------------------------------
revoke all on function public.refund_attachment_quota_on_delete() from public;
revoke all on function public.refund_attachment_quota_on_delete() from anon, authenticated, service_role;

comment on function public.refund_attachment_quota_on_delete()
is 'T40 兜底：attachments 行被物理删除且 quota_settled=true 时回退 profiles.quota_bytes_used；仅触发器调用，正常 release_upload 路径已置 settled=false，不会双扣。';