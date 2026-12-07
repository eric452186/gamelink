import { requireApiPlayer } from "@/lib/auth/api";
import { ok, route } from "@/lib/http";
import { getTaskBoard } from "@/lib/services/tasks";

export const GET = route(async (req) => {
  const user = requireApiPlayer(req);
  return ok(getTaskBoard(user.id));
});
