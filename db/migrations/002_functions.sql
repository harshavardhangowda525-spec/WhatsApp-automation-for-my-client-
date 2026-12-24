-- Business logic that must be atomic. The application calls these with the service role;
-- the AI model never reaches them except through validated server code.

create function private.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

do $$ declare t text; begin
  foreach t in array array['clinics','ai_settings','doctors','services','knowledge_base','patients','appointments','notification_jobs','integration_settings'] loop
    execute format('create trigger touch before update on public.%I for each row execute function private.touch_updated_at()', t);
  end loop;
end $$;

-- ───────────────────────── Availability ─────────────────────────
-- The single definition of "available", used both to offer slots and to revalidate them
-- inside the booking transaction.
create function public.get_available_slots(
  p_clinic uuid, p_service uuid, p_doctor uuid, p_from date, p_to date,
  p_ignore uuid default null, p_min_notice int default null
) returns table (doctor_id uuid, doctor_name text, starts_at timestamptz, ends_at timestamptz)
language sql stable set search_path = '' as $$
  with c as (
    select cl.*, (now() at time zone cl.timezone)::date as today from public.clinics cl where cl.id = p_clinic
  ), s as (
    select * from public.services sv where sv.clinic_id = p_clinic and sv.id = p_service and sv.active
  ), days as (
    select g::date as day from c, generate_series(greatest(p_from, c.today)::timestamp, least(p_to, c.today + c.max_advance_days)::timestamp, interval '1 day') g
  ), cand as (
    select distinct d.id, d.name, gs as local_start,
           gs at time zone c.timezone as t0,
           (gs at time zone c.timezone) + make_interval(mins => s.duration_minutes) as t1,
           (gs at time zone c.timezone) + make_interval(mins => s.duration_minutes + s.buffer_minutes) as t2
    from c cross join s cross join days
    join public.doctors d on d.clinic_id = p_clinic and d.active and (p_doctor is null or d.id = p_doctor)
    join public.doctor_services ds on ds.doctor_id = d.id and ds.service_id = s.id
    join public.doctor_schedules sch on sch.doctor_id = d.id and sch.weekday = extract(dow from days.day)
    cross join lateral generate_series(
      days.day + sch.start_time,
      days.day + sch.end_time - make_interval(mins => s.duration_minutes),
      make_interval(mins => c.slot_interval_minutes)) gs
    where exists (
      select 1 from public.clinic_hours h
      where h.clinic_id = p_clinic and h.weekday = sch.weekday
        and days.day + h.opens <= gs
        and days.day + h.closes >= gs + make_interval(mins => s.duration_minutes))
  )
  select cand.id, cand.name, cand.t0, cand.t1
  from cand, c
  where cand.t0 >= now() + make_interval(mins => coalesce(p_min_notice, c.min_notice_minutes))
    and not exists (
      select 1 from public.appointments a
      where a.doctor_id = cand.id and a.status in ('confirmed','arrived','completed')
        and a.id is distinct from p_ignore
        and tstzrange(a.starts_at, a.busy_until, '[)') && tstzrange(cand.t0, cand.t2, '[)'))
    and not exists (
      select 1 from public.blocked_slots b
      where b.clinic_id = p_clinic and (b.doctor_id is null or b.doctor_id = cand.id)
        and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(cand.t0, cand.t1, '[)'))
  order by cand.t0, cand.name
$$;

create function private.lock_doctor(p_doctor uuid) returns void language sql set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('doctor:' || p_doctor::text, 0))
$$;

-- Creating a block waits for in-flight bookings of the same doctor, and vice versa.
create function private.lock_before_block() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.lock_doctor(d.id) from (
    select id from public.doctors where clinic_id = new.clinic_id and (new.doctor_id is null or id = new.doctor_id) order by id
  ) d;
  return new;
end $$;
create trigger lock_doctors before insert or update on public.blocked_slots for each row execute function private.lock_before_block();

create function private.new_booking_ref(p_clinic uuid) returns text language plpgsql volatile set search_path = '' as $$
declare alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; ref text; prefix text; raw bytea;
begin
  select booking_prefix into prefix from public.clinics where id = p_clinic;
  loop
    raw := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    ref := prefix || '-';
    -- bytes 0-5 of a v4 uuid are fully random
    for i in 0..5 loop ref := ref || substr(alphabet, 1 + get_byte(raw, i) % 31, 1); end loop;
    exit when not exists (select 1 from public.appointments where clinic_id = p_clinic and booking_ref = ref);
  end loop;
  return ref;
