import { assertSameOrigin } from "@/lib/auth/csrf";
import { clientIp } from "@/lib/auth/rate-limit";
import { SESSION_COOKIE, sessionCookieOptions, shouldUseSecureCookie } from "@/lib/auth/session";
import { ok, parseJson, route } from "@/lib/http";
import { loginWithPassword } from "@/lib/services/auth";
import { loginSchema } from "@/lib/validation";

export const POST = route(async (req) => {
  assertSameOrigin(req);
  const input = await parseJson(req, loginSchema);
  const result = await loginWithPassword(input, clientIp(req));
  const res = ok({ user: result.user });
  res.cookies.set(SESSION_COOKIE, result.token, sessionCookieOptions(shouldUseSecureCookie(req), result.expiresAt));
  return res;
});
