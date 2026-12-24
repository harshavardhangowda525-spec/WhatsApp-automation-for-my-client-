# Autonomous WhatsApp AI clinic receptionist

By Infinity Web & Apps. Answers patients on WhatsApp in English, Kannada and Hindi, books, moves and cancels appointments in a real database, sends reminders, and hands over to staff when a person is needed. Includes the staff dashboard and a simulator that runs the same engine without WhatsApp.

It ships with **Infinity Demo Clinic**, a fictional clinic with synthetic patients.

| Guide | For |
|---|---|
| [docs/meta-setup.md](docs/meta-setup.md) | Connecting Meta's test number and running the live demonstration |
| [docs/get-whatsapp-key-prompt.md](docs/get-whatsapp-key-prompt.md) | A prompt that has an AI assistant walk you to the WhatsApp keys |
| [docs/deployment.md](docs/deployment.md) | Neon, Vercel or Render, scheduled jobs, going live |
| [docs/architecture.md](docs/architecture.md) | How it works, data model, security and privacy |
| [docs/testing.md](docs/testing.md) | Test commands, results and the 17 acceptance scenarios |

## Run it locally

You need Node 20.9 or newer and Docker.

```bash
npm install
```

Copy `.env.example` to `.env.local`, use the local `DATABASE_URL` shown there and fill in the rest of the required block. Then start Postgres and create the tables and the demo clinic:

```bash
npm run db:start
```

```bash
npm run db:migrate -- --seed
```

Create your sign-in. The password is printed once.

```bash
npm run create-admin -- you@example.com owner
```

```bash
npm run dev
```

Open http://localhost:3000, sign in and choose **Simulator**. In a second terminal, run the worker so reminders and retries go out:

```bash
npm run worker
```

No AI key is needed to try it: the built-in engine handles bookings and common questions. Add `GEMINI_API_KEY` for natural conversation.

## Commands

| Command | Does |
|---|---|
| `npm run dev`, `npm run build`, `npm start` | Develop, build, serve |
| `npm run worker` | Process queues every 5 seconds |
| `npm test` | All tests (integration tests need the local database running) |
| `npm run typecheck` | TypeScript check |
| `npm run db:start` | Start the local database in Docker |
| `npm run db:migrate` | Apply new database migrations; add `-- --seed` for the demo clinic |
| `npm run create-admin -- email role [clinic-slug]` | Add a staff member: `owner`, `admin` or `receptionist` |
