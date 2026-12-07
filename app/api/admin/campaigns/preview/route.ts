import { requireApiAdmin } from "@/lib/auth/api";
import { ok, parseJson, route } from "@/lib/http";
import { previewAudience } from "@/lib/services/campaigns";
import { campaignPreviewSchema } from "@/lib/validation";

/** 建立活動前預覽：目前符合條件的會員數（送出時會重新計算）。 */
export const POST = route(async (req) => {
  requireApiAdmin(req, { mutation: true });
  const { segment } = await parseJson(req, campaignPreviewSchema);
  return ok(previewAudience(segment));
});
