import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/lib/db";
import { recordDailyActivity, requireUserRow, toSessionUser, type SessionUser } from "@/lib/services/users";
import { SESSION_COOKIE, findSessionUser } from "./session";

/** Server Component 用：讀取 HttpOnly cookie 並在伺服器端驗證 session（每個請求快取一次）。 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = getDb();
  const now = new Date();
  const row = findSessionUser(db, token, now);
  if (!row) return null;
  if (row.role === "PLAYER" && recordDailyActivity(db, row.id, now)) {
    return toSessionUser(requireUserRow(db, row.id));
  }
  return toSessionUser(row);
});

/** 玩家頁面：未登入導向登入頁；管理員導向後台。 */
export async function requirePlayer(nextPath = "/dashboard"): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  if (user.role !== "PLAYER") redirect("/admin");
  return user;
}

/** 後台頁面：未登入導向登入頁；非管理員導向 403 說明頁。 */
export async function requireAdmin(nextPath = "/admin"): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  if (user.role !== "ADMIN") redirect("/forbidden");
  return user;
}
