-- Stage 5: 大会コード(=大会の合言葉)でゲストがスコア入力できるようにする
create table if not exists public.code_attempts (
  tournament_id text primary key, fail_count int not null default 0, locked_until timestamptz);
alter table public.code_attempts enable row level security;

-- 内部: 大会コードの検証(5回失敗で10分ロック)。ok / bad / locked / closed を返す
create or replace function public.code_auth(tid text, code text) returns text
language plpgsql security definer set search_path = public as $$
declare r public.code_attempts%rowtype; real text;
begin
  if not exists (select 1 from public.tournaments t join public.organizations o on o.id = t.org_id
    where t.id = tid and t.published and not t.archived and not t.suspended and not o.suspended) then return 'closed'; end if;
  select * into r from public.code_attempts where tournament_id = tid;
  if found and r.locked_until is not null and r.locked_until > now() then return 'locked'; end if;
  select coalesce((select admin_passcode from public.tournament_secrets where tournament_id = tid), '1234') into real;
  if real = coalesce(code, '') then
    delete from public.code_attempts where tournament_id = tid;
    return 'ok';
  end if;
  insert into public.code_attempts(tournament_id, fail_count) values (tid, 1)
    on conflict (tournament_id) do update set
      fail_count = case when code_attempts.fail_count + 1 >= 5 then 0 else code_attempts.fail_count + 1 end,
      locked_until = case when code_attempts.fail_count + 1 >= 5 then now() + interval '10 minutes' else null end;
  return 'bad';
end $$;
revoke all on function public.code_auth(text, text) from public, anon, authenticated;

create or replace function public.guest_check_code(tid text, code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a text := public.code_auth(tid, code);
begin
  if a <> 'ok' then return jsonb_build_object('ok', false, 'error', a); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.guest_update_match(tid text, code text, mid text, patch jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a text := public.code_auth(tid, code); k text;
  allowed text[] := array['status','game_format','final_points','first_server','side_pair','games_a','games_b','points_a','points_b',
    'winner_entry_id','finish_reason','input_mode','games','score_log','warnings','timeouts','winner_no','sign_confirmed',
    'start_time','end_time','started_at','ended_at','entry_a','entry_b','chief_umpire','assistant_umpire','line_umpire','umpire_id','pair_a','pair_b'];
begin
  if a <> 'ok' then return jsonb_build_object('ok', false, 'error', a); end if;
  if not exists (select 1 from public.matches where id = mid and tournament_id = tid) then
    return jsonb_build_object('ok', false, 'error', 'nomatch'); end if;
  for k in select jsonb_object_keys(patch) loop
    if k = any(allowed) then
      execute format('update public.matches set %1$I = (jsonb_populate_record(null::public.matches, $1)).%1$I where id = $2 and tournament_id = $3', k)
        using patch, mid, tid;
    end if;
  end loop;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.guest_check_code(text, text) from public;
revoke all on function public.guest_update_match(text, text, text, jsonb) from public;
grant execute on function public.guest_check_code(text, text) to anon, authenticated;
grant execute on function public.guest_update_match(text, text, text, jsonb) to anon, authenticated;
