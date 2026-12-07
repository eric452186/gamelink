import { requireApiUser } from "@/lib/auth/api";
import { ok, route } from "@/lib/http";
import { getMembershipOverview } from "@/lib/services/members";

export const GET = route(async (req) => {
  const user = requireApiUser(req);
  if (user.role === "ADMIN") return ok({ user, membership: null });
  return ok({ user, membership: getMembershipOverview(user.id) });
});
