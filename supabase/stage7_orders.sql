-- 第4段階: 「呼び出し中」ステータス / 棄権(R)のメモ / 団体戦オーダー票(チーム代表者のスマホ提出・進行表への自動反映)
-- 追加のみ。既存データ・既存RLSは変更しません(matches の status 制約に calling を足し、finish_note 列を足します)。

alter table public.matches drop constraint if exists matches_status_check;
alter table public.matches add constraint matches_status_check check (status in ('wait','calling','live','review','done'));
alter table public.matches add column if not exists finish_note text not null default '';

-- ゲストのスコア入力(大会コード)で更新してよい列に finish_note を追加
create or replace function public.guest_update_match(tid text, code text, mid text, patch jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a text := public.code_auth(tid, code); k text;
  allowed text[] := array['status','game_format','final_points','first_server','side_pair','games_a','games_b','points_a','points_b',
    'winner_entry_id','finish_reason','input_mode','games','score_log','warnings','timeouts','winner_no','sign_confirmed',
    'start_time','end_time','started_at','ended_at','entry_a','entry_b','chief_umpire','assistant_umpire','line_umpire','umpire_id','pair_a','pair_b','finish_note'];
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

-- ───── オーダー票の提出 ─────
create table if not exists public.order_submissions (
  id             text primary key default public.short_id(),
  tournament_id  text not null references public.tournaments(id) on delete cascade,
  tie_id         text not null references public.matches(id) on delete cascade,
  side           text not null check (side in ('A','B')),
  payload        jsonb not null,
  status         text not null default 'submitted' check (status in ('submitted','returned')),
  submitted_hm   text not null default '',
  submitted_at   timestamptz not null default now(),
  by_admin       boolean not null default false,
  unique (tie_id, side)
);
create index if not exists order_submissions_t_idx on public.order_submissions(tournament_id);
alter table public.order_submissions enable row level security;
-- 運営(大会のメンバー)だけが直接読み書きできる。未ログイン・他チームは一切読めない(提出はRPC経由のみ)。
drop policy if exists orders_member_all on public.order_submissions;
create policy orders_member_all on public.order_submissions for all to authenticated
  using (public.can_edit_tournament(tournament_id)) with check (public.can_edit_tournament(tournament_id));

-- 認証コードの総当たり対策(チームごとに5回失敗で10分ロック)
create table if not exists public.order_attempts (
  entry_id     text primary key references public.entries(id) on delete cascade,
  fail_count   int not null default 0,
  locked_until timestamptz
);
alter table public.order_attempts enable row level security;  -- ポリシーなし = 直接は誰も読めない

-- チーム名+4桁コードの確認。戻り値: 'ok:<entry_id>' / 'bad' / 'locked' / 'closed'
create or replace function public.order_team_auth(p_tid text, p_name text, p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare ok boolean; eid text; nm text; att public.order_attempts%rowtype; good boolean;
begin
  select (t.published and not t.archived and not t.suspended and coalesce((t.settings->>'order_open')::boolean, false))
    into ok from public.tournaments t where t.id = p_tid;
  if not coalesce(ok, false) then return 'closed'; end if;
  nm := regexp_replace(coalesce(p_name, ''), '[\s　]', '', 'g');
  if length(nm) < 1 or length(nm) > 60 then return 'bad'; end if;
  select e.id into eid from public.entries e
    where e.tournament_id = p_tid and not e.withdrawn and regexp_replace(e.name, '[\s　]', '', 'g') = nm limit 1;
  if eid is null then return 'bad'; end if;
  insert into public.order_attempts(entry_id) values (eid) on conflict do nothing;
  select * into att from public.order_attempts where entry_id = eid for update;
  if att.locked_until is not null and att.locked_until > now() then return 'locked'; end if;
  select exists (select 1 from public.entry_codes c where c.entry_id = eid and c.code = trim(coalesce(p_code, ''))) into good;
  if not good then
    update public.order_attempts set fail_count = case when fail_count + 1 >= 5 then 0 else fail_count + 1 end,
      locked_until = case when fail_count + 1 >= 5 then now() + interval '10 minutes' else locked_until end where entry_id = eid;
    return 'bad';
  end if;
  update public.order_attempts set fail_count = 0, locked_until = null where entry_id = eid;
  return 'ok:' || eid;
end $$;

-- 提出内容を進行表(個別試合)へ反映する(内部用)
create or replace function public.order_reflect_i(p_tie text) returns void
language plpgsql security definer set search_path = public as $$
declare tie public.matches%rowtype; t public.tournaments%rowtype; fmt text; n int; i int; kind text; labels text[] := '{}'; cd int := 0; cs int := 0;
  opt int[]; sa public.order_submissions%rowtype; sb public.order_submissions%rowtype; fa boolean; fb boolean;
  na text; nb text; pa jsonb; pb jsonb; ex public.matches%rowtype; nmA text; nmB text; wanted boolean; created int := 0; had int;
  oa jsonb := '[]'::jsonb; ob jsonb := '[]'::jsonb; slA jsonb; slB jsonb; ords_a jsonb; ords_b jsonb;
begin
  select * into tie from public.matches where id = p_tie and parent_id is null;
  if not found then return; end if;
  select * into t from public.tournaments where id = tie.tournament_id;
  fmt := upper(coalesce(t.settings->>'team_format', ''));
  if fmt !~ '^[DS]{1,9}$' then
    n := coalesce((t.settings->>'team_rubbers')::int, 3);
    fmt := case n when 3 then 'DSD' when 4 then 'DSDS' when 5 then 'DSDSD' else repeat('D', greatest(1, least(n, 9))) end;
  end if;
  n := length(fmt);
  select coalesce(array_agg(x::int), '{}') into opt from jsonb_array_elements_text(coalesce(t.settings->'order_optional', '[]'::jsonb)) x;
  select * into sa from public.order_submissions where tie_id = p_tie and side = 'A';
  select * into sb from public.order_submissions where tie_id = p_tie and side = 'B';
  fa := sa.id is not null; fb := sb.id is not null;
  select name into nmA from public.entries where id = tie.entry_a;
  select name into nmB from public.entries where id = tie.entry_b;
  select count(*) into had from public.matches where parent_id = p_tie;
  for i in 1..n loop
    kind := substr(fmt, i, 1);
    if kind = 'D' then cd := cd + 1; labels := labels || ('D' || cd); else cs := cs + 1; labels := labels || ('S' || cs); end if;
  end loop;
  for i in 1..n loop
    slA := case when fa then sa.payload->'slots'->(i-1) else null end;
    slB := case when fb then sb.payload->'slots'->(i-1) else null end;
    pa := null; pb := null;
    if slA is not null and exists (select 1 from jsonb_array_elements_text(slA->'names') x where btrim(x) <> '') then
      pa := jsonb_build_object('pair', (select string_agg(btrim(x), '・') from jsonb_array_elements_text(slA->'names') x where btrim(x) <> ''),
        'players', (select jsonb_agg(btrim(x)) from jsonb_array_elements_text(slA->'names') x where btrim(x) <> ''),
        'kana', coalesce(slA->'kana', '[]'::jsonb), 'affiliation', coalesce(nmA, ''));
    end if;
    if slB is not null and exists (select 1 from jsonb_array_elements_text(slB->'names') x where btrim(x) <> '') then
      pb := jsonb_build_object('pair', (select string_agg(btrim(x), '・') from jsonb_array_elements_text(slB->'names') x where btrim(x) <> ''),
        'players', (select jsonb_agg(btrim(x)) from jsonb_array_elements_text(slB->'names') x where btrim(x) <> ''),
        'kana', coalesce(slB->'kana', '[]'::jsonb), 'affiliation', coalesce(nmB, ''));
    end if;
    oa := oa || jsonb_build_array(coalesce(slA->'names', '["",""]'::jsonb));
    ob := ob || jsonb_build_array(coalesce(slB->'names', '["",""]'::jsonb));
    wanted := pa is not null or pb is not null or ((fa or fb) and not (i = any(opt)));
    select * into ex from public.matches where parent_id = p_tie and rubber_no = i limit 1;
    if not wanted then
      if ex.id is not null and ex.status in ('wait','calling') then delete from public.matches where id = ex.id; end if;
      continue;
    end if;
    if ex.id is not null then
      if ex.status in ('wait','calling') then update public.matches set pair_a = pa, pair_b = pb, updated_at = now() where id = ex.id; end if;
    else
      created := created + 1;
      insert into public.matches(tournament_id, round_no, slot, round_label, category, draw, kind, parent_id, rubber_no, entry_a, entry_b,
        game_format, final_points, venue_id, court_no, day_no, order_no, pair_a, pair_b)
      values (tie.tournament_id, tie.round_no, i - 1, btrim(tie.round_label || ' ' || labels[i]), tie.category, tie.draw, tie.kind, p_tie, i, tie.entry_a, tie.entry_b,
        tie.game_format, tie.final_points, tie.venue_id, tie.court_no, tie.day_no, case when tie.order_no is null then null else tie.order_no + i - 1 end, pa, pb);
    end if;
  end loop;
  if created > 0 and had = 0 and tie.court_no is not null and tie.order_no is not null then
    update public.matches set order_no = order_no + created
      where tournament_id = tie.tournament_id and parent_id is null and id <> p_tie and venue_id is not distinct from tie.venue_id
        and court_no = tie.court_no and order_no > tie.order_no;
  end if;
  update public.matches set orders = jsonb_build_object('A', oa, 'B', ob), updated_at = now() where id = p_tie;
end $$;
revoke all on function public.order_reflect_i(text) from public, anon, authenticated;

-- 運営用: 代理入力・修正・差し戻し後の反映
create or replace function public.order_admin_save(p_tie text, p_side text, p_payload jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare tid text;
begin
  select tournament_id into tid from public.matches where id = p_tie and parent_id is null;
  if tid is null or not public.can_edit_tournament(tid) then raise exception '権限がありません'; end if;
  if p_side not in ('A','B') then raise exception 'side'; end if;
  if exists (select 1 from public.matches where parent_id = p_tie and status not in ('wait','calling')) then raise exception 'この対戦の試合がすでに始まっています'; end if;
  insert into public.order_submissions(tournament_id, tie_id, side, payload, status, submitted_hm, submitted_at, by_admin)
  values (tid, p_tie, p_side, p_payload, 'submitted', to_char(now() at time zone 'Asia/Tokyo', 'HH24:MI'), now(), true)
  on conflict (tie_id, side) do update set payload = excluded.payload, status = 'submitted', submitted_hm = excluded.submitted_hm,
    submitted_at = now(), by_admin = true;
  perform public.order_reflect_i(p_tie);
end $$;
revoke all on function public.order_admin_save(text, text, jsonb) from public, anon;
grant execute on function public.order_admin_save(text, text, jsonb) to authenticated;

-- チーム代表者: 自チームの対戦一覧(相手の提出内容は返さない)
create or replace function public.order_team_list(p_tid text, p_name text, p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a text := public.order_team_auth(p_tid, p_name, p_code); eid text; ename text; tno int; ties jsonb;
begin
  if a not like 'ok:%' then return jsonb_build_object('ok', false, 'error', a); end if;
  eid := substr(a, 4);
  select e.name, r.rn into ename, tno from public.entries e
    join (select id, row_number() over (order by created_at, id) rn from public.entries where tournament_id = p_tid) r on r.id = e.id where e.id = eid;
  select coalesce(jsonb_agg(jsonb_build_object(
    'tie_id', m.id, 'round_label', m.round_label, 'draw', m.draw, 'category', m.category, 'court_no', m.court_no, 'order_no', m.order_no,
    'side', case when m.entry_a = eid then 'A' else 'B' end,
    'opponent', (select name from public.entries where id = case when m.entry_a = eid then m.entry_b else m.entry_a end),
    'status', coalesce(own.status, 'none'), 'own', own.payload, 'own_hm', coalesce(own.submitted_hm, ''),
    'opponent_submitted', coalesce(opp.status = 'submitted', false)
  ) order by m.round_no, m.order_no), '[]'::jsonb) into ties
  from public.matches m
  left join public.order_submissions own on own.tie_id = m.id and own.side = case when m.entry_a = eid then 'A' else 'B' end
  left join public.order_submissions opp on opp.tie_id = m.id and opp.side = case when m.entry_a = eid then 'B' else 'A' end
  where m.tournament_id = p_tid and m.parent_id is null and not m.bye and m.entry_a is not null and m.entry_b is not null
    and (m.entry_a = eid or m.entry_b = eid);
  return jsonb_build_object('ok', true, 'team_id', eid, 'team_name', ename, 'team_no', tno, 'ties', ties);
end $$;

-- チーム代表者: オーダー提出(提出時刻を自動記録 → 進行表へ反映)
create or replace function public.order_team_submit(p_tid text, p_tie text, p_name text, p_code text, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a text := public.order_team_auth(p_tid, p_name, p_code); eid text; tie public.matches%rowtype; sd text; cur public.order_submissions%rowtype; hm text;
begin
  if a not like 'ok:%' then return jsonb_build_object('ok', false, 'error', a); end if;
  eid := substr(a, 4);
  select * into tie from public.matches where id = p_tie and tournament_id = p_tid and parent_id is null;
  if not found or (tie.entry_a is distinct from eid and tie.entry_b is distinct from eid) then return jsonb_build_object('ok', false, 'error', 'notfound'); end if;
  sd := case when tie.entry_a = eid then 'A' else 'B' end;
  if tie.status = 'done' or exists (select 1 from public.matches where parent_id = p_tie and status not in ('wait','calling')) then
    return jsonb_build_object('ok', false, 'error', 'started'); end if;
  select * into cur from public.order_submissions where tie_id = p_tie and side = sd;
  if cur.id is not null and cur.status = 'submitted' then return jsonb_build_object('ok', false, 'error', 'already'); end if;
  if p_payload is null or jsonb_typeof(p_payload->'slots') <> 'array' or jsonb_array_length(p_payload->'slots') > 9
     or length(p_payload::text) > 8000 then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
  hm := to_char(now() at time zone 'Asia/Tokyo', 'HH24:MI');
  insert into public.order_submissions(tournament_id, tie_id, side, payload, status, submitted_hm, submitted_at, by_admin)
  values (p_tid, p_tie, sd, p_payload, 'submitted', hm, now(), false)
  on conflict (tie_id, side) do update set payload = excluded.payload, status = 'submitted', submitted_hm = hm, submitted_at = now(), by_admin = false;
  perform public.order_reflect_i(p_tie);
  return jsonb_build_object('ok', true, 'submitted_hm', hm);
end $$;

revoke all on function public.order_team_auth(text, text, text) from public, anon, authenticated;
revoke all on function public.order_team_list(text, text, text) from public;
revoke all on function public.order_team_submit(text, text, text, text, jsonb) from public;
grant execute on function public.order_team_list(text, text, text) to anon, authenticated;
grant execute on function public.order_team_submit(text, text, text, text, jsonb) to anon, authenticated;

-- 閲覧画面へ即時反映(Realtime)は matches の既存の購読で届く(order_submissions は非公開のため購読させない)
