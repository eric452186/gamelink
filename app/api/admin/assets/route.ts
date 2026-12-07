import { requireApiAdmin } from "@/lib/auth/api";
import { ok, parseQuery, route } from "@/lib/http";
import { listAdminAssets } from "@/lib/services/admin";
import { adminAssetQuerySchema as query } from "@/lib/validation";

export const GET = route(async (req) => {
  requireApiAdmin(req);
  return ok({ assets: listAdminAssets(parseQuery(req, query)) });
});
