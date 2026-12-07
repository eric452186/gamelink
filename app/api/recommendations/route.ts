import { requireApiPlayer } from "@/lib/auth/api";
import { ok, route } from "@/lib/http";
import { getRecommendations } from "@/lib/services/crm";

export const GET = route(async (req) => {
  const user = requireApiPlayer(req);
  return ok({ recommendations: getRecommendations(user.id) });
});
