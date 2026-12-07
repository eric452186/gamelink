import { requireApiPlayer } from "@/lib/auth/api";
import { getDb } from "@/lib/db";
import { ok, route } from "@/lib/http";
import { listAssets, publicAsset } from "@/lib/services/assets";

export const GET = route(async (req) => {
  const user = requireApiPlayer(req);
  return ok({ assets: listAssets(getDb(), user.id).map(publicAsset) });
});
