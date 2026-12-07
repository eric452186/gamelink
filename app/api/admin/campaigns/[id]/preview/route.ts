import { requireApiAdmin } from "@/lib/auth/api";
import { ok, parseId, route } from "@/lib/http";
import { getCampaignStats, previewAudience } from "@/lib/services/campaigns";

export const POST = route<{ id: string }>(async (req, { params }) => {
  requireApiAdmin(req, { mutation: true });
  const { id } = await params;
  const campaign = getCampaignStats(parseId(id));
  return ok({ campaign, preview: previewAudience(campaign.segment) });
});