end $$;

create function private.appointment_json(p_id uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'booking_ref', a.booking_ref, 'patient_id', a.patient_id, 'patient_name', a.patient_name,
    'doctor_id', a.doctor_id, 'doctor_name', d.name, 'service_id', a.service_id, 'service_name', s.name,
    'starts_at', a.starts_at, 'ends_at', a.ends_at, 'status', a.status, 'fee_inr', a.fee_inr)
  from public.appointments a join public.doctors d on d.id = a.doctor_id join public.services s on s.id = a.service_id
  where a.id = p_id
$$;

-- ───────────────────────── Notifications ─────────────────────────
create function private.sync_reminders(p_appointment uuid) returns void language plpgsql set search_path = '' as $$
declare a public.appointments; offs int[];
begin
  select * into a from public.appointments where id = p_appointment;
  update public.notification_jobs set status = 'cancelled'
   where appointment_id = a.id and kind = 'reminder' and status = 'pending';
  if a.status <> 'confirmed' then return; end if;
  select reminder_offsets_minutes into offs from public.ai_settings where clinic_id = a.clinic_id;
  insert into public.notification_jobs (clinic_id, appointment_id, kind, offset_minutes, dedupe_key, expected_starts_at, scheduled_for)
  select a.clinic_id, a.id, 'reminder', o, a.id || ':reminder:' || o || ':' || extract(epoch from a.starts_at)::bigint,
         a.starts_at, a.starts_at - make_interval(mins => o)
  from (select distinct unnest(offs) o) x
  where a.starts_at - make_interval(mins => o) > now()
  on conflict (dedupe_key) do update set status = 'pending', scheduled_for = excluded.scheduled_for
    where public.notification_jobs.status = 'cancelled';
end $$;

create function private.on_appointment_change() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.starts_at <> old.starts_at or new.status <> old.status then
    perform private.sync_reminders(new.id);
  end if;
  return new;
end $$;
create trigger reminders after insert or update on public.appointments for each row execute function private.on_appointment_change();

create function private.enqueue_notice(p_appointment uuid, p_kind text) returns void language sql set search_path = '' as $$
  insert into public.notification_jobs (clinic_id, appointment_id, kind, dedupe_key, expected_starts_at, scheduled_for)
  select a.clinic_id, a.id, p_kind, a.id || ':' || p_kind || ':' || extract(epoch from a.starts_at)::bigint || ':' || txid_current(), a.starts_at, now()
  from public.appointments a where a.id = p_appointment
  on conflict (dedupe_key) do nothing
$$;

create function public.resync_reminders(p_clinic uuid) returns int language sql set search_path = '' as $$
  select count(private.sync_reminders(id))::int from public.appointments
  where clinic_id = p_clinic and status = 'confirmed' and starts_at > now()
$$;

create function private.audit(p_clinic uuid, p_actor_type text, p_actor uuid, p_action text, p_entity text, p_entity_id text, p_detail jsonb)
returns void language sql set search_path = '' as $$
  insert into public.audit_logs (clinic_id, actor_type, actor_id, action, entity, entity_id, detail)
  values (p_clinic, p_actor_type, p_actor, p_action, p_entity, p_entity_id, coalesce(p_detail, '{}'))
$$;

