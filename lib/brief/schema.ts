import { z } from "zod";

// Five sections, fixed order. Bullets stay at six or fewer.
// notify is true only when a person should act, or the run failed.
export const briefSchema = z.object({
  accountKpis: z.unknown(),
  campaigns: z.unknown(),
  adSetsAndCreatives: z.unknown(),
  blockers: z.array(
    z.object({
      severity: z.enum(["info", "warning", "critical"]),
      text: z.string(),
    }),
  ),
  bullets: z.array(z.string()).max(6),
  notify: z.boolean(),
});

export type Brief = z.infer<typeof briefSchema>;
