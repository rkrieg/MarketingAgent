# Maestro

The brain that runs the work. `PLAN.md` says what it does. `CLAUDE.md` is for the next build session.

## Run

1. Fill `.env`. The same keys are in `.env.example`.
2. `npm run dev`
3. Open http://localhost:3000. Every row should say Set.

`GET /api/cron/brief` with `Authorization: Bearer <CRON_SECRET>` is the morning job. It reads the sheet and Meta, asks Claude for the calls, saves the brief, overwrites `brief_state`, and posts to Slack only when someone should act or the run failed. A run takes about a minute. The latest brief shows on `/app`.

After `DATABASE_URL` is set, create the tables with `npm run db:push`.
