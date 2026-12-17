import { z } from "zod";

export const aiSettingsSchema = z.object({
  enabled: z.boolean(),
  endpoint: z
    .string()
    .trim()
    .max(300)
    .refine((v) => v === "" || /^https?:\/\/\S+$/.test(v), "La URL debe empezar por http:// o https://"),
  model: z.string().trim().max(120),
});
