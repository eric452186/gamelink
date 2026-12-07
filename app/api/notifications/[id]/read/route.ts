import { requireApiPlayer } from "@/lib/auth/api";
import { ok, parseId, route } from "@/lib/http";
import { markNotification } from "@/lib/services/campaigns";

export const POST = route<{ id: string }>(async (req, { params }) => {
  const user = requireApiPlayer(req, { mutation: true });
  const { id } = await params;
  return ok(markNotification(user.id, parseId(id), "read"));
});
