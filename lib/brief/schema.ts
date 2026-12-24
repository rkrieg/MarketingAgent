import { z } from "zod";
import { rulesSchema } from "./rules";

// Five sections, fixed order. Bullets stay at six or fewer.
// notify is true only when a person should act, or the run failed.
// Money numbers come from Periscope. Status, budgets, learning, hook and hold come from Meta.
// A missing number is null. Never fill one in.

const num = z.number().nullable();

const range = z.object({ start: z.string(), end: z.string() });

export const kpiSchema = z.object({
  spend: num,
  leads: num,
  cpl: num,
  revenue: num, // revenue window (cut two days)
  rpl: num, // revenue window
  roas: num, // revenue window
  funnel: z.array(z.object({ label: z.string(), value: num })),
});

export const recommendationSchema = z.object({
  action: z.enum(["raise", "trim", "kill"]),
  budgetFrom: num,
  budgetTo: num,
  reason: z.string(),
  // What should happen once the call is made. Missing on briefs saved before this was added.
  expect: z.string().optional(),
  // The brief that first made this same call, when it is still not done. Set in code.
  firstAsOf: z.string().optional(),
});

// Inputs to the budget rules for the object that owns the budget.
export const checksSchema = z.object({
  roasVsAccount: num, // 14d revenue window, ratio to the account's own segment ROAS
  cplVsAccount7: num,
  cplVsAccount14: num,
  lifetimeSpend: z.number(),
  lifetimeLeads: z.number(),
  lastBudgetChange: z.string().nullable(),
  cooldownClear: z.boolean(),
  raiseCandidate: z.boolean(),
  raiseEligible: z.boolean(),
  raiseBlockedBy: z.array(z.string()),
  trimCandidate: z.boolean(),
  trimEligible: z.boolean(),
  trimBlockedBy: z.array(z.string()),
});

export const campaignRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  bbys: z.boolean(),
  status: z.string().nullable(),
  dailyBudget: num,
  lifetimeBudget: num,
  isCbo: z.boolean(),
  d7: kpiSchema,
  d14: kpiSchema,
  roasVsAccount: num,
  checks: checksSchema.nullable(),
  recommendation: recommendationSchema.nullable(),
});

export const adSetRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  campaignId: z.string(),
  bbys: z.boolean(),
  status: z.string().nullable(),
  learningStage: z.string().nullable(),
  dailyBudget: num,
  lifetimeBudget: num,
  budgetOwner: z.enum(["adset", "campaign"]),
  ageDays: num,
  isNew: z.boolean(),
  killGate: z.enum(["gate1", "gate2"]).nullable(),
  gate2Cpl: num, // new ad sets: 1.75x the segment's 14d CPL
  d7: kpiSchema,
  d14: kpiSchema,
  baseline: z.object({ cpl: num, roas: num }),
  hookRate: num,
  holdRate: num,
  checks: checksSchema.nullable(),
  recommendation: recommendationSchema.nullable(),
});

export const creativeRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  adSetId: z.string(),
  adSetName: z.string().nullable(),
  status: z.string(),
  createdOn: z.string(),
  spend: num,
  leads: num,
  cpl: num,
  hookRate: num,
  holdRate: num,
  disapproval: z.string().nullable(),
});

export const blockerSchema = z.object({
  severity: z.enum(["info", "warning", "critical"]),
  text: z.string(),
  // "followUp" is what happened to the last brief's calls. The dashboard shows those apart from issues.
  kind: z.enum(["followUp"]).optional(),
});

export const segmentKeys = ["core", "bbys", "allIn"] as const;
export const windowKeys = ["7d", "14d", "8w"] as const;

export const briefSchema = z.object({
  version: z.literal(1),
  status: z.enum(["ok", "partial", "failed"]),
  account: z.object({
    id: z.string(),
    name: z.string().nullable(),
    timezone: z.string(),
  }),
  asOf: z.string(),
  windows: z.object({
    d7: range,
    d14: range,
    d7Revenue: range,
    d14Revenue: range,
    baseline: range,
    baselineRevenue: range,
  }),
  // 1. Account KPIs. Core is everything but Buy Before You Sell. All-in reconciles.
  accountKpis: z
    .object({
      rows: z.array(
        z.object({
          window: z.enum(windowKeys),
          segment: z.enum(segmentKeys),
          kpi: kpiSchema,
        }),
      ),
    })
    .nullable(),
  // 2. Campaigns, shown once per window.
  campaigns: z.array(campaignRowSchema),
  // 3. Ad sets, one table per campaign, plus new creatives.
  adSetsAndCreatives: z.object({
    groups: z.array(
      z.object({
        campaignId: z.string(),
        campaignName: z.string(),
        adSets: z.array(adSetRowSchema),
      }),
    ),
    newCreatives: z.array(creativeRowSchema),
    raiseGates: z.object({
      candidates: z.number(),
      eligible: z.number(),
      heldBy: z.array(z.object({ gate: z.string(), count: z.number() })),
    }),
  }),
  // 4. Errors and blockers.
  blockers: z.array(blockerSchema),
  // 5. At most six bullets.
  bullets: z.array(z.string()).max(6),
  notify: z.boolean(),
  // The budget rules this run used. Missing on briefs saved before rules could be changed.
  rules: rulesSchema.optional(),
  // Lessons Maestro learned from feedback since the last brief. Missing on briefs saved before learning existed.
  learned: z.array(z.string()).optional(),
  // Feedback the fixed rules stop Maestro from following, for a person to decide on.
  ruleIdeas: z.array(z.string()).optional(),
});

export type Brief = z.infer<typeof briefSchema>;
export type Kpi = z.infer<typeof kpiSchema>;
export type Checks = z.infer<typeof checksSchema>;
export type CampaignRow = z.infer<typeof campaignRowSchema>;
export type AdSetRow = z.infer<typeof adSetRowSchema>;
export type CreativeRow = z.infer<typeof creativeRowSchema>;
export type Blocker = z.infer<typeof blockerSchema>;
export type Recommendation = z.infer<typeof recommendationSchema>;

// Hidden state. Overwritten every run, never rendered.
export const briefStateSchema = z.object({
  version: z.literal(1),
  asOf: z.string(),
  ranOn: z.string(),
  budgets: z.array(
    z.object({
      id: z.string(),
      level: z.enum(["campaign", "adset"]),
      name: z.string(),
      status: z.string(),
      dailyBudget: num,
      lifetimeBudget: num,
      lastChangedOn: z.string().nullable(),
    }),
  ),
  recommendations: z.array(
    z.object({
      targetId: z.string(),
      level: z.enum(["campaign", "adset"]),
      name: z.string(),
      action: z.enum(["raise", "trim", "kill"]),
      budgetFrom: num,
      budgetTo: num,
      firstAsOf: z.string().optional(),
    }),
  ),
  killConditions: z.array(
    z.object({ targetId: z.string(), name: z.string(), condition: z.string() }),
  ),
  openItems: z.array(z.string()),
});

export type BriefState = z.infer<typeof briefStateSchema>;
