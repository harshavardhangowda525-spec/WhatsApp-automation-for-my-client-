# Deployment

Nothing here has been deployed yet. Start with the demo clinic; connect a real clinic only after the checklist at the end.

## 1. Supabase

Create a project in **Mumbai (ap-south-1)** to keep patient data in India, then apply the schema and demo data:

```bash
npx supabase link --project-ref YOUR_PROJECT_REF
```

```bash
npx supabase db push --include-seed
```

Leave out `--include-seed` for a production clinic. In Authentication settings, turn off new user sign-ups: staff accounts are made with `create-admin`. Then point `.env.local` at the hosted project and run:

```bash
npm run create-admin -- you@example.com owner
```

## 2. Environment variables

Set everything in the *Required* block of `.env.example` in your host's settings, plus an AI key. The two `NEXT_PUBLIC_` values are built into the page, so redeploy after changing them. Set `APP_BASE_URL` to the final address.

## 3. The app

**Vercel.** Import the repository. `vercel.json` runs the functions in Mumbai. No build settings are needed.

**Render.** Create a Blueprint from `render.yaml`. It makes the web app and the worker; add the secrets it lists to the environment group. The worker replaces step 4.

## 4. Scheduled jobs (Vercel)

Replies are sent straight after each message. Reminders, retries and clean-up need `/api/cron/tick` called every minute. Vercel's free plan runs cron only once a day, so let Supabase call it. In the SQL editor:

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;
select vault.create_secret('YOUR_CRON_SECRET', 'cron_secret');
select cron.schedule('receptionist-tick', '* * * * *', $$
  select net.http_post(
    url := 'https://YOUR_APP/api/cron/tick',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    timeout_milliseconds := 55000)
$$);
```

Check that it works:

```sql
select status_code, created from net._http_response order by created desc limit 5;
```

On Vercel Pro you may use its own cron instead; Vercel sends `CRON_SECRET` as the bearer token automatically.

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
- [ ] Supabase on a plan with backups, and a restore tried once
- [ ] Someone watches the Inbox during opening hours, because urgent chats pause the assistant
- [ ] Allowlist turned off last
