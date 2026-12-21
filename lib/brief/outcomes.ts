import type { Recommendation } from "./schema";

// Was a budget call made? Worked out in code from the budgets Meta reported afterwards.
// Used by the next run's follow-up and by the dashboard history, so both always agree.

export type CallAction = Recommendation["action"];

export type OutcomeState =
  | "waiting" // no later brief with Meta data yet
  | "done"
  | "not_done"
  | "changed" // moved, but not to the recommended budget
  | "off"; // switched off, so the budget call no longer applies

export type Outcome = { state: OutcomeState; budget: number | null; checkedOn: string | null };

export const isOn = (status: string | null | undefined) => status === "ACTIVE" || status === "WITH_ISSUES" || status === "IN_PROCESS";

export function outcomeState(
  call: { action: CallAction; budgetFrom: number | null; budgetTo: number | null },
  now: { on: boolean; dailyBudget: number | null },
): Exclude<OutcomeState, "waiting"> {
  if (call.action === "kill") return now.on ? "not_done" : "done";
  if (!now.on) return "off";
  // Unchanged comes first: on a $10 budget the rounding allowance below would hide a $1 trim that was never made.
  if (now.dailyBudget === call.budgetFrom) return "not_done";
  const to = call.budgetTo ?? 0;
  if (now.dailyBudget !== null && Math.abs(now.dailyBudget - to) <= Math.max(1, to * 0.05)) return "done";
  return "changed";
}

export type Unit = {
  id: string;
  name: string;
  level: "campaign" | "adset";
  status: string | null;
  dailyBudget: number | null;
  recommendation: Recommendation | null;
};

// Without Meta every status is null, so that brief cannot say what was done.
export const hasMeta = (units: Unit[]) => units.some((unit) => unit.status !== null);

/** `later` is every brief after the call, oldest first. The first one with Meta data decides. */
export function callOutcome(unit: Unit, later: { day: string; units: Unit[] }[]): Outcome {
  const next = later.find((brief) => hasMeta(brief.units));
  if (!next || !unit.recommendation) return { state: "waiting", budget: null, checkedOn: null };
  const now = next.units.find((other) => other.id === unit.id);
  return {
    state: outcomeState(unit.recommendation, { on: isOn(now?.status), dailyBudget: now?.dailyBudget ?? null }),
    budget: now?.dailyBudget ?? null,
    checkedOn: next.day,
  };
}
