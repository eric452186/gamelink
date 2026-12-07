import { requireApiPlayer } from "@/lib/auth/api";
import { ok, parseId, route } from "@/lib/http";
import { markNotification } from "@/lib/services/campaigns";

/** 記錄站內通知點擊（非郵件追蹤）；只能操作自己的通知。 */
export const POST = route<{ id: string }>(async (req, { params }) => {
  const user = requireApiPlayer(req, { mutation: true });
  const { id } = await params;
  return ok(markNotification(user.id, parseId(id), "click"));
});
