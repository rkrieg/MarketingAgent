import { z } from "zod";

// The budget rules people can change on /app/rules. The next run reads the latest saved set.
// Defaults come from the summary of Renny's Claude chat. `source: "maestro"` marks the ones that summary leaves open.

const number = () => z.number({ error: "Enter a number." });
const whole = (min: number, max: number) => number().int("Use a whole number.").min(min, `Use ${min.toLocaleString("en-US")} or more.`).max(max, `Use ${max.toLocaleString("en-US")} or less.`);

export const rulesSchema = z
  .object({
    cooldownDays: whole(0, 30),
    topDayPct: whole(10, 100),
    raiseCapPct: whole(1, 100),
    raiseMinLeads: whole(0, 10_000),
    bbysRaises: z.boolean(),
    killNoLeadSpend: whole(10, 10_000),
    killHighCplSpend: whole(10, 10_000),
    killHighCplMultiple: number().min(1, "Use 1 or more.").max(10, "Use 10 or less.").multipleOf(0.01, "Use at most two decimals."),
    newAdSetDays: whole(1, 90),
    killNeverLead: z.boolean(),
  })
  .strict();

export type Rules = z.infer<typeof rulesSchema>;
export type RuleKey = keyof Rules;

export const defaultRules: Rules = {
  cooldownDays: 3,
  topDayPct: 50,
  raiseCapPct: 20,
  raiseMinLeads: 100,
  bbysRaises: false,
  killNoLeadSpend: 100,
  killHighCplSpend: 150,
  killHighCplMultiple: 1.75,
  newAdSetDays: 14,
  killNeverLead: true,
};

type RuleInfo = {
  // Short name for the change log.
  label: string;
  source: "renny" | "maestro";
  prefix?: string;
  suffix?: string;
};

export const ruleInfo: Record<RuleKey, RuleInfo> = {
  cooldownDays: { label: "Wait after a budget change", source: "renny", suffix: " days" },
  topDayPct: { label: "Most one day may count for", source: "renny", suffix: "%" },
  raiseCapPct: { label: "Biggest raise at once", source: "renny", suffix: "%" },
  raiseMinLeads: { label: "Leads needed before a raise", source: "renny" },
  bbysRaises: { label: "Raise Buy Before You Sell", source: "maestro" },
  killNoLeadSpend: { label: "Turn off with no leads after", source: "renny", prefix: "$" },
  killHighCplSpend: { label: "Turn off with costly leads after", source: "renny", prefix: "$" },
  killHighCplMultiple: { label: "Costly means above", source: "renny", suffix: "x average" },
  newAdSetDays: { label: "An ad set counts as new for", source: "maestro", suffix: " days" },
  killNeverLead: { label: "Turn off older ad sets that never got a lead", source: "maestro" },
};

export const ruleKeys = Object.keys(defaultRules) as RuleKey[];

export function showRule(key: RuleKey, value: Rules[RuleKey]) {
  if (typeof value === "boolean") return value ? "On" : "Off";
  const { prefix = "", suffix = "" } = ruleInfo[key];
  return `${prefix}${value.toLocaleString("en-US")}${value === 1 && suffix === " days" ? " day" : suffix}`;
}

export const changedRules = (before: Rules, after: Rules) => ruleKeys.filter((key) => before[key] !== after[key]);
