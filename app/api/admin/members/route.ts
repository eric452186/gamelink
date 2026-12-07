import { requireApiAdmin } from "@/lib/auth/api";
import { ok, parseQuery, route } from "@/lib/http";
import { listMembers } from "@/lib/services/crm";
import { adminMemberQuerySchema as query } from "@/lib/validation";

export const GET = route(async (req) => {
  requireApiAdmin(req);
  const params = parseQuery(req, query);
  const members = listMembers(params);
  return ok({ total: members.length, members });
});
