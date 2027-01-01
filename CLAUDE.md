# Maestro

Read `PLAN.md` before changing scope. Hunbal owns the repo. Later feature work happens in Claude Code.

The morning job replaces Renny's Claude chat. It is read-only. It never writes to Meta, never asks a question, and never waits for approval.

## Stack

- Next.js (App Router) + TypeScript
- Tailwind
- Postgres on Railway + Drizzle (`lib/db`)
- Claude API (`lib/claude.ts`)
- Google Sheets API for the Periscope tab (`lib/periscope`)
- Meta Marketing API, read-only (`lib/meta`)
- Slack incoming webhook (`lib/slack`), plus Interactivity for the 👍 / 👎 buttons (`POST /api/slack/interact`, signing secret checked)
- Maestro connector for Claude: remote MCP at `/api/mcp` (`lib/connector`, `@modelcontextprotocol/server`), personal keys from `/app/claude`
- Chrome extension for Meta Ads Manager in `extension/` (see `PLAN.md`), talking to `/api/ext/*` with the same keys. It never clicks or changes anything in Meta
- Railway app + Postgres. Cron calls `GET /api/cron/brief` with `Authorization: Bearer $CRON_SECRET`

Do not add Python, LangChain, a second frontend, or a queue unless `PLAN.md` is updated first. Parse the sheet through the Sheets API.

## Sources

Periscope owns spend, leads, revenue, CPL, RPL, ROAS, and funnel rates.

Meta owns live budgets, statuses, learning stage, disapprovals, hook rate, and hold rate.

Never blend those into one number. If a sheet day is short of Meta, say so in blockers.

## Brief rules

Follow the rules in `PLAN.md`. Output shape is `lib/brief/schema.ts`.

- Windows end yesterday. ROAS and RPL are cut two extra days.
- At most six bullets. Tables hold the detail.
- `notify` is true only when a person should act, or the run failed. Otherwise do not call Slack.
- Save the brief in `briefs`. Overwrite `brief_state` with budgets, kill conditions, and open items. Do not render `brief_state`.
- If a number is missing, leave it null. Do not invent spend, CPL, or ROAS.

## Layout

```
app/page.tsx                 public landing
app/login/page.tsx           email and password
app/auth-shell.tsx           the glass card around sign in, forgot, reset and invite
app/globals.css              color tokens, glass and ambient light, the four font sizes and the 8px spacing
app/app/page.tsx             signed-in home
app/api/cron/brief/route.ts  morning job
lib/auth.ts                  session cookie
lib/activity.ts              the activity log: what people do in the app, Claude, the extension and Slack, with IP and device. Saved after the response, kept a year
app/app/activity             the activity log with filters, super admins only
lib/app-url.ts               the address put in links (APP_URL in Railway: https://agent.infinitymediala.com)
lib/periscope                sheet rows
lib/meta                     read-only Graph calls, including the change history (changes.ts)
lib/brief                    facts (all numbers, in code), judge (Claude), run, store, schema
app/app/brief-view.tsx       one brief on /app, the latest or ?date=
app/app/history              every recommendation, with filters
lib/brief/history.ts         one brief per day, and what was done after
app/app/rules                budget rules, editable by admins
lib/brief/rules.ts           rule limits and defaults
lib/brief/rule-store.ts      saved rules and their change log
lib/brief/outcomes.ts        was a call made? shared by the run and History
app/app/brief-tabs.tsx       brief tabs, kept in the URL as ?tab=
app/app/widget.tsx           collapsible card
app/app/call-feedback.tsx    👍 / 👎 and the note under each call
app/app/lessons              lessons and recent ratings, editable by admins
app/api/slack/interact       Slack button clicks and the "What's wrong?" box
lib/learning                 feedback store, lessons store, learn step (Claude, a minute after feedback and before the brief)
lib/learning/changes.ts      Meta changes with that morning's numbers; habits of the people ticked on Lessons become lessons
lib/learning/guidance.ts     guidelines told in a person's own words: saved word for word, turned into lessons, clashes flagged; on the brief, reactions to its calls become 👍 / 👎
app/api/mcp                  Maestro connector for Claude (key checked here)
lib/connector                connector tools (get_brief, get_lessons, give_feedback, teach_maestro, settle_clash) and personal keys
app/app/claude               setup steps and personal keys for the connector (the Chrome extension uses the same keys)
app/api/ext                  the Chrome extension's API: today's calls by Meta ID, 👍 / 👎, and the person's own words (key checked in lib/extension)
lib/extension                what those routes do, reusing the feedback and Tell Maestro code
extension/                   the Chrome extension (Manifest V3, plain JS): tags on the matching rows in Meta Ads Manager, a card on hover, a side panel. Read-only on Meta
drizzle/                     migrations, applied in order by scripts/migrate.mjs
scripts/seeds/               setup data, run by scripts/seed.mjs
lib/db                       users, invites, password_resets, clients, briefs, brief_state, rule_changes, feedback, lessons, api_keys, learn_runs, meta_changes, guidance, activity
```

`/`, `/login`, `/forgot` and `/reset/[token]` are public. A reset link works once, for an hour; only its hash is stored (`password_resets`). `/app` requires a user in the database. `/app/setup` is for super admins only. Super admins invite any role (including super admin). Admins invite members. Admins and super admins change the budget rules; members only read them. You can only remove people below your role; same or higher stays. An invite link is `/invite/[token]`. Cron stays behind `CRON_SECRET`. People are not stored in env vars.

Secrets stay in `.env` locally and in Railway env in production. Do not commit `.env`.

## Database changes

Change `lib/db/schema.ts`, then `npm run db:generate -- --name what_changed` and read the SQL in `drizzle/` before committing it. Never edit a migration that has run; add a new one. Railway runs `npm run db:migrate` each time the app starts, so a migration goes out with the code that needs it. Do not run `drizzle-kit push` against production. Seeds live in `scripts/seeds/` and must be safe to run twice.

## Phases

1. One account. Sheet + Meta in, brief out, dashboard. Then learning from 👍 / 👎 feedback, also given by talking in Claude, from the budget changes of the people ticked on Lessons, and from guidelines told in their own words (see `PLAN.md`).
2. More clients. Google Ads.
3. Marketing Hub docs, Trello, and the existing creative tools.

Stay in the current phase unless asked. Do not add Meta write calls.
