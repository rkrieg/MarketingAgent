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
- A brief lists what was learned since the last brief, on Today and in Slack: from feedback, from Meta changes, and from what people told it.

## Learning from changes in Meta

- Renny's own budget changes are the best teacher, and his team's are not. Meta's change history (`/activities`, read-only) says who changed what and when.
- Each morning, after the sheet and Meta are read, the run saves new budget raises and trims, and ad sets or campaigns turned on or off, in `meta_changes`. The first read covers 90 days. Each change carries what the sheet showed that morning, worked out in code: 7 and 14 days for that ad set and the account, cost per lead and ROAS against the account, lifetime leads, days since the last budget change, and step size.
- Admins tick on the Lessons page whose changes count, by the name Meta shows. Everyone else's changes are read but never learned from. Changes through Power Editor and through the person's own Claude ("ads MCP server") both count.
- The learning run sends the ticked people's last 90 days of changes, with the advisor's own call that day where it had one. Claude writes a lesson only for a habit seen in at least 3 changes on more than one day, and code drops any lesson without 3 real changes behind it. Up to 8 lessons on the first read or after a new person is ticked, 2 a day after that. Habits the rules block become rule ideas, as with feedback.
- A call nobody made is not a signal: on accounts the team runs, a skip would teach the team's habits.

## Telling Maestro in your own words

- On the Lessons page, admins type, paste, or say (browser speech-to-text) how they want budgets handled. The words are saved as they are in `guidance`.
- Claude reads them with the saved lessons, removed lessons, and the last 40 things people told it. It adds lessons, updates a lesson the words clearly change on purpose, and holds back anything that clashes with a saved lesson or earlier words. A clash shows what was said before and when; the person picks the new one or keeps the old one. Anything a budget rule blocks becomes a rule idea.
- What was learned this way shows in the next brief with everything else learned since the last one.

## Maestro in Claude

- A remote MCP connector at `/api/mcp` (stateless, official MCP SDK). People add it in their own Claude as a custom connector.
- Each person makes a personal key on `/app/claude`. Claude sends it as `Authorization: Bearer`. Only its hash is stored. Feedback is saved under that person.
- Tools: `get_brief` (latest or by date), `get_lessons` (lessons, rule ideas, budget rules, recent feedback), `give_feedback` (on one call, or a general note), `teach_maestro` (the person's own words, read like the Tell Maestro box: lessons, ratings on calls they mention, clashes; saved word for word with source `claude`), `settle_clash` (admins pick the new or the old lesson). It reads Maestro's data only. No Meta writes.

## Maestro in Ads Manager (Chrome extension)

- Agreed with Renny on Dec 31 as the step after the Advisor and learning. It lives in `extension/`, plain JavaScript (Manifest V3), no build step and no store of its own.
- In Meta Ads Manager, only the campaigns and ad sets with a call in today's brief get a small tag ("Trim to $120"). Everything else looks the same. Hovering shows why, what should happen, and 👍 / 👎 with a note. Ads have no budget, so they get no tag.
- Rows are matched by Meta ID. Ads Manager puts each row's ID in its own attributes (`table_row:<id>`; inside the page Meta calls campaigns `CAMPAIGN_GROUP` and ad sets `CAMPAIGN`). The table only draws rows on screen, so the page is checked again as it changes.
- A side panel lists today's calls with 👍 / 👎 and has a box to tell Maestro things in the person's own words, read like the box on the brief (ratings on calls they mention, lessons from admins, clashes). Saved with source `extension`.
- It talks only to Maestro: `GET /api/ext/today`, `POST /api/ext/rate`, `POST /api/ext/tell`, with the same personal key as the Claude connector (`Authorization: Bearer`). Calls go through the extension's background worker, so the page never sees the key.
- Read-only. It reads the page and draws on top of it. It never clicks, types into, or changes anything in Meta. Filling in a change for Renny to publish is the Assistant step, later, and needs its own plan first.

## Activity log

- Added Jan 2 at Hunbal's request, so there's a record to look back on. Everything people do is saved in `activity`: sign-ins (including failed ones), sign-outs, invites, removals, password resets, personal keys, pages opened, 👍 / 👎, Tell Maestro, lessons, rules, and each Maestro tool used in Claude, the extension and Slack.
- Each entry keeps who, when, where it came from (app, Claude, extension, Slack), the IP address as Railway's edge saw it, browser, system and device, the raw User-Agent and a few headers. It never keeps cookies, keys or passwords. Page views also keep what the browser says: time zone, languages and screen size. Railway sends no country or city.
- Saving happens after the response and a failure is only logged, so it never slows or breaks what the person did. Long text is cut short; the full words stay in `feedback` and `guidance`.
- Only super admins see it, on `/app/activity`. Entries older than a year are deleted by the morning job.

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
| Maestro in Ads Manager | Chrome extension in `extension/` (Manifest V3, plain JS), `/api/ext/*` with the same personal keys |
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