-- ───────────────────────── Booking transactions ─────────────────────────
-- p_staff null means the patient is acting (patient limits apply); otherwise the staff user id.
create function public.create_appointment(
  p_clinic uuid, p_patient uuid, p_doctor uuid, p_service uuid, p_starts_at timestamptz,
  p_patient_name text, p_source text, p_staff uuid default null, p_notify boolean default false
) returns jsonb language plpgsql set search_path = '' as $$
declare c public.clinics; s public.services; fee numeric; new_id uuid; local_day date; active_count int;
begin
  select * into c from public.clinics where id = p_clinic;
  select * into s from public.services where id = p_service and clinic_id = p_clinic and active;
  if c.id is null or s.id is null then return jsonb_build_object('ok', false, 'error', 'invalid_service'); end if;
  if length(trim(coalesce(p_patient_name, ''))) = 0 then return jsonb_build_object('ok', false, 'error', 'name_required'); end if;

  perform 1 from public.patients where id = p_patient and clinic_id = p_clinic for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'invalid_patient'); end if;
  perform private.lock_doctor(p_doctor);

  if p_staff is null then
    select count(*) into active_count from public.appointments
     where patient_id = p_patient and status = 'confirmed' and starts_at > now();
    if active_count >= c.max_active_bookings_per_number then return jsonb_build_object('ok', false, 'error', 'too_many_bookings'); end if;
  end if;

  local_day := (p_starts_at at time zone c.timezone)::date;
  if not exists (select 1 from public.get_available_slots(p_clinic, p_service, p_doctor, local_day, local_day, null,
                   case when p_staff is null then null else 0 end) g where g.starts_at = p_starts_at) then
    return jsonb_build_object('ok', false, 'error', 'slot_unavailable');
  end if;

  select coalesce(ds.fee_inr, s.fee_inr) into fee from public.doctor_services ds where ds.doctor_id = p_doctor and ds.service_id = p_service;
  begin
    insert into public.appointments (clinic_id, patient_id, doctor_id, service_id, booking_ref, patient_name, starts_at, ends_at, busy_until, source, fee_inr)
    values (p_clinic, p_patient, p_doctor, p_service, private.new_booking_ref(p_clinic), left(trim(p_patient_name), 80), p_starts_at,
            p_starts_at + make_interval(mins => s.duration_minutes),
            p_starts_at + make_interval(mins => s.duration_minutes + s.buffer_minutes), p_source, fee)
    returning id into new_id;
  exception when exclusion_violation then
    return jsonb_build_object('ok', false, 'error', 'slot_unavailable');
  end;

  update public.patients set name = case when name = '' then left(trim(p_patient_name), 80) else name end,
         consented_at = case when p_staff is null then coalesce(consented_at, now()) else consented_at end where id = p_patient;
  perform private.audit(p_clinic, case when p_staff is null then 'patient' else 'staff' end, coalesce(p_staff, p_patient),
    'appointment.created', 'appointment', new_id::text, jsonb_build_object('starts_at', p_starts_at, 'doctor_id', p_doctor, 'service_id', p_service, 'source', p_source));
  if p_notify then perform private.enqueue_notice(new_id, 'confirmation'); end if;
  return jsonb_build_object('ok', true, 'appointment', private.appointment_json(new_id));
end $$;

create function public.reschedule_appointment(
  p_clinic uuid, p_appointment uuid, p_starts_at timestamptz, p_doctor uuid default null,
  p_patient uuid default null, p_staff uuid default null, p_notify boolean default false
) returns jsonb language plpgsql set search_path = '' as $$
declare a public.appointments; c public.clinics; s public.services; new_doctor uuid; local_day date; fee numeric;
begin
  if p_patient is null and p_staff is null then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  select * into a from public.appointments where id = p_appointment and clinic_id = p_clinic
     and (p_staff is not null or patient_id = p_patient) for update;
  if a.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if a.status <> 'confirmed' then return jsonb_build_object('ok', false, 'error', 'not_active'); end if;
  select * into c from public.clinics where id = p_clinic;
  if p_staff is null and a.starts_at < now() + make_interval(mins => c.cancel_cutoff_minutes) then
    return jsonb_build_object('ok', false, 'error', 'cutoff_passed');
  end if;
  select * into s from public.services where id = a.service_id;
  new_doctor := coalesce(p_doctor, a.doctor_id);
  perform private.lock_doctor(least(a.doctor_id, new_doctor));
  perform private.lock_doctor(greatest(a.doctor_id, new_doctor));

  local_day := (p_starts_at at time zone c.timezone)::date;
  if not exists (select 1 from public.get_available_slots(p_clinic, a.service_id, new_doctor, local_day, local_day, a.id,
                   case when p_staff is null then null else 0 end) g where g.starts_at = p_starts_at) then
    return jsonb_build_object('ok', false, 'error', 'slot_unavailable');
  end if;
  select coalesce(ds.fee_inr, s.fee_inr) into fee from public.doctor_services ds where ds.doctor_id = new_doctor and ds.service_id = a.service_id;
  begin
    update public.appointments set starts_at = p_starts_at, doctor_id = new_doctor, fee_inr = fee,
      ends_at = p_starts_at + make_interval(mins => s.duration_minutes),
      busy_until = p_starts_at + make_interval(mins => s.duration_minutes + s.buffer_minutes),
      calendar_sync_status = 'pending'
    where id = a.id;
  exception when exclusion_violation then
    return jsonb_build_object('ok', false, 'error', 'slot_unavailable');
  end;
  perform private.audit(p_clinic, case when p_staff is null then 'patient' else 'staff' end, coalesce(p_staff, p_patient),
    'appointment.rescheduled', 'appointment', a.id::text,
    jsonb_build_object('from', a.starts_at, 'to', p_starts_at, 'from_doctor', a.doctor_id, 'to_doctor', new_doctor));
  if p_notify then perform private.enqueue_notice(a.id, case when p_staff is null then 'rescheduled' else 'clinic_rescheduled' end); end if;
  return jsonb_build_object('ok', true, 'appointment', private.appointment_json(a.id));
