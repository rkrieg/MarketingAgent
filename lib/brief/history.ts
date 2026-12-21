import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { addDays } from "./dates";
import { callOutcome, hasMeta, type Outcome, type Unit } from "./outcomes";
import { recommendationSchema, type Brief, type Recommendation } from "./schema";

// Past briefs, one per day. A day is the day the brief ran, in the ad account's timezone:
// data ends the day before. When a day ran more than once, a complete run beats a partial one, then the latest wins.

export type BriefDay = {
  id: string;
  day: string;
  ranAt: Date;
  status: Brief["status"];
  timezone: string;
  critical: number;
};

export type HistoryCall = {
  key: string;
  targetId: string;
  name: string;
  rec: Recommendation;
  outcome: Outcome;
  // Day the same call was first made, when it is a repeat.
  firstDay: string | null;
};

export type HistoryDay = Omit<BriefDay, "ranAt"> & { calls: HistoryCall[] };

export const dayOf = (asOf: string) => addDays(asOf, 1);
const asOfDay = (day: string) => addDays(day, -1);

const onePerDay = sql`
  select distinct on (payload->>'asOf') id, ran_at, payload
  from briefs
  where client_id = (select client_id from briefs order by ran_at desc limit 1)
    and payload->>'version' = '1'
  order by payload->>'asOf' desc,
    case payload->>'status' when 'ok' then 0 when 'partial' then 1 else 2 end,
    ran_at desc`;

const dayRow = z.object({
  id: z.string(),
  ran_at: z.coerce.date(),
  as_of: z.string(),
  status: z.enum(["ok", "partial", "failed"]),
  timezone: z.string(),
  critical: z.coerce.number(),
});

const toDay = (row: z.infer<typeof dayRow>): BriefDay => ({
  id: row.id,
  day: dayOf(row.as_of),
  ranAt: row.ran_at,
  status: row.status,
  timezone: row.timezone,
  critical: row.critical,
});

const dayColumns = sql`
  b.id, b.ran_at, b.payload->>'asOf' as as_of, b.payload->>'status' as status,
  b.payload->'account'->>'timezone' as timezone,
  (select count(*) from jsonb_array_elements(b.payload->'blockers') x where x->>'severity' = 'critical') as critical`;

/** Every day that has a brief, newest first. */
export async function listBriefDays(): Promise<BriefDay[]> {
  const rows = await getDb().execute(sql`select ${dayColumns} from (${onePerDay}) b order by as_of desc`);
  return [...rows].map((row) => toDay(dayRow.parse(row)));
}

const unitRow = z.object({
  id: z.string(),
  name: z.string(),
  level: z.enum(["campaign", "adset"]),
  status: z.string().nullable(),
  dailyBudget: z.number().nullable(),
  recommendation: recommendationSchema.nullable(),
});

type LoadedDay = BriefDay & { units: Unit[] };

// Reads only the few fields a call needs. A full brief is around 45 KB.
async function loadDays(from: string | null, to: string | null): Promise<LoadedDay[]> {
  const unit = (level: "campaign" | "adset") => sql`jsonb_build_object(
    'id', u->'id', 'name', u->'name', 'level', ${level}::text, 'status', u->'status',
    'dailyBudget', u->'dailyBudget', 'recommendation', u->'recommendation')`;
  const rows = await getDb().execute(sql`
    select ${dayColumns},
      (select coalesce(jsonb_agg(${unit("campaign")}), '[]') from jsonb_array_elements(b.payload->'campaigns') u)
      || (select coalesce(jsonb_agg(${unit("adset")}), '[]')
          from jsonb_array_elements(b.payload->'adSetsAndCreatives'->'groups') g, jsonb_array_elements(g->'adSets') u) as units
    from (${onePerDay}) b
    where (${from}::text is null or b.payload->>'asOf' >= ${from})
      and (${to}::text is null or b.payload->>'asOf' <= ${to})
    order by as_of asc`);
  return [...rows].map((row) => ({ ...toDay(dayRow.parse(row)), units: z.array(unitRow).parse(row.units) }));
}

const actionOrder = { kill: 0, raise: 1, trim: 2 };

/** Pure. `days` run oldest first. */
export function withOutcomes(days: LoadedDay[]): HistoryDay[] {
  return days.map(({ units, ranAt: _ranAt, ...day }, index) => {
    void _ranAt;
    const later = days.slice(index + 1);
    const calls = units
      .filter((unit) => unit.recommendation)
      .map((unit) => {
        const rec = unit.recommendation!;
        // Look back through unbroken identical calls. firstAsOf covers what is older than the days loaded.
        let firstDay = rec.firstAsOf ? dayOf(rec.firstAsOf) : day.day;
        for (let i = index - 1; i >= 0; i -= 1) {
          if (!hasMeta(days[i].units)) continue;
          const before = days[i].units.find((other) => other.id === unit.id)?.recommendation;
          if (!before || before.action !== rec.action || before.budgetFrom !== rec.budgetFrom) break;
          if (days[i].day < firstDay) firstDay = days[i].day;
        }
        return {
          key: `${day.day}-${unit.id}`,
          targetId: unit.id,
          name: unit.name,
          rec,
          outcome: callOutcome(unit, later),
          firstDay: firstDay < day.day ? firstDay : null,
        };
      })
      .sort((a, b) => actionOrder[a.rec.action] - actionOrder[b.rec.action]);
    return { ...day, calls };
  });
}

/** Days from `from` to `to`, newest first. Reads wider so repeats keep their first day and the last days keep their outcome. */
export async function loadHistory(from: string | null, to: string | null = null): Promise<HistoryDay[]> {
  const days = withOutcomes(
    await loadDays(from ? asOfDay(addDays(from, -14)) : null, to ? asOfDay(addDays(to, 14)) : null),
  );
  return days.filter((day) => (!from || day.day >= from) && (!to || day.day <= to)).reverse();
}

/** One day's calls with outcomes, plus the last brief that made calls before it. */
export async function loadDayCalls(day: string) {
  const days = withOutcomes(await loadDays(asOfDay(addDays(day, -30)), asOfDay(addDays(day, 14))));
  const index = days.findIndex((d) => d.day === day);
  const before = days.slice(0, Math.max(index, 0)).findLast((d) => d.calls.length > 0) ?? null;
  // "Since the last brief" only holds when this very brief is the one that checked it.
  const previous = before?.calls.some((call) => call.outcome.checkedOn === day) ? before : null;
  return { calls: index >= 0 ? days[index].calls : [], previous };
}
