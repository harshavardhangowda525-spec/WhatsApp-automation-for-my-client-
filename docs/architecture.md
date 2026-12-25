# Architecture

```mermaid
flowchart LR
  P[Patient on WhatsApp] --> M[Meta Cloud API]
  M -- signed webhook --> W[/api/webhooks/whatsapp/]
  S[Dashboard simulator] --> Q
  W --> Q[(webhook_events queue)]
  Q --> E[Conversation pipeline]
  E --> A[Groq, Gemini or OpenAI, or built-in engine]
  A -- validated tools only --> F[(Postgres booking functions)]
  E --> O[Outbound messages] --> M
  F --> N[(notification_jobs)] --> O
  D[Staff dashboard] --> F
  F -- change check every 4 s --> D
```

## Message handling

1. The webhook checks Meta's signature on the raw body, stores the event under a unique key, answers `200`, and processes afterwards. Repeated deliveries are dropped by the key. A lost process is picked up by the next scheduled tick.
2. One patient's messages are processed in order; different patients run in parallel.
3. The pipeline decides, in this order: emergency; STOP or START; staff takeover; rate limit; button taps; requests for a person, complaints and medical questions; a pending yes or no; and only then the AI model.
4. If the model is slow, down, or its answer fails a check, the built-in engine answers.

## Why the AI cannot book by itself

- The model sees a fixed set of tools (`src/server/ai/tools.ts`). No tool accepts SQL, a patient ID or a phone number; identity comes from the conversation.
- Booking, moving and cancelling are two steps. A tool call only *proposes*, storing a pending action. The server commits it when the patient's own next message or tap says yes. A proposal cannot be confirmed in the turn that made it.
- The confirmation text is written by the server from the committed row, never by the model. Model text that claims a booking, or gives a price, reference, link or time the server did not supply, is discarded.
- A database exclusion constraint forbids overlapping appointments for a doctor. Even code that skipped every check could not double-book.

## Data

`clinics`, `clinic_users`, `clinic_hours`, `doctors`, `services`, `doctor_services`, `doctor_schedules`, `blocked_slots`, `knowledge_base`, `ai_settings`, `patients`, `conversations`, `messages`, `appointments`, `pending_actions`, `escalation_requests`, `notification_jobs`, `message_templates`, `webhook_events`, `integration_settings`, `rate_limits`, `audit_logs`. All are in `db/migrations`. Staff accounts and sessions are in the `private` schema, which staff connections cannot read.

Every clinic-owned row carries `clinic_id`, and foreign keys include it, so rows of two clinics cannot be linked.

## Security

- **Isolation:** row level security on every table. Staff read only their clinic; owners and admins edit configuration. Appointments and messages are written only by the server. Credentials, queues and pending actions cannot be read by a staff connection, even an owner's.
- **Sign-in:** passwords hashed with scrypt, attempts limited per account and per address. The browser holds a random token in an HttpOnly cookie for 7 days; the database keeps only its hash.
- **Credentials:** AES-256-GCM encrypted with a key held outside the database, never sent back to the browser.
- **Entry points:** signature check on webhooks, bearer secret on the scheduler, authentication and input validation on every action, rate limits per patient, strict content security policy.
- **Audit:** configuration changes are logged by database triggers; appointment and access changes by the server functions.

## Privacy

- Patients get a short notice on first contact, and booking asks for consent. STOP ends reminders; START resumes them.
- The AI provider never receives phone numbers, emergencies or medical questions. It does receive the text of ordinary messages and the names patients type, with numbers and email addresses removed.
- Messages are deleted after the clinic's retention period (Knowledge base, Policies and rules). Owners can erase a patient from the Inbox.
- These controls support compliance with India's data protection law; they are not legal advice or a certification.

## Known limits

- Photos, voice notes and documents get a polite request to type instead.
- Hindi or Kannada typed in English letters is understood, but fixed messages such as confirmations are sent in the native script.
- Calendar copying is one way.
- Staff accounts are managed with `npm run create-admin`, not in the dashboard.
- One WhatsApp number per clinic.