end $$;

create function public.cancel_appointment(
  p_clinic uuid, p_appointment uuid, p_reason text default null,
  p_patient uuid default null, p_staff uuid default null, p_notify boolean default false
) returns jsonb language plpgsql set search_path = '' as $$
declare a public.appointments; cutoff int;
begin
  if p_patient is null and p_staff is null then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  select * into a from public.appointments where id = p_appointment and clinic_id = p_clinic
     and (p_staff is not null or patient_id = p_patient) for update;
  if a.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if a.status <> 'confirmed' then return jsonb_build_object('ok', false, 'error', 'not_active'); end if;
  select cancel_cutoff_minutes into cutoff from public.clinics where id = p_clinic;
  if p_staff is null and a.starts_at < now() + make_interval(mins => cutoff) then
    return jsonb_build_object('ok', false, 'error', 'cutoff_passed');
  end if;
  update public.appointments set status = 'cancelled', cancelled_at = now(), cancel_reason = left(p_reason, 300), calendar_sync_status = 'pending' where id = a.id;
  perform private.audit(p_clinic, case when p_staff is null then 'patient' else 'staff' end, coalesce(p_staff, p_patient),
    'appointment.cancelled', 'appointment', a.id::text, jsonb_build_object('starts_at', a.starts_at));
  if p_notify then perform private.enqueue_notice(a.id, case when p_staff is null then 'cancelled' else 'clinic_cancelled' end); end if;
  return jsonb_build_object('ok', true, 'appointment', private.appointment_json(a.id));
end $$;

