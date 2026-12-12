import type { NextRequest } from "next/server";

/**
 * Extracts the real client IP address safely in production and development environments.
 * Checks trusted upstream reverse proxy headers (x-real-ip, cf-connecting-ip) first,
 * and falls back to the rightmost (closest trusted proxy hop) of x-forwarded-for to prevent
 * client IP header spoofing and rate limit bypasses.
 */
export function clientIp(req: NextRequest): string {
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    // Use the rightmost hop (nearest trusted proxy) rather than client-controlled leftmost hop
    return parts[parts.length - 1] || "unknown";
  }

  return "unknown";
}
