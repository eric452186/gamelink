import { requireApiAdmin } from "@/lib/auth/api";
import { ok, parseId, route } from "@/lib/http";
import { getCampaignStats, sendCampaign } from "@/lib/services/campaigns";

/** 送出：重新計算受眾並寫入收件快照；重送不會重複發給同一會員。 */
export const POST = route<{ id: string }>(async (req, { params }) => {
  const admin = requireApiAdmin(req, { mutation: true });
  const { id } = await params;
  const result = sendCampaign(admin.id, parseId(id));
  return ok({ ...result, campaign: getCampaignStats(result.campaignId) });
});
