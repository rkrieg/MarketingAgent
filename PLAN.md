# Maestro

The brain that runs the work. First account is the one in Renny's advisor summary.

Read-only. Recommendations stay in the brief. This job does not edit Meta.

## Two sources, never mixed

- **Periscope sheet** (tab `Periscope Data`): spend, leads, revenue, CPL, RPL, ROAS, funnel rates.
- **Meta** account `1386984934735075`: live budgets, statuses, learning stage, disapprovals, hook rate, hold rate.

## Brief rules

- 7-day and 14-day, both ending yesterday.
- Spend, leads, and CPL use the full window. ROAS and RPL stop 2 days earlier. Revenue under 3 days old is immature.
- 8-week baselines are recalculated every run.
- Buy Before You Sell is split out of every KPI, with an all-in column beside it.
- Compare ROAS to this account's own ROAS over the same window.
- Trim on CPL. Raise on ROAS. 3-day cooldown, 20% cap on a raise, 100 lifetime leads before a raise, and a 50% defensibility check so one day cannot carry the call.
- New ad sets use a kill ladder until they mature. Gate 1: $100 and zero leads. Gate 2: $150 and CPL above 1.75x the account. No ROAS gate. New means under 14 days (our number, not Renny's). An ad set that never had a lead has not matured, so it stays on the ladder at any age.
- Never raise or trim an ad set where every ad is rejected. Nothing delivers, so the fix is the ads. Raises on Buy Before You Sell are off until Renny says he wants them.
- The numbers above are starting values. Admins change them on the Rules page, and the next run uses the saved set. Defaults are in `lib/brief/rules.ts`. The rest of these rules stay in code.
- Five sections, this order: account KPIs, campaigns, ad sets plus new creatives, errors and blockers, then at most six bullets. On the dashboard each section is a tab, and the budget calls and bullets come first as Today. Any past day can be opened. History lists every recommendation by date and whether it was made, worked out from the budgets in the next brief.
- Every call shows why, and what should happen once it is made. The dashboard and Slack both show them as a table.
- Slack only when someone should act, or the run failed. A quiet morning sends nothing.
- Every call has 👍 / 👎, in the app and in Slack. 👎 asks what's wrong.
- Hidden state carries budgets, kill conditions, and open items into the next run. The UI does not show it.
- Each run also checks that the sheet refreshed, that yesterday's recommendations were actually made, and that nothing else changed on its own.

## Learning from feedback

- People rate each call 👍 or 👎, with an optional note on 👎, in the app, in Slack, or by talking to their own Claude. One vote per person per call per day; a new vote replaces the old one.
- In Claude, people can also leave a general note that isn't about one call ("don't change budgets on weekends").
- About a minute after feedback comes in (quiet for a minute, so a burst is learned together), Maestro reads the last 30 days of feedback. Claude turns a clearly general note, or the same 👎 twice, into a lesson. At most 3 per run, 30 in use. One run per account at a time. The morning run learns anything left before the brief.
- The brief follows the lessons and sees the last 14 days of ratings. Lessons never get around the budget rules: code still checks every call.
- Lessons that change a number rule are not written. Those show as "can't follow under the current rules" for an admin to decide on the Rules page.
- The Lessons page lists lessons and recent ratings. Admins add, edit, and remove lessons; members read. A removed lesson is kept so Maestro does not learn it again.
- A brief lists what was learned since the last brief, on Today and in Slack.

## Maestro in Claude

- A remote MCP connector at `/api/mcp` (stateless, official MCP SDK). People add it in their own Claude as a custom connector.
- Each person makes a personal key on `/app/claude`. Claude sends it as `Authorization: Bearer`. Only its hash is stored. Feedback is saved under that person.
- Tools: `get_brief` (latest or by date), `get_lessons` (lessons, rule ideas, budget rules, recent feedback), `give_feedback` (on one call, or a general note). It reads Maestro's data only. No Meta writes.

## Stack

| Piece | Choice |
| --- | --- |
| App | Next.js + TypeScript |
| UI | Tailwind |
| Data | Postgres on Railway, Drizzle |
| Brain | Claude API |
| Money numbers | Google Sheets, Periscope tab |
| Account state | Meta Marketing API, read-only |
| Schedule | Railway cron hits `GET /api/cron/brief` |
| Alerts | Slack incoming webhook |
| Feedback in Slack | Slack app Interactivity posts clicks to `POST /api/slack/interact`, checked with the signing secret. The bot token opens the note box. |
| Maestro in Claude | Remote MCP server at `/api/mcp` with `@modelcontextprotocol/server`, personal keys from `/app/claude` |
| Deploy | Railway |

## Build order

1. Paste `.env`. Confirm the sheet and Meta both answer.
2. Morning job writes the brief for this one account and saves it.
3. Dashboard for that brief.
4. More clients, Google Ads, and the existing creative tools, after this brief is right.

## Still out

- Writing to Meta
- Google Ads
- Trello and the ad creative tools
- The Marketing Hub onboarding folder
