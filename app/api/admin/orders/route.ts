import { requireApiAdmin } from "@/lib/auth/api";
import { ok, parseQuery, route } from "@/lib/http";
import { listAdminOrders } from "@/lib/services/admin";
import { adminOrderQuerySchema as query } from "@/lib/validation";

export const GET = route(async (req) => {
  requireApiAdmin(req);
  return ok({ orders: listAdminOrders(parseQuery(req, query)) });
});
