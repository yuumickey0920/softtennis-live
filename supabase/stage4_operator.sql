-- Stage 4: サービス運営者(プラットフォーム管理者)コンソール
alter table public.organizations add column if not exists suspended boolean not null default false;
alter table public.tournaments add column if not exists suspended boolean not null default false;

create or replace function public.is_org_member(org text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.organization_members m join public.organizations o on o.id = m.org_id
    where m.org_id = org and m.user_id = auth.uid() and not o.suspended)
$$;
create or replace function public.can_edit_tournament(tid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tournaments t
    join public.organization_members m on m.org_id = t.org_id
    join public.organizations o on o.id = t.org_id
    where t.id = tid and m.user_id = auth.uid() and not t.suspended and not o.suspended)
$$;
create or replace function public.is_published(tid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tournaments t join public.organizations o on o.id = t.org_id
    where t.id = tid and t.published and not t.archived and not t.suspended and not o.suspended)
$$;
drop policy if exists t_public_select on public.tournaments;
create policy t_public_select on public.tournaments for select
  using (published and not archived and not suspended and public.is_published(id));

create table if not exists public.platform_admin (
  id int primary key check (id = 1), pass_hash text not null,
  fail_count int not null default 0, locked_until timestamptz);
alter table public.platform_admin enable row level security;
create table if not exists public.operator_log (
  id bigserial primary key, at timestamptz not null default now(), action text not null, target text, detail text);
alter table public.operator_log enable row level security;
create table if not exists public.platform_notices (
  id text primary key default public.short_id(), kind text not null default 'info',
  title text not null default '', body text not null default '', active boolean not null default true,
  created_at timestamptz not null default now());
alter table public.platform_notices enable row level security;
drop policy if exists pn_public_select on public.platform_notices;
create policy pn_public_select on public.platform_notices for select to anon, authenticated using (active);

create or replace function public.account_suspended() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.organization_members m join public.organizations o on o.id = m.org_id
    where m.user_id = auth.uid() and o.suspended)
$$;
grant execute on function public.account_suspended() to anon, authenticated;

create or replace function public.op_auth(p text) returns text
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare r public.platform_admin%rowtype;
begin
  select * into r from public.platform_admin where id = 1;
  if not found then return 'bad'; end if;
  if r.locked_until is not null and r.locked_until > now() then return 'locked'; end if;
  if r.pass_hash = extensions.crypt(coalesce(p, ''), r.pass_hash) then
    update public.platform_admin set fail_count = 0, locked_until = null where id = 1;
    return 'ok';
  end if;
  update public.platform_admin set fail_count = case when fail_count + 1 >= 5 then 0 else fail_count + 1 end,
    locked_until = case when fail_count + 1 >= 5 then now() + interval '15 minutes' else null end where id = 1;
  return 'bad';
end $$;
revoke all on function public.op_auth(text) from public, anon, authenticated;

create or replace function public.op_log_add(a text, t text, d text) returns void
language sql security definer set search_path = public as $$
  insert into public.operator_log(action, target, detail) values (a, t, d)
$$;
revoke all on function public.op_log_add(text, text, text) from public, anon, authenticated;

create or replace function public.op_login(p text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a text := public.op_auth(p);
begin
  if a <> 'ok' then return jsonb_build_object('ok', false, 'error', a); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.op_overview(p text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a text := public.op_auth(p);
begin
  if a <> 'ok' then return jsonb_build_object('ok', false, 'error', a); end if;
  return jsonb_build_object('ok', true,
    'stats', jsonb_build_object(
      'orgs', (select count(*) from organizations),
      'tournaments', (select count(*) from tournaments),
      'published', (select count(*) from tournaments where published and not archived and not suspended),
      'entries', (select count(*) from entries),
      'matches', (select count(*) from matches),
      'live', (select count(*) from matches where status = 'live')),
    'orgs', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'name', o.name, 'suspended', o.suspended, 'created_at', o.created_at,
        'owner_email', (select u.email from organization_members m join auth.users u on u.id = m.user_id where m.org_id = o.id order by m.user_id limit 1),
        'members', (select count(*) from organization_members m where m.org_id = o.id),
        'tournaments', (select count(*) from tournaments t where t.org_id = o.id)) order by o.created_at desc) from organizations o), '[]'::jsonb),
    'tournaments', coalesce((select jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', t.name, 'org_id', t.org_id, 'org_name', o.name, 'held_on', t.held_on, 'kind', t.kind,
        'published', t.published, 'archived', t.archived, 'suspended', t.suspended,
        'entries', (select count(*) from entries e where e.tournament_id = t.id),
        'matches', (select count(*) from matches x where x.tournament_id = t.id),
        'done', (select count(*) from matches x where x.tournament_id = t.id and x.status = 'done')) order by t.created_at desc)
        from tournaments t join organizations o on o.id = t.org_id), '[]'::jsonb),
    'notices', coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at desc) from platform_notices n), '[]'::jsonb),
    'log', coalesce((select jsonb_agg(to_jsonb(l)) from (select * from operator_log order by id desc limit 100) l), '[]'::jsonb));
end $$;

