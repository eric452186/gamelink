import { requireApiPlayer } from "@/lib/auth/api";
import { ok, route } from "@/lib/http";
import { claimTask } from "@/lib/services/tasks";

export const POST = route<{ taskId: string }>(async (req, { params }) => {
  const user = requireApiPlayer(req, { mutation: true });
  const { taskId } = await params;
  return ok(claimTask(user.id, taskId));
});
