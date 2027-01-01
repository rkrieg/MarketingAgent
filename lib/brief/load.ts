import { listBriefDays, loadDayCalls } from "./history";
import { briefById } from "./store";

/** One day's brief with its calls: the latest, or the day asked for. Shared by the Claude connector and the Chrome extension. */
export async function loadBrief(date: string | undefined) {
  const days = await listBriefDays();
  if (days.length === 0) return { error: "There is no brief yet. Maestro saves one every morning." } as const;
  const chosen = date ? days.find((d) => d.day === date) : days[0];
  if (!chosen) {
    const recent = days.slice(0, 10).map((d) => d.day).join(", ");
    return { error: `There is no brief for ${date}. Recent briefs: ${recent}.` } as const;
  }
  const [row, dayCalls] = await Promise.all([briefById(chosen.id), loadDayCalls(chosen.day)]);
  if (!row?.brief) return { error: `The brief for ${chosen.day} was saved in an older format and can't be read.` } as const;
  return { id: chosen.id, day: chosen.day, clientId: row.clientId, brief: row.brief, calls: dayCalls.calls } as const;
}
