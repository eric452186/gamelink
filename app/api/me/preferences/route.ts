import { requireApiPlayer } from "@/lib/auth/api";
import { ok, parseJson, route } from "@/lib/http";
import { updatePreferences } from "@/lib/services/members";
import { preferencesSchema } from "@/lib/validation";

export const PATCH = route(async (req) => {
  const user = requireApiPlayer(req, { mutation: true });
  const input = await parseJson(req, preferencesSchema);
  return ok({ user: updatePreferences(user.id, input) });
});
