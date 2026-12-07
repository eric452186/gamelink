import { requireApiAdmin } from "@/lib/auth/api";
import { ok, parseId, route } from "@/lib/http";
import { getMemberDetail } from "@/lib/services/crm";

export const GET = route<{ id: string }>(async (req, { params }) => {
  requireApiAdmin(req);
  const { id } = await params;
  return ok(getMemberDetail(parseId(id)));
});
