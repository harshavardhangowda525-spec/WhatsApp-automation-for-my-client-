# Deployment

The demo clinic is live at https://whatsapp-clinic-receptionist.vercel.app, on Vercel (free Hobby plan, which is for non-commercial use) and Neon, with Meta's test number connected. The Neon schedule runs every 15 minutes. Vercel deploys production from `main`. Start with the demo clinic; connect a real clinic only after the checklist at the end.

## 1. Neon

The project is `whatsapp-clinic-receptionist`, Postgres 17, in **Singapore**, the Neon region closest to India. Patient data is therefore stored outside India; tell the clinic.

To apply later migrations, put the project's connection string in `DATABASE_URL` and run:

```bash
npm run db:migrate
```

Add `-- --seed` only when you want the demo clinic. Then create your sign-in:

```bash
npm run create-admin -- you@example.com owner
```

**Free plan limit.** Neon's free plan includes 100 compute hours (CU-hours) a month per project. At the smallest size that is about 400 hours awake, and a month has about 730. The database sleeps after 5 idle minutes, so how often it is woken matters:

- Calling the scheduler every minute, running the worker, or leaving a dashboard open all day keeps it awake, and the allowance would run out before the month ends. **Neon then stops the database, and the assistant with it, until the next month.**
- Every 15 minutes fits the free plan for a demonstration. Reminders may then be up to 15 minutes late.
- For a real clinic, use a paid plan.

## 2. Environment variables

Set everything in the *Required* block of `.env.example` in your host's settings, plus an AI key. Set `APP_BASE_URL` to the final address.

## 3. The app

**Vercel.** Import the repository. `vercel.json` runs the functions in Singapore, next to the database. No build settings are needed.

**Render.** Create a Blueprint from `render.yaml`. It makes the web app and the worker; add the secrets it lists to the environment group. The worker replaces step 4. It runs every 5 seconds, which needs a paid Neon plan; `WORKER_INTERVAL_SECONDS` changes that.

## 4. Scheduled jobs (Vercel)

Replies are sent straight after each message. Reminders, retries and clean-up need `/api/cron/tick` to be called regularly. Neon can do this itself, even while the database sleeps: `neon/tick.mjs` is a Neon Function for a schedule trigger. With the Neon CLI, linked to the project:

```bash
neon functions deploy tick --src neon/tick.mjs --env APP_BASE_URL=https://YOUR_APP --env CRON_SECRET=YOUR_CRON_SECRET
```

```bash
neon triggers create --function-slug tick --name receptionist-tick --cron '*/15 * * * *'
```

Use `* * * * *` on a paid plan. The function's log in the Neon console shows `tick: 200` after each run. On Vercel Pro you may use its own cron instead; Vercel sends `CRON_SECRET` as the bearer token automatically.

## 5. WhatsApp

Follow [meta-setup.md](meta-setup.md).

## 6. Google Calendar (optional)

Create a Google Cloud service account, enable the Calendar API, share the calendar with the service account's address ("Make changes to events") and set the three `GOOGLE_` variables. Copying is one way: changes made in Google Calendar do not come back.

## Before a real clinic goes live

- [ ] The clinic has agreed in writing, and owns the Meta business account and phone number
- [ ] Meta business verification done, display name approved, templates approved in every language used
- [ ] Demo clinic replaced: details, doctors, fees, hours and policies entered and checked by the clinic; `is_demo` off
- [ ] Kannada and Hindi wording reviewed by native speakers, templates included
- [ ] AI provider account on paid terms that do not train on submitted data
- [ ] Privacy notice, retention period and a contact for data requests agreed with the clinic, with legal advice on the Digital Personal Data Protection Act
- [ ] Permanent system user token; unique `CRON_SECRET` and `CREDENTIALS_ENCRYPTION_KEY`; keys backed up somewhere safe
- [ ] Neon on a paid plan, with a restore window that suits the clinic and a restore tried once
- [ ] Someone watches the Inbox during opening hours, because urgent chats pause the assistant
- [ ] Allowlist turned off last