create function public.set_appointment_status(p_clinic uuid, p_appointment uuid, p_status text, p_staff uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare a public.appointments;
begin
  if p_status not in ('confirmed','arrived','completed','no_show') then return jsonb_build_object('ok', false, 'error', 'invalid_status'); end if;
  select * into a from public.appointments where id = p_appointment and clinic_id = p_clinic for update;
  if a.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if a.status = 'cancelled' then return jsonb_build_object('ok', false, 'error', 'not_active'); end if;
  begin
    update public.appointments set status = p_status where id = a.id;
  exception when exclusion_violation then
    return jsonb_build_object('ok', false, 'error', 'slot_unavailable');
  end;
  perform private.audit(p_clinic, 'staff', p_staff, 'appointment.status_changed', 'appointment', a.id::text, jsonb_build_object('from', a.status, 'to', p_status));
  return jsonb_build_object('ok', true, 'appointment', private.appointment_json(a.id));
end $$;

-- Executes a proposal the patient has confirmed. Idempotent: replaying a consumed proposal
-- returns the original result, so a retried webhook can never book twice.
create function public.commit_pending_action(p_id uuid, p_conversation uuid, p_event uuid, p_source text)
returns jsonb language plpgsql set search_path = '' as $$
declare p public.pending_actions; r jsonb;
begin
  select * into p from public.pending_actions where id = p_id and conversation_id = p_conversation for update;
  if p.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if p.status = 'consumed' then return p.result || jsonb_build_object('type', p.type, 'replayed', true); end if;
  if p.status <> 'open' or p.expires_at < now() then return jsonb_build_object('ok', false, 'error', 'expired', 'type', p.type, 'payload', p.payload); end if;
  if p.origin_event_id is not null and p.origin_event_id = p_event then
    return jsonb_build_object('ok', false, 'error', 'needs_confirmation', 'type', p.type);
  end if;
  r := case p.type
    when 'create' then public.create_appointment(p.clinic_id, p.patient_id, (p.payload->>'doctor_id')::uuid, (p.payload->>'service_id')::uuid,
                         (p.payload->>'starts_at')::timestamptz, p.payload->>'patient_name', p_source)
    when 'reschedule' then public.reschedule_appointment(p.clinic_id, (p.payload->>'appointment_id')::uuid, (p.payload->>'starts_at')::timestamptz,
                         (p.payload->>'doctor_id')::uuid, p.patient_id)
    else public.cancel_appointment(p.clinic_id, (p.payload->>'appointment_id')::uuid, 'Cancelled by patient on WhatsApp', p.patient_id)
  end;
  update public.pending_actions set status = case when (r->>'ok')::boolean then 'consumed' else 'failed' end, result = r where id = p.id;
  return r || jsonb_build_object('type', p.type, 'payload', p.payload);
end $$;

-- ───────────────────────── Queue claiming ─────────────────────────
-- One event at a time per sender, oldest first; stale locks are reclaimed after two minutes.
create function public.claim_webhook_events(p_limit int default 5) returns setof public.webhook_events
language plpgsql set search_path = '' as $$
declare cand record; got public.webhook_events; n int := 0;
begin
  for cand in
    select e.id, e.sender_key from public.webhook_events e
    where e.next_attempt_at <= now()
      and (e.status = 'pending' or (e.status = 'processing' and e.locked_at < now() - interval '2 minutes'))
      and not exists (
        select 1 from public.webhook_events x where x.sender_key = e.sender_key and x.id <> e.id
          and ((x.status = 'processing' and x.locked_at >= now() - interval '2 minutes')
            or (x.status in ('pending','processing') and (x.received_at, x.id) < (e.received_at, e.id))))
    order by e.received_at limit p_limit * 4
  loop
    exit when n >= p_limit;
    continue when not pg_try_advisory_xact_lock(hashtextextended('sender:' || cand.sender_key, 0));
    -- Recheck under the sender lock: another worker may have claimed since our snapshot.
    update public.webhook_events e set status = 'processing', locked_at = now(), attempts = attempts + 1
     where e.id = cand.id
       and (e.status = 'pending' or (e.status = 'processing' and e.locked_at < now() - interval '2 minutes'))
       and not exists (select 1 from public.webhook_events x where x.sender_key = cand.sender_key and x.id <> e.id
                         and x.status = 'processing' and x.locked_at >= now() - interval '2 minutes')
    returning * into got;
    if found then n := n + 1; return next got; end if;
  end loop;
end $$;

create function public.claim_notification_jobs(p_limit int default 20) returns setof public.notification_jobs
language sql set search_path = '' as $$
  update public.notification_jobs j set status = 'processing', locked_at = now(), attempts = attempts + 1
  where j.id in (
    select id from public.notification_jobs
    where scheduled_for <= now() and (status = 'pending' or (status = 'processing' and locked_at < now() - interval '5 minutes'))
    order by scheduled_for limit p_limit for update skip locked)
  returning *
$$;

create function public.claim_outbound_messages(p_limit int default 20) returns setof public.messages
language sql set search_path = '' as $$
  update public.messages m set status = 'sending', next_attempt_at = now() + interval '2 minutes'
  where m.id in (
    select id from public.messages where status in ('queued','sending') and next_attempt_at <= now()
    order by next_attempt_at limit p_limit for update skip locked)
  returning *
$$;

-- ───────────────────────── Rate limiting ─────────────────────────
create function public.hit_rate_limit(p_key text, p_window_seconds int, p_max int) returns boolean
language plpgsql set search_path = '' as $$
declare w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds); n int;
begin
  insert into public.rate_limits (key, window_start) values (p_key, w)
  on conflict (key, window_start) do update set hits = public.rate_limits.hits + 1 returning hits into n;
  return n <= p_max;
