import { requireApiPlayer } from "@/lib/auth/api";
import { LEVELS } from "@/lib/domain/levels";
import { ok, route } from "@/lib/http";
import { getMembershipOverview } from "@/lib/services/members";

export const GET = route(async (req) => {
  const user = requireApiPlayer(req);
  return ok({ ...getMembershipOverview(user.id), levels: LEVELS });
});
