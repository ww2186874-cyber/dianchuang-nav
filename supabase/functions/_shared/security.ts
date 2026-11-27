// 电创导航 · 成员社区 Edge Functions
// 安全工具：常量时间比较、客户端 IP 提取。纯逻辑，不记录原文、不写日志。

/** 长度也参与比较；不因首位不同提前返回。 */
export function constantTimeEqual(left: string, right: string): boolean {
  const leftBytes = new TextEncoder().encode(left);
  const rightBytes = new TextEncoder().encode(right);
  const maxLength = Math.max(leftBytes.length, rightBytes.length);
  let diff = leftBytes.length ^ rightBytes.length;
  for (let index = 0; index < maxLength; index += 1) {
    diff |= (leftBytes[index] ?? 0) ^ (rightBytes[index] ?? 0);
  }
  return diff === 0;
}

/**
 * 只用于限流维度；原始 IP 不写库、不写日志。
 * 优先 x-forwarded-for 第一个地址，其次 x-real-ip。
 */
export function getClientIp(req: Request): string | null {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const candidate = forwarded || req.headers.get("x-real-ip")?.trim() || "";
  if (!candidate || candidate.length > 64) return null;
  if (!/^[0-9a-fA-F:.]+$/.test(candidate)) return null;
  return candidate;
}