end $$;

-- ───────────────────────── Privacy ─────────────────────────
-- Removes identity and conversation content; keeps anonymous appointment rows for statistics.
create function public.erase_patient(p_clinic uuid, p_patient uuid, p_staff uuid) returns boolean
language plpgsql set search_path = '' as $$
declare a record;
begin
  perform 1 from public.patients where id = p_patient and clinic_id = p_clinic for update;
  if not found then return false; end if;
  for a in select id from public.appointments where patient_id = p_patient and status = 'confirmed' and starts_at > now() loop
    perform public.cancel_appointment(p_clinic, a.id, 'Patient data erased', null, p_staff, false);
  end loop;
  delete from public.conversations where patient_id = p_patient;
  delete from public.webhook_events e using public.patients p where p.id = p_patient and e.clinic_id = p_clinic and e.sender_key like '%:' || p.wa_id;
  update public.appointments set patient_name = 'Erased' where patient_id = p_patient;
  update public.patients set wa_id = 'erased-' || id, name = '', profile_name = '', opted_out_at = now(), reminders_enabled = false where id = p_patient;
  perform private.audit(p_clinic, 'staff', p_staff, 'patient.erased', 'patient', p_patient::text, '{}');
  return true;
end $$;

create function public.purge_expired_data() returns jsonb language plpgsql set search_path = '' as $$
declare m int; w int;
begin
  delete from public.messages x using public.clinics c where x.clinic_id = c.id and x.created_at < now() - make_interval(days => c.retention_days);
  get diagnostics m = row_count;
  delete from public.webhook_events where received_at < now() - interval '30 days' and status in ('done','failed','ignored');
  get diagnostics w = row_count;
  delete from public.rate_limits where window_start < now() - interval '2 days';
  delete from public.pending_actions where created_at < now() - interval '30 days';
  delete from private.sessions where expires_at < now();
  update public.conversations v set last_message_preview = '', state = '{}' from public.clinics c
   where v.clinic_id = c.id and v.last_message_at < now() - make_interval(days => c.retention_days) and v.last_message_preview <> '';
  return jsonb_build_object('messages', m, 'webhook_events', w);
end $$;

-- ───────────────────────── Dashboard ─────────────────────────
create function public.dashboard_stats(p_clinic uuid) returns jsonb language sql stable set search_path = '' as $$
  with c as (select timezone tz, (now() at time zone timezone)::date today from public.clinics where id = p_clinic),
  ap as (select a.*, (a.starts_at at time zone c.tz)::date as day, (a.created_at at time zone c.tz)::date as made from public.appointments a, c where a.clinic_id = p_clinic),
  conv as (select v.id, v.patient_id, v.channel, v.created_at, v.status, v.ai_paused from public.conversations v
           where v.clinic_id = p_clinic and v.last_inbound_at > now() - interval '30 days'),
  booked as (select count(*) n from conv where exists (
      select 1 from ap where ap.patient_id = conv.patient_id and ap.source = case conv.channel when 'whatsapp' then 'whatsapp_ai' else 'simulator' end
        and ap.created_at > now() - interval '30 days'))
  select jsonb_build_object(
    'total', (select count(*) from ap),
    'today', (select count(*) from ap, c where ap.day = c.today and ap.status <> 'cancelled'),
    'upcoming', (select count(*) from ap where ap.starts_at > now() and ap.status = 'confirmed'),
    'cancelled', (select count(*) from ap where ap.status = 'cancelled'),
    'enquiries', (select count(*) from conv),
    'ai_handled', (select count(*) from ap where ap.source in ('whatsapp_ai','simulator')),
    'needs_human', (select count(*) from public.conversations v where v.clinic_id = p_clinic and v.status = 'needs_human'),
    'booked_conversations', (select n from booked),
    'daily', (select jsonb_agg(jsonb_build_object('day', d::date,
        'ai', (select count(*) from ap where ap.made = d::date and ap.source in ('whatsapp_ai','simulator')),
        'staff', (select count(*) from ap where ap.made = d::date and ap.source = 'dashboard')) order by d)
      from c, generate_series(c.today - 13, c.today, interval '1 day') d))
$$;
