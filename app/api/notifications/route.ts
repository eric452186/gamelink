import { requireApiPlayer } from "@/lib/auth/api";
import { ok, route } from "@/lib/http";
import { listNotifications, unreadNotificationCount } from "@/lib/services/campaigns";

export const GET = route(async (req) => {
  const user = requireApiPlayer(req);
  return ok({ notifications: listNotifications(user.id), unread: unreadNotificationCount(user.id) });
});
