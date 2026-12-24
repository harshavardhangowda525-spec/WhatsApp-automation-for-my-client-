-- Row Level Security. Staff read their own clinic; owners/admins edit configuration.
-- Appointments, messages and queues are written only by the server (service role), so every
-- change goes through the validated booking functions.

create function private.has_role(p_clinic uuid, p_roles text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.clinic_users where clinic_id = p_clinic and user_id = (select auth.uid()) and role = any (p_roles))
$$;
create function private.my_clinics() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select clinic_id from public.clinic_users where user_id = (select auth.uid())
$$;

-- Start from nothing, then grant exactly what is needed.
revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

grant usage on schema private to authenticated, service_role;
grant execute on function private.has_role(uuid, text[]), private.my_clinics() to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
grant execute on all functions in schema private to service_role;

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;

  -- Readable by any member of the clinic.
  foreach t in array array['ai_settings','clinic_users','clinic_hours','doctors','services','doctor_services','doctor_schedules','blocked_slots',
                           'knowledge_base','patients','appointments','conversations','messages','escalation_requests','message_templates'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy member_read on public.%I for select to authenticated using (clinic_id in (select private.my_clinics()))', t);
  end loop;

  -- Operational logs: owners and admins.
  foreach t in array array['audit_logs','notification_jobs'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy admin_read on public.%I for select to authenticated using (private.has_role(clinic_id, array[''owner'',''admin'']))', t);
  end loop;

  -- Configuration: owners and admins may edit.
  foreach t in array array['ai_settings','clinic_hours','doctors','services','doctor_services','doctor_schedules','knowledge_base'] loop
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy admin_insert on public.%I for insert to authenticated with check (private.has_role(clinic_id, array[''owner'',''admin'']))', t);
    execute format('create policy admin_update on public.%I for update to authenticated using (private.has_role(clinic_id, array[''owner'',''admin''])) with check (private.has_role(clinic_id, array[''owner'',''admin'']))', t);
    execute format('create policy admin_delete on public.%I for delete to authenticated using (private.has_role(clinic_id, array[''owner'',''admin'']))', t);
  end loop;
end $$;

grant select, update on public.clinics to authenticated;
create policy member_read on public.clinics for select to authenticated using (id in (select private.my_clinics()));
create policy admin_update on public.clinics for update to authenticated
  using (private.has_role(id, array['owner','admin'])) with check (private.has_role(id, array['owner','admin']));

-- Receptionists manage blocked time too.
grant insert, delete on public.blocked_slots to authenticated;
create policy member_insert on public.blocked_slots for insert to authenticated
  with check (clinic_id in (select private.my_clinics()) and created_by = (select auth.uid()));
create policy member_delete on public.blocked_slots for delete to authenticated using (clinic_id in (select private.my_clinics()));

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
    values (cid, case when auth.uid() is null then 'system' else 'staff' end, auth.uid(),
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

-- Live dashboard updates (RLS applies to realtime subscribers).
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.appointments, public.conversations, public.messages, public.escalation_requests;
  end if;
end $$;
