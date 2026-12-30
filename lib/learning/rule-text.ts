import type { Rules } from "@/lib/brief/rules";

// Code applies these whatever a lesson says. Feedback or habits against them are shown to people, not saved as a lesson.
export const fixedRules = (rules: Rules) => `Rules that code always applies, whatever a lesson says:
- Turn off: an ad set in its first ${rules.newAdSetDays} days${rules.killNeverLead ? ", or one that never had a lead," : ""} is always turned off once it spends $${rules.killNoLeadSpend} with zero leads, or $${rules.killHighCplSpend} with cost per lead above ${rules.killHighCplMultiple}x the account. Nothing else is turned off.
- Raise: only after ${rules.raiseMinLeads} lifetime leads, ${rules.cooldownDays} days after the last budget change, by at most ${rules.raiseCapPct}%, and when no single day makes up more than ${rules.topDayPct}% of the result.${rules.bbysRaises ? "" : " Buy Before You Sell is never raised."}
- Trim: only when cost per lead is above the account over both 7 and 14 days, and ${rules.cooldownDays} days after the last budget change.
- No raise or trim on an ad set whose ads are all rejected.
A lesson can make the advisor more careful inside these rules: hold back a raise or trim it was allowed to make, pick a smaller change, or word a call differently. A lesson cannot stop a turn-off the rules require, and cannot make a raise or trim happen that the rules block.`;
