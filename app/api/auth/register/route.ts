import { assertSameOrigin } from "@/lib/auth/csrf";
import { SESSION_COOKIE, sessionCookieOptions, shouldUseSecureCookie } from "@/lib/auth/session";
import { ok, parseJson, route } from "@/lib/http";
import { registerPlayer } from "@/lib/services/auth";
import { registerSchema } from "@/lib/validation";

/** 註冊：只能建立 PLAYER（schema 為 strict，夾帶 role/points 等欄位會被 400 拒絕）。 */
export const POST = route(async (req) => {
  assertSameOrigin(req);
  const input = await parseJson(req, registerSchema);
  const result = await registerPlayer(input);
  const res = ok({ user: result.user }, { status: 201 });
  res.cookies.set(SESSION_COOKIE, result.token, sessionCookieOptions(shouldUseSecureCookie(req), result.expiresAt));
  return res;
});
