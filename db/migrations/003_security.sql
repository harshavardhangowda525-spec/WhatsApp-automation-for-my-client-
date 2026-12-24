-- Row Level Security. Staff read their own clinic; owners/admins edit configuration.
-- Appointments, messages and queues are written only by the server (database owner), so every
-- change goes through the validated booking functions.

-- The dashboard runs a staff member's queries as this role, with their ID set for the
-- transaction. It cannot log in, owns nothing, and sees only what the policies allow.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'app_staff') then create role app_staff nologin; end if;
  execute format('grant app_staff to %I', current_user);
end $$;
create function private.uid() returns uuid language sql stable set search_path = '' as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;

create function private.has_role(p_clinic uuid, p_roles text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.clinic_users where clinic_id = p_clinic and user_id = (select private.uid()) and role = any (p_roles))
$$;
create function private.my_clinics() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select clinic_id from public.clinic_users where user_id = (select private.uid())
$$;

-- Start from nothing, then grant exactly what is needed.
revoke all on all tables in schema public from app_staff;
revoke execute on all functions in schema public from public, app_staff;
revoke execute on all functions in schema private from public, app_staff;
alter default privileges in schema public revoke all on tables from app_staff;
alter default privileges in schema public revoke execute on functions from public, app_staff;

grant usage on schema private to app_staff;
grant usage on schema public to app_staff;
grant execute on function private.uid(), private.has_role(uuid, text[]), private.my_clinics() to app_staff;

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;

  -- Readable by any member of the clinic.
  foreach t in array array['ai_settings','clinic_users','clinic_hours','doctors','services','doctor_services','doctor_schedules','blocked_slots',
                           'knowledge_base','patients','appointments','conversations','messages','escalation_requests','message_templates'] loop
    execute format('grant select on public.%I to app_staff', t);
    execute format('create policy member_read on public.%I for select to app_staff using (clinic_id in (select private.my_clinics()))', t);
  end loop;

  -- Operational logs: owners and admins.
  foreach t in array array['audit_logs','notification_jobs'] loop
    execute format('grant select on public.%I to app_staff', t);
    execute format('create policy admin_read on public.%I for select to app_staff using (private.has_role(clinic_id, array[''owner'',''admin'']))', t);
  end loop;

  -- Configuration: owners and admins may edit.
  foreach t in array array['ai_settings','clinic_hours','doctors','services','doctor_services','doctor_schedules','knowledge_base'] loop
    execute format('grant insert, update, delete on public.%I to app_staff', t);
    execute format('create policy admin_insert on public.%I for insert to app_staff with check (private.has_role(clinic_id, array[''owner'',''admin'']))', t);
    execute format('create policy admin_update on public.%I for update to app_staff using (private.has_role(clinic_id, array[''owner'',''admin''])) with check (private.has_role(clinic_id, array[''owner'',''admin'']))', t);
    execute format('create policy admin_delete on public.%I for delete to app_staff using (private.has_role(clinic_id, array[''owner'',''admin'']))', t);
  end loop;
end $$;

grant select, update on public.clinics to app_staff;
create policy member_read on public.clinics for select to app_staff using (id in (select private.my_clinics()));
create policy admin_update on public.clinics for update to app_staff
  using (private.has_role(id, array['owner','admin'])) with check (private.has_role(id, array['owner','admin']));

-- Receptionists manage blocked time too.
grant insert, delete on public.blocked_slots to app_staff;
create policy member_insert on public.blocked_slots for insert to app_staff
  with check (clinic_id in (select private.my_clinics()) and created_by = (select private.uid()));
create policy member_delete on public.blocked_slots for delete to app_staff using (clinic_id in (select private.my_clinics()));

-- integration_settings, webhook_events, pending_actions and rate_limits have no policies:
-- they are unreachable from the browser, even for owners.

-- Configuration changes are audited by trigger so no code path can skip it.
create function private.audit_config() returns trigger language plpgsql security definer set search_path = '' as $$
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end); cid uuid; changed text[];
begin
  cid := coalesce(r->>'clinic_id', r->>'id')::uuid;
  if tg_op = 'UPDATE' then
    select array_agg(n.key) into changed from jsonb_each(to_jsonb(new)) n where n.value is distinct from to_jsonb(old)->n.key and n.key <> 'updated_at';
    if changed is null then return null; end if;
  end if;
  if exists (select 1 from public.clinics where id = cid) then
    insert into public.audit_logs (clinic_id, actor_type, actor_id, action, entity, entity_id, detail)
    values (cid, case when private.uid() is null then 'system' else 'staff' end, private.uid(),
            tg_table_name || '.' || lower(tg_op), tg_table_name, coalesce(r->>'id', r->>'doctor_id', r->>'clinic_id'),
            case when changed is null then '{}' else jsonb_build_object('fields', changed) end);
  end if;
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['clinics','ai_settings','clinic_hours','doctors','services','doctor_schedules','blocked_slots','knowledge_base'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit_config()', t);
  end loop;
end $$;

-- One cheap value that changes whenever something a dashboard shows has changed.
create function public.clinic_version(p_clinic uuid) returns text language sql stable set search_path = '' as $$
  select concat_ws('|',
    (select concat(count(*), max(updated_at)) from public.appointments where clinic_id = p_clinic),
    (select concat(count(*), max(last_message_at), sum(unread_count), count(*) filter (where ai_paused), count(*) filter (where status = 'needs_human')) from public.conversations where clinic_id = p_clinic),
    (select concat(count(*), max(created_at)) from public.escalation_requests where clinic_id = p_clinic and status = 'open'),
    (select max(greatest(m.created_at, m.sent_at, m.delivered_at, m.read_at)) from (select * from public.messages where clinic_id = p_clinic order by created_at desc limit 50) m))
$$;
revoke execute on function public.clinic_version(uuid) from public;
