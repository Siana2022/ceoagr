import { createClient } from "@/lib/supabase/server";
import { EMPTY_AI_SETTINGS, type OrgAiSettings } from "./types";

export async function getOrgAiSettings(): Promise<OrgAiSettings> {
  const supabase = await createClient();
  const { data } = await supabase.from("organizations").select("settings").maybeSingle();
  const ai = data?.settings?.ai;
  if (!ai || typeof ai !== "object") return EMPTY_AI_SETTINGS;
  return {
    enabled: Boolean((ai as Record<string, unknown>).enabled),
    endpoint: typeof (ai as Record<string, unknown>).endpoint === "string" ? ((ai as Record<string, unknown>).endpoint as string) : "",
    model: typeof (ai as Record<string, unknown>).model === "string" ? ((ai as Record<string, unknown>).model as string) : "",
  };
}
