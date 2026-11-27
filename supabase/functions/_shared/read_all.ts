// 电创导航 · 成员社区 Edge Functions
// 只读分页辅助：按稳定 order 读完全部匹配行；不改既有 db.ts 行为。
// 用于 post-delete / account-delete / cleanup-uploads 这类需要遍历全部附件的收尾流程。

import { AppError } from "./errors.ts";
import { dbSelect, type SelectOptions } from "./db.ts";

export async function dbSelectAll<T>(
  table: string,
  options: SelectOptions,
  pageSize = 500,
): Promise<T[]> {
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 1000) {
    throw new AppError("INTERNAL");
  }
  const rows: T[] = [];
  let offset = 0;
  while (true) {
    const page = await dbSelect<T>(table, {
      ...options,
      limit: pageSize,
      offset,
    });
    rows.push(...page);
    if (page.length < pageSize) break;
    offset += pageSize;
  }
  return rows;
}