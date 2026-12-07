import { requireApiPlayer } from "@/lib/auth/api";
import { ok, route } from "@/lib/http";
import { getPointsHistory } from "@/lib/services/members";

export const GET = route(async (req) => {
  const user = requireApiPlayer(req);
  return ok({ points: user.points, xp: user.xp, ledger: getPointsHistory(user.id) });
});
