# Maestro

The brain that runs the work. `PLAN.md` says what it does. `CLAUDE.md` is for the next build session.

## Run

1. Fill `.env`. The same keys are in `.env.example`.
2. `npm run dev`
3. Open http://localhost:3000. Every row should say Set.

`GET /api/cron/brief` with `Authorization: Bearer <CRON_SECRET>` is the morning job. It is not wired yet.

After `DATABASE_URL` is set, create the tables with `npm run db:push`.
