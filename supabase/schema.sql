-- スグライブ (SuguLive) Supabase スキーマ  — 第1段階
-- Supabase の SQL Editor にそのまま貼り付けて実行できます（何度実行しても安全なように書いています）。
-- 参加費徴収・決済に関するテーブルは含みません。

create extension if not exists pgcrypto;

-- ========== ヘルパー ==========
create or replace function public.short_id() returns text
language sql volatile as $$
  select substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)
$$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ========== テーブル ==========
-- 連盟・主催者
create table if not exists public.organizations (
  id          text primary key default public.short_id(),
  name        text not null check (char_length(name) between 1 and 80),
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 連盟とユーザーの関係（編集権限の単位）
create table if not exists public.organization_members (
  org_id     text not null references public.organizations(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  role       text not null default 'owner' check (role in ('owner','staff')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index if not exists organization_members_user_idx on public.organization_members(user_id);

-- 大会
create table if not exists public.tournaments (
  id          text primary key default public.short_id(),
  org_id      text not null references public.organizations(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 100),
  held_on     date,
  kind        text not null default 'individual' check (kind in ('individual','team')),
  game_format int  not null default 7 check (game_format in (3,5,7,9)),
  court_count int  not null default 1 check (court_count between 1 and 200),
  venues      jsonb not null default '[]'::jsonb,   -- [{id,name,courts}]
  published   boolean not null default false,       -- ゲストサイト公開スイッチ
  archived    boolean not null default false,
  settings    jsonb not null default '{"two_step":true,"self_check_in":false,"schedule_pattern":"standard"}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists tournaments_org_idx on public.tournaments(org_id);

-- 大会ごとの非公開設定（操作画面パスコード）。ゲストには絶対に見えない。
create table if not exists public.tournament_secrets (
  tournament_id  text primary key references public.tournaments(id) on delete cascade,
  admin_passcode text not null default '1234' check (char_length(admin_passcode) between 4 and 12),
  updated_at     timestamptz not null default now()
);

-- 審判・スタッフ
create table if not exists public.umpires (
  id            text primary key default public.short_id(),
  tournament_id text not null references public.tournaments(id) on delete cascade,
  name          text not null,
  affiliation   text not null default '',
  role          text not null default 'umpire',
  created_at    timestamptz not null default now()
);
create index if not exists umpires_t_idx on public.umpires(tournament_id);

-- エントリー（選手・ペア・チーム）
create table if not exists public.entries (
  id             text primary key default public.short_id(),
  tournament_id  text not null references public.tournaments(id) on delete cascade,
  seed           int,
  name           text not null,
  affiliation    text not null default '',
  players        jsonb not null default '[]'::jsonb,
  checked_in     boolean not null default false,
  checked_in_at  timestamptz,
  withdrawn      boolean not null default false,
  created_at     timestamptz not null default now()
);
create index if not exists entries_t_idx on public.entries(tournament_id);

-- 試合
create table if not exists public.matches (
  id               text primary key default public.short_id(),
  tournament_id    text not null references public.tournaments(id) on delete cascade,
  round_no         int  not null default 1,
  slot             int  not null default 0,
  round_label      text not null default '',
  venue_id         text,
  court_no         int,
  order_no         int,
  day_no           int  not null default 1,
  entry_a          text references public.entries(id) on delete set null,
  entry_b          text references public.entries(id) on delete set null,
  umpire_id        text references public.umpires(id) on delete set null,
  status           text not null default 'wait' check (status in ('wait','live','review','done')),
  game_format      int  not null default 7 check (game_format in (3,5,7,9)),
  final_points     int  not null default 7,
  games_a          int  not null default 0,
  games_b          int  not null default 0,
  points_a         int  not null default 0,
  points_b         int  not null default 0,
  winner_entry_id  text references public.entries(id) on delete set null,
  finish_reason    text not null default 'normal' check (finish_reason in ('normal','def','ret','wo','dq')),
  input_mode       text not null default 'umpire' check (input_mode in ('umpire','hq')),
  games            jsonb not null default '[]'::jsonb,
  score_log        jsonb not null default '[]'::jsonb,
  started_at       timestamptz,
  ended_at         timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists matches_t_idx on public.matches(tournament_id);

-- 団体戦の対戦（ティー）
create table if not exists public.team_ties (
  id             text primary key default public.short_id(),
  tournament_id  text not null references public.tournaments(id) on delete cascade,
  round_no       int  not null default 1,
  slot           int  not null default 0,
  team_a         text references public.entries(id) on delete set null,
  team_b         text references public.entries(id) on delete set null,
  status         text not null default 'wait' check (status in ('wait','live','review','done')),
  winner_team    text references public.entries(id) on delete set null,
  rubbers        jsonb not null default '[]'::jsonb,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists team_ties_t_idx on public.team_ties(tournament_id);

-- updated_at 自動更新
do $$
declare t text;
begin
  foreach t in array array['organizations','tournaments','matches','team_ties','tournament_secrets'] loop
    execute format('drop trigger if exists trg_touch on public.%I', t);
    execute format('create trigger trg_touch before update on public.%I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- ========== 権限判定関数（RLS から呼ぶ。security definer で再帰を避ける） ==========
create or replace function public.is_org_member(org text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.organization_members m where m.org_id = org and m.user_id = auth.uid())
$$;

create or replace function public.can_edit_tournament(tid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.tournaments t
    join public.organization_members m on m.org_id = t.org_id
    where t.id = tid and m.user_id = auth.uid()
  )
$$;

create or replace function public.is_published(tid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tournaments t where t.id = tid and t.published and not t.archived)
$$;

-- 大会作成時に既定パスコード(1234)を自動作成
create or replace function public.create_default_secret() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.tournament_secrets(tournament_id) values (new.id) on conflict do nothing;
  return new;
end $$;
drop trigger if exists trg_default_secret on public.tournaments;
create trigger trg_default_secret after insert on public.tournaments
  for each row execute function public.create_default_secret();

-- 連盟アカウント作成（サインアップ直後に呼ぶ。既に所属があればそれを返す）
create or replace function public.create_organization(org_name text) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); oid text;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  select org_id into oid from public.organization_members where user_id = uid limit 1;
  if oid is not null then return oid; end if;
  insert into public.organizations(name, created_by)
    values (left(coalesce(nullif(trim(org_name), ''), '無題の連盟'), 80), uid)
    returning id into oid;
  insert into public.organization_members(org_id, user_id, role) values (oid, uid, 'owner');
  return oid;
end $$;

-- 選手のスマホ自己受付（公開中かつ自己受付ONの大会のみ。他の列は変更できない）
create or replace function public.self_check_in(p_entry_id text) returns boolean
language plpgsql security definer set search_path = public as $$
declare tid text; ok boolean;
begin
  select e.tournament_id into tid from public.entries e where e.id = p_entry_id;
  if tid is null then return false; end if;
  select (t.published and not t.archived and coalesce((t.settings->>'self_check_in')::boolean, false))
    into ok from public.tournaments t where t.id = tid;
  if not coalesce(ok, false) then return false; end if;
  update public.entries set checked_in = true, checked_in_at = now() where id = p_entry_id;
  return true;
end $$;

-- 関数の実行権限
revoke all on function public.create_organization(text) from public, anon;
grant execute on function public.create_organization(text) to authenticated;
grant execute on function public.self_check_in(text) to anon, authenticated;
grant execute on function public.is_org_member(text), public.can_edit_tournament(text), public.is_published(text) to anon, authenticated;

-- ========== RLS ==========
alter table public.organizations        enable row level security;
alter table public.organization_members enable row level security;
alter table public.tournaments          enable row level security;
alter table public.tournament_secrets   enable row level security;
alter table public.umpires              enable row level security;
alter table public.entries              enable row level security;
alter table public.matches              enable row level security;
alter table public.team_ties            enable row level security;

-- organizations: 自分が所属する連盟のみ参照・更新（作成は create_organization 関数経由）
drop policy if exists org_select on public.organizations;
create policy org_select on public.organizations for select to authenticated
  using (public.is_org_member(id));
drop policy if exists org_update on public.organizations;
create policy org_update on public.organizations for update to authenticated
  using (public.is_org_member(id)) with check (public.is_org_member(id));

-- organization_members: 自分の所属行のみ参照
drop policy if exists member_select on public.organization_members;
create policy member_select on public.organization_members for select to authenticated
  using (user_id = auth.uid());

-- tournaments: 連盟メンバーは自連盟の大会を全操作 / ゲストは「公開中かつ未アーカイブ」のみ参照
drop policy if exists t_member_all on public.tournaments;
create policy t_member_all on public.tournaments for all to authenticated
  using (public.is_org_member(org_id)) with check (public.is_org_member(org_id));
drop policy if exists t_public_select on public.tournaments;
create policy t_public_select on public.tournaments for select to anon, authenticated
  using (published and not archived);

-- tournament_secrets: 連盟メンバーのみ（ゲストは一切不可）
drop policy if exists sec_member_all on public.tournament_secrets;
create policy sec_member_all on public.tournament_secrets for all to authenticated
  using (public.can_edit_tournament(tournament_id)) with check (public.can_edit_tournament(tournament_id));

-- 子テーブル共通: メンバーは編集可 / ゲストは公開中の大会の分のみ参照
do $$
declare t text;
begin
  foreach t in array array['umpires','entries','matches','team_ties'] loop
    execute format('drop policy if exists %I on public.%I', t||'_member_all', t);
    execute format($p$create policy %I on public.%I for all to authenticated
      using (public.can_edit_tournament(tournament_id)) with check (public.can_edit_tournament(tournament_id))$p$,
      t||'_member_all', t);
    execute format('drop policy if exists %I on public.%I', t||'_public_select', t);
    execute format($p$create policy %I on public.%I for select to anon, authenticated
      using (public.is_published(tournament_id))$p$, t||'_public_select', t);
  end loop;
end $$;

-- ========== Realtime ==========
do $$
declare t text;
begin
  foreach t in array array['tournaments','matches','entries','team_ties'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ========== 権限の絞り込み ==========
alter function public.short_id() set search_path = public;
alter function public.touch_updated_at() set search_path = public;
revoke execute on function public.create_default_secret() from public, anon, authenticated;
