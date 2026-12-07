import { assertSameOrigin } from "@/lib/auth/csrf";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { ok, route } from "@/lib/http";
import { logout } from "@/lib/services/auth";

/** 登出：撤銷資料庫中的 session，並清除 cookie。之後同一 token 一律 401。 */
export const POST = route(async (req) => {
  assertSameOrigin(req);
  logout(req.cookies.get(SESSION_COOKIE)?.value);
  const res = ok({ loggedOut: true });
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  return res;
});
