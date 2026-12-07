import { requireApiPlayer } from "@/lib/auth/api";
import { Errors, ok, parseJson, route } from "@/lib/http";
import { completeTask } from "@/lib/services/tasks";
import { adventureCompleteSchema, advancedCompleteSchema } from "@/lib/validation";

/** 互動任務完成：答案／路線只在伺服器端驗證；前端無法指定獎勵。 */
export const POST = route<{ taskId: string }>(async (req, { params }) => {
  const user = requireApiPlayer(req, { mutation: true });
  const { taskId } = await params;
  if (taskId === "DAILY_ADVENTURE") {
    const body = await parseJson(req, adventureCompleteSchema);
    return ok(completeTask(user.id, taskId, { answers: body.answers }));
  }
  if (taskId === "ADVANCED_CHALLENGE") {
    const body = await parseJson(req, advancedCompleteSchema);
    return ok(completeTask(user.id, taskId, { path: body.path }));
  }
  if (taskId === "DAILY_LOGIN" || taskId === "LOGIN_STREAK_7") {
    throw Errors.rule(400, "AUTO_TASK", "此任務由系統依登入紀錄自動判定，請直接領取");
  }
  throw Errors.notFound("找不到此任務");
});
