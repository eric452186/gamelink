import { requireApiPlayer } from "@/lib/auth/api";
import { ok, route } from "@/lib/http";
import { listAvailableCoupons } from "@/lib/services/shop";

export const GET = route(async (req) => {
  const user = requireApiPlayer(req);
  return ok({ coupons: listAvailableCoupons(user.id) });
});