create or replace function public.op_set_suspended(p text, k text, tid text, v boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a text := public.op_auth(p);
begin
  if a <> 'ok' then return jsonb_build_object('ok', false, 'error', a); end if;
  if k = 'org' then update organizations set suspended = v where id = tid;
  elsif k = 'tournament' then update tournaments set suspended = v where id = tid;
  else return jsonb_build_object('ok', false, 'error', 'kind'); end if;
  perform public.op_log_add(case when v then 'suspend' else 'resume' end, k || ':' || tid, null);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.op_update_tournament(p text, tid text, nm text, pub boolean, arch boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a text := public.op_auth(p);
begin
  if a <> 'ok' then return jsonb_build_object('ok', false, 'error', a); end if;
  update tournaments set name = coalesce(nullif(btrim(nm), ''), name), published = pub, archived = arch where id = tid;
  perform public.op_log_add('update_tournament', tid, nm);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.op_matches(p text, tid text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a text := public.op_auth(p);
begin
  if a <> 'ok' then return jsonb_build_object('ok', false, 'error', a); end if;
  return jsonb_build_object('ok', true, 'matches', coalesce((select jsonb_agg(jsonb_build_object(
    'id', m.id, 'status', m.status, 'draw', m.draw, 'round_label', m.round_label, 'parent_id', m.parent_id,
    'a', (select e.name from entries e where e.id = m.entry_a), 'b', (select e.name from entries e where e.id = m.entry_b),
    'games_a', m.games_a, 'games_b', m.games_b) order by m.order_no nulls last, m.round_no, m.slot)
    from matches m where m.tournament_id = tid), '[]'::jsonb),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name)) from entries e where e.tournament_id = tid), '[]'::jsonb));
end $$;

create or replace function public.op_reset_match(p text, mid text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a text := public.op_auth(p);
begin
  if a <> 'ok' then return jsonb_build_object('ok', false, 'error', a); end if;
  update matches set status = 'wait', games = '[]', score_log = '[]', warnings = '[]', timeouts = '[]',
    games_a = 0, games_b = 0, points_a = 0, points_b = 0, winner_entry_id = null, winner_no = null,
    finish_reason = null, started_at = null, ended_at = null, sign_confirmed = false where id = mid;
  perform public.op_log_add('reset_match', mid, null);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.op_reset_passcode(p text, tid text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a text := public.op_auth(p);
begin
  if a <> 'ok' then return jsonb_build_object('ok', false, 'error', a); end if;
  insert into tournament_secrets(tournament_id, admin_passcode) values (tid, '1234')
    on conflict (tournament_id) do update set admin_passcode = '1234';
  perform public.op_log_add('reset_passcode', tid, null);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.op_delete(p text, k text, tid text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a text := public.op_auth(p); ids text[];
begin
  if a <> 'ok' then return jsonb_build_object('ok', false, 'error', a); end if;
  if k = 'org' then select coalesce(array_agg(id), '{}') into ids from tournaments where org_id = tid;
  elsif k = 'tournament' then ids := array[tid];
  elsif k = 'match' then
    delete from matches where parent_id = tid; delete from match_submissions where match_id = tid; delete from matches where id = tid;
    perform public.op_log_add('delete_match', tid, null); return jsonb_build_object('ok', true);
  else return jsonb_build_object('ok', false, 'error', 'kind'); end if;
  delete from match_submissions where tournament_id = any(ids);
  delete from matches where tournament_id = any(ids) and parent_id is not null;
  delete from matches where tournament_id = any(ids);
  delete from team_ties where tournament_id = any(ids);
  delete from umpires where tournament_id = any(ids);
  delete from entry_codes where tournament_id = any(ids);
  delete from entries where tournament_id = any(ids);
  delete from tournament_secrets where tournament_id = any(ids);
  delete from tournaments where id = any(ids);
  if k = 'org' then
    delete from organization_members where org_id = tid;
    delete from organizations where id = tid;
  end if;
  perform public.op_log_add('delete_' || k, tid, null);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.op_notice_save(p text, nid text, k text, t text, b text, act boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a text := public.op_auth(p);
begin
  if a <> 'ok' then return jsonb_build_object('ok', false, 'error', a); end if;
  if nid is null or nid = '' then
    insert into platform_notices(kind, title, body, active) values (coalesce(k, 'info'), coalesce(t, ''), coalesce(b, ''), coalesce(act, true));
  else
    update platform_notices set kind = coalesce(k, kind), title = coalesce(t, title), body = coalesce(b, body), active = coalesce(act, active) where id = nid;
  end if;
  perform public.op_log_add('notice_save', nid, t);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.op_notice_delete(p text, nid text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a text := public.op_auth(p);
begin
  if a <> 'ok' then return jsonb_build_object('ok', false, 'error', a); end if;
  delete from platform_notices where id = nid;
  perform public.op_log_add('notice_delete', nid, null);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.op_change_pass(p text, np text) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare a text := public.op_auth(p);
begin
  if a <> 'ok' then return jsonb_build_object('ok', false, 'error', a); end if;
  if length(coalesce(np, '')) < 10 then return jsonb_build_object('ok', false, 'error', 'short'); end if;
  update public.platform_admin set pass_hash = extensions.crypt(np, extensions.gen_salt('bf')) where id = 1;
  perform public.op_log_add('change_pass', null, null);
  return jsonb_build_object('ok', true);
end $$;

do $$ declare f text; begin
  foreach f in array array['op_login(text)','op_overview(text)','op_set_suspended(text,text,text,boolean)',
    'op_update_tournament(text,text,text,boolean,boolean)','op_matches(text,text)','op_reset_match(text,text)',
    'op_reset_passcode(text,text)','op_delete(text,text,text)','op_notice_save(text,text,text,text,text,boolean)',
    'op_notice_delete(text,text)','op_change_pass(text,text)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop; end $$;
