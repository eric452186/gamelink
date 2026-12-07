import { requireApiAdmin } from "@/lib/auth/api";
import { ok, route } from "@/lib/http";
import { getAdminMetrics } from "@/lib/services/crm";

export const GET = route(async (req) => {
  requireApiAdmin(req);
  return ok(getAdminMetrics());
});
