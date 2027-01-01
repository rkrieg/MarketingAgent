"use server";

import { refresh } from "next/cache";
import { currentUser } from "@/app/app/current-user";
import { listRuleChanges, ruleClientId, saveRules } from "@/lib/brief/rule-store";
import { changedRules, defaultRules, rulesSchema, type RuleKey } from "@/lib/brief/rules";
import { canEditRules } from "@/lib/users";
import { logWeb } from "@/lib/activity";

export type SaveRulesResult =
  | { ok: true }
  | { ok: false; message: string; fields?: Partial<Record<RuleKey, string>> };

// `basedOn` is the change the form was opened on, so two people can't silently undo each other.
export async function updateRules(input: unknown, basedOn: string | null): Promise<SaveRulesResult> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "You're signed out. Sign in and try again." };
  if (!canEditRules(user.role)) return { ok: false, message: "Only admins can change the rules." };

  const parsed = rulesSchema.safeParse(input);
  if (!parsed.success) {
    const fields: Partial<Record<RuleKey, string>> = {};
    for (const issue of parsed.error.issues) fields[issue.path[0] as RuleKey] ??= issue.message;
    return { ok: false, message: "Some values need fixing.", fields };
  }

  const clientId = await ruleClientId();
  if (!clientId) return { ok: false, message: "Rules can be changed after the first daily brief." };

  const [latest] = await listRuleChanges(clientId, 1);
  if ((latest?.id ?? null) !== basedOn) {
    refresh();
    return { ok: false, message: `${latest?.changedBy ?? "Someone"} just changed the rules, so yours weren't saved. Check the new values and try again.` };
  }
  const before = latest?.rules ?? defaultRules;
  const changed = changedRules(before, parsed.data);
  if (changed.length > 0) {
    await saveRules(clientId, parsed.data, user.email);
    const values = Object.fromEntries(changed.map((key) => [key, { from: before[key], to: parsed.data[key] }]));
    await logWeb({ action: "rules_changed", user, detail: values });
  }
  refresh();
  return { ok: true };
}
