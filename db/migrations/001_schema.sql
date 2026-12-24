-- Infinity Clinic Receptionist: core schema.
-- Every tenant-owned table carries clinic_id, and cross-table references use composite
-- foreign keys (clinic_id, id) so a row can never point at another clinic's data.

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
create schema if not exists private;

-- ───────────────────────── Staff sign-in ─────────────────────────
create table private.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  password_hash text not null,                     -- scrypt, salted
  created_at timestamptz not null default now()
);
create table private.sessions (
  token_hash text primary key,                     -- SHA-256; the token itself is only in the cookie
  user_id uuid not null references private.users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index sessions_user_idx on private.sessions(user_id);

-- ───────────────────────── Tenancy ─────────────────────────
create table public.clinics (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null check (length(name) between 1 and 120),
  description text not null default '',
  address text not null default '',
  maps_url text not null default '',
  phone text not null default '',
  email text not null default '',
  timezone text not null default 'Asia/Kolkata',
  booking_prefix text not null default 'APT' check (booking_prefix ~ '^[A-Z]{2,5}$'),
  slot_interval_minutes int not null default 15 check (slot_interval_minutes between 5 and 120),
  min_notice_minutes int not null default 60 check (min_notice_minutes >= 0),
  max_advance_days int not null default 60 check (max_advance_days between 1 and 365),
  cancel_cutoff_minutes int not null default 120 check (cancel_cutoff_minutes >= 0),
  max_active_bookings_per_number int not null default 5 check (max_active_bookings_per_number between 1 and 50),
  payment_methods text[] not null default '{}',
  appointment_policy text not null default '',
  cancellation_policy text not null default '',
  pre_appointment_instructions text not null default '',
  privacy_notice text not null default '',
  emergency_number text not null default '112',
  retention_days int not null default 365 check (retention_days between 7 and 3650),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.ai_settings (
  clinic_id uuid primary key references public.clinics(id) on delete cascade,
  auto_reply_enabled boolean not null default true,
  receptionist_name text not null default 'Asha' check (length(receptionist_name) between 1 and 40),
  response_tone text not null default 'warm' check (response_tone in ('warm','professional','concise')),
  supported_languages text[] not null default '{en,hi,kn}' check (supported_languages <@ '{en,hi,kn}'::text[] and cardinality(supported_languages) > 0),
  provider text not null default 'auto' check (provider in ('auto','gemini','openai','builtin')),
  -- Conditions that pause the AI (as well as raising a request). Emergencies and explicit
  -- requests for a person always pause; that is not configurable.
  pause_on_complaint boolean not null default true,
  pause_on_medical_advice boolean not null default false,
  pause_on_unanswered boolean not null default false,
  pause_on_booking_failure boolean not null default true,
  notify_confirmation boolean not null default true,
  notify_reschedule boolean not null default true,
  notify_cancellation boolean not null default true,
  reminder_offsets_minutes int[] not null default '{1440,120}' check (cardinality(reminder_offsets_minutes) <= 5 and 5 <= all (reminder_offsets_minutes)),
  updated_at timestamptz not null default now()
);

create table public.clinic_users (
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  user_id uuid not null references private.users(id) on delete cascade,
  role text not null check (role in ('owner','admin','receptionist')),
  display_name text not null default '',
  created_at timestamptz not null default now(),
  primary key (clinic_id, user_id)
);
create index clinic_users_user_idx on public.clinic_users(user_id);

create table public.clinic_hours (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), -- 0 = Sunday
  opens time not null,
  closes time not null,
  check (closes > opens),
  unique (clinic_id, weekday, opens)
);

-- ───────────────────────── Catalogue ─────────────────────────
create table public.doctors (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  qualifications text not null default '',
  specialization text not null default '',
  bio text not null default '',
  languages text[] not null default '{}',
  aliases text[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (clinic_id, id)
);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  category text not null default 'Treatment',
  description text not null default '',
  fee_inr numeric(10,2) check (fee_inr >= 0),      -- null: price not published
  fee_note text not null default '',
  duration_minutes int not null check (duration_minutes between 5 and 480),
  buffer_minutes int not null default 0 check (buffer_minutes between 0 and 120),
  aliases text[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (clinic_id, id)
);

create table public.doctor_services (
  clinic_id uuid not null,
  doctor_id uuid not null,
  service_id uuid not null,
  fee_inr numeric(10,2) check (fee_inr >= 0),      -- overrides services.fee_inr
  primary key (doctor_id, service_id),
  foreign key (clinic_id, doctor_id) references public.doctors(clinic_id, id) on delete cascade,
  foreign key (clinic_id, service_id) references public.services(clinic_id, id) on delete cascade
);
create index doctor_services_service_idx on public.doctor_services(clinic_id, service_id);

-- Several rows per weekday express breaks (09:00-13:00 and 17:00-20:00).
create table public.doctor_schedules (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  doctor_id uuid not null,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null,
  check (end_time > start_time),
  unique (doctor_id, weekday, start_time),
  foreign key (clinic_id, doctor_id) references public.doctors(clinic_id, id) on delete cascade
);
create index doctor_schedules_clinic_idx on public.doctor_schedules(clinic_id, doctor_id, weekday);

-- doctor_id null blocks the whole clinic (holidays).
create table public.blocked_slots (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  doctor_id uuid,
  kind text not null default 'block' check (kind in ('holiday','leave','break','block')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  reason text not null default '',
  created_by uuid references private.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  foreign key (clinic_id, doctor_id) references public.doctors(clinic_id, id) on delete cascade
);
create index blocked_slots_lookup_idx on public.blocked_slots(clinic_id, starts_at, ends_at);

create table public.knowledge_base (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  category text not null default 'faq' check (category in ('faq','policy','instruction','general')),
  question text not null check (length(question) between 1 and 300),
  answer text not null check (length(answer) between 1 and 2000),
  keywords text[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index knowledge_base_clinic_idx on public.knowledge_base(clinic_id) where active;

-- ───────────────────────── Patients and appointments ─────────────────────────
create table public.patients (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  wa_id text not null,                             -- digits only, E.164 without '+'
  name text not null default '',
  profile_name text not null default '',
  preferred_language text check (preferred_language in ('en','hi','kn')),
  reminders_enabled boolean not null default true,
  opted_out_at timestamptz,
  notice_sent_at timestamptz,                      -- privacy notice shown
  consented_at timestamptz,                        -- confirmed a booking after the notice
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (clinic_id, wa_id),
  unique (clinic_id, id)
);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null,
  doctor_id uuid not null,
  service_id uuid not null,
  booking_ref text not null,
  patient_name text not null check (length(patient_name) between 1 and 80),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  busy_until timestamptz not null,                 -- ends_at + service buffer
  status text not null default 'confirmed' check (status in ('confirmed','arrived','completed','cancelled','no_show')),
  source text not null check (source in ('whatsapp_ai','simulator','dashboard')),
  fee_inr numeric(10,2),
  cancel_reason text,
  cancelled_at timestamptz,
  calendar_event_id text,
  calendar_sync_status text not null default 'pending' check (calendar_sync_status in ('pending','synced','error','disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at and busy_until >= ends_at),
  unique (clinic_id, booking_ref),
  unique (clinic_id, id),
  foreign key (clinic_id, patient_id) references public.patients(clinic_id, id),
  foreign key (clinic_id, doctor_id) references public.doctors(clinic_id, id),
  foreign key (clinic_id, service_id) references public.services(clinic_id, id),
  -- The final guard against double booking, whatever code path writes the row.
  constraint appointments_no_overlap exclude using gist (
    doctor_id with =, tstzrange(starts_at, busy_until, '[)') with &&
  ) where (status in ('confirmed','arrived','completed'))
);
create index appointments_clinic_time_idx on public.appointments(clinic_id, starts_at);
create index appointments_patient_idx on public.appointments(patient_id, starts_at);
create index appointments_calendar_idx on public.appointments(clinic_id) where calendar_sync_status = 'pending';

-- ───────────────────────── Conversations ─────────────────────────
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null,
  channel text not null check (channel in ('whatsapp','simulator')),
  status text not null default 'open' check (status in ('open','needs_human','closed')),
  ai_paused boolean not null default false,
  ai_paused_reason text,
  language text check (language in ('en','hi','kn')),
  state jsonb not null default '{}',               -- working memory of the booking flow
  unread_count int not null default 0,
  last_inbound_at timestamptz,                     -- drives the 24-hour service window
  last_message_at timestamptz not null default now(),
  last_message_preview text not null default '',
  created_at timestamptz not null default now(),
  unique (clinic_id, patient_id, channel),
  unique (clinic_id, id),
  foreign key (clinic_id, patient_id) references public.patients(clinic_id, id) on delete cascade
);
create index conversations_inbox_idx on public.conversations(clinic_id, last_message_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  conversation_id uuid not null,
  direction text not null check (direction in ('inbound','outbound')),
  author text not null check (author in ('patient','ai','staff','system')),
  kind text not null default 'text' check (kind in ('text','interactive','template','unsupported')),
  body text not null default '',
  payload jsonb,                                   -- WhatsApp message object for outbound sends
  wa_message_id text unique,
  idempotency_key text unique,
  status text not null default 'received' check (status in ('received','queued','sending','sent','delivered','read','failed')),
  attempts int not null default 0,
  next_attempt_at timestamptz,
  error_code text,
  error_detail text,
  sent_by uuid references private.users(id) on delete set null,
  engine text,                                     -- gemini / openai / builtin / flow
  latency_ms int,
  created_at timestamptz not null default clock_timestamp(),
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  foreign key (clinic_id, conversation_id) references public.conversations(clinic_id, id) on delete cascade
);
create index messages_conversation_idx on public.messages(conversation_id, created_at desc);
create index messages_clinic_idx on public.messages(clinic_id, created_at desc);
create index messages_retry_idx on public.messages(next_attempt_at) where status in ('queued','sending');

-- A proposed booking change awaiting the patient's explicit "yes".
create table public.pending_actions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  conversation_id uuid not null,
  patient_id uuid not null,
  type text not null check (type in ('create','reschedule','cancel')),
  payload jsonb not null,
  status text not null default 'open' check (status in ('open','consumed','declined','superseded','failed')),
  origin_event_id uuid,                            -- the event that proposed it can never confirm it
  result jsonb,
  expires_at timestamptz not null default now() + interval '30 minutes',
  created_at timestamptz not null default now(),
  foreign key (clinic_id, conversation_id) references public.conversations(clinic_id, id) on delete cascade,
  foreign key (clinic_id, patient_id) references public.patients(clinic_id, id) on delete cascade
);
create unique index pending_actions_one_open_idx on public.pending_actions(conversation_id) where status = 'open';

create table public.escalation_requests (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  conversation_id uuid not null,
  reason text not null check (reason in ('human_requested','unanswered','complaint','booking_failure','medical_advice','emergency','data_request')),
  priority text not null default 'normal' check (priority in ('normal','high','urgent')),
  summary text not null default '',
  status text not null default 'open' check (status in ('open','resolved')),
  resolved_by uuid references private.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (clinic_id, conversation_id) references public.conversations(clinic_id, id) on delete cascade
);
create unique index escalation_one_open_per_reason_idx on public.escalation_requests(conversation_id, reason) where status = 'open';
create index escalation_clinic_idx on public.escalation_requests(clinic_id, status, created_at desc);

-- ───────────────────────── Queues ─────────────────────────
create table public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid references public.clinics(id) on delete cascade,
  event_key text not null unique,                  -- wamid, or wamid:status. Dedupes Meta redeliveries
  kind text not null check (kind in ('message','status')),
  sender_key text not null,                        -- serialises processing per patient
  payload jsonb,                                   -- cleared once processed
  status text not null default 'pending' check (status in ('pending','processing','done','failed','ignored')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  last_error text,
  received_at timestamptz not null default clock_timestamp(),
  processed_at timestamptz
);
create index webhook_events_queue_idx on public.webhook_events(next_attempt_at) where status in ('pending','processing');
create index webhook_events_sender_idx on public.webhook_events(sender_key, received_at) where status in ('pending','processing');
create index webhook_events_clinic_idx on public.webhook_events(clinic_id, received_at desc);

create table public.notification_jobs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  appointment_id uuid not null,
  kind text not null check (kind in ('confirmation','rescheduled','cancelled','clinic_rescheduled','clinic_cancelled','reminder')),
  offset_minutes int,
  dedupe_key text not null unique,
  expected_starts_at timestamptz not null,         -- job is stale if the appointment has moved
  scheduled_for timestamptz not null,
  status text not null default 'pending' check (status in ('pending','processing','sent','failed','cancelled','skipped')),
  attempts int not null default 0,
  locked_at timestamptz,
  last_error text,
  message_id uuid references public.messages(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (clinic_id, appointment_id) references public.appointments(clinic_id, id) on delete cascade
);
create index notification_jobs_due_idx on public.notification_jobs(scheduled_for) where status in ('pending','processing');
create index notification_jobs_appointment_idx on public.notification_jobs(appointment_id);

create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  kind text not null check (kind in ('confirmation','rescheduled','cancelled','clinic_rescheduled','clinic_cancelled','reminder')),
  language text not null check (language in ('en','hi','kn')),
  wa_name text not null,
  status text not null default 'NOT_SUBMITTED',    -- mirrors Meta's template status
  synced_at timestamptz,
  unique (clinic_id, kind, language)
);

-- ───────────────────────── Integrations, audit, limits ─────────────────────────
create table public.integration_settings (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  provider text not null check (provider in ('whatsapp','google_calendar')),
  config jsonb not null default '{}',              -- non-secret identifiers only
  secrets_encrypted text,                          -- AES-256-GCM, key held only by the server
  webhook_verified_at timestamptz,
  last_checked_at timestamptz,
  last_ok boolean,
  last_error text,
  updated_at timestamptz not null default now(),
  unique (clinic_id, provider)
);
create unique index integration_whatsapp_number_idx on public.integration_settings((config->>'phone_number_id')) where provider = 'whatsapp' and config->>'phone_number_id' <> '';

create table public.audit_logs (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  actor_type text not null check (actor_type in ('patient','staff','system')),
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_logs_clinic_idx on public.audit_logs(clinic_id, created_at desc);

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits int not null default 1,
  primary key (key, window_start)
);
