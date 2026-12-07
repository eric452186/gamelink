import { Errors } from "@/lib/errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function hostOf(value: string): string | null {
  try {
    return new URL(value).host.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * 變更資料的請求檢查 Origin（CSRF 防護，搭配 SameSite=Lax cookie）。
 * - Origin 必須與請求的 Host（或反向代理的 X-Forwarded-Host）一致。
 * - 沒有 Origin 時，只接受瀏覽器標示 Sec-Fetch-Site: same-origin 的請求。
 */
export function assertSameOrigin(req: Request): void {
  if (SAFE_METHODS.has(req.method.toUpperCase())) return;
  const headers = req.headers;
  const expectedHost = (headers.get("x-forwarded-host") ?? headers.get("host") ?? hostOf(req.url) ?? "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  const origin = headers.get("origin");
  if (origin && origin !== "null") {
    const originHost = hostOf(origin);
    if (originHost && expectedHost && originHost === expectedHost) return;
    throw Errors.forbidden("來源驗證失敗（Origin 不符），已拒絕此請求");
  }
  if (headers.get("sec-fetch-site") === "same-origin") return;
  throw Errors.forbidden("缺少 Origin 標頭，已拒絕可能的跨站請求");
}
