import { requireApiAdmin } from "@/lib/auth/api";
import { ok, parseJson, route } from "@/lib/http";
import { createCampaign, listCampaigns } from "@/lib/services/campaigns";
import { campaignCreateSchema } from "@/lib/validation";

export const GET = route(async (req) => {
  requireApiAdmin(req);
  return ok({ campaigns: listCampaigns() });
});

export const POST = route(async (req) => {
  const admin = requireApiAdmin(req, { mutation: true });
  const input = await parseJson(req, campaignCreateSchema);
  return ok({ campaign: createCampaign(admin.id, input) }, { status: 201 });
});
