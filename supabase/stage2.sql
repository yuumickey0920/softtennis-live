-- スグライブ 第2段階の追加スキーマ（schema.sql の後に実行。何度実行しても安全）
-- 試合進行・採点票・選手結果送信のための列とテーブル。

-- ========== matches: 採点票・トス・審判・時刻・警告 ==========
alter table public.matches
  add column if not exists category          text    not null default '',            -- 種別(男/女/混合 など)
  add column if not exists first_server      text    check (first_server in ('A','B')), -- 最初にサーブを打つ側
  add column if not exists side_pair         text    check (side_pair in ('A','B')),    -- サイドを選択したペア
  add column if not exists chief_umpire      text    not null default '',            -- 正審
  add column if not exists assistant_umpire  text    not null default '',            -- 副審
  add column if not exists line_umpire       text    not null default '',            -- 線審
  add column if not exists warnings          jsonb   not null default '[]'::jsonb,   -- [{side,card:'Y'|'R',note}]
  add column if not exists timeouts          jsonb   not null default '[]'::jsonb,   -- [{side,note}]
  add column if not exists winner_no         text    not null default '',            -- 勝者No
  add column if not exists sign_confirmed    boolean not null default false,         -- サイン確認
  add column if not exists start_time        text    not null default '',            -- 開始時刻 HH:MM
  add column if not exists end_time          text    not null default '';            -- 終了時刻 HH:MM

-- 入力方式: umpire=審判 / hq=本部 / self=選手送信(運営承認)
alter table public.matches drop constraint if exists matches_input_mode_check;
alter table public.matches add constraint matches_input_mode_check check (input_mode in ('umpire','hq','self'));

-- ========== 選手結果送信 ==========
create table if not exists public.match_submissions (
  id             text primary key default public.short_id(),
  tournament_id  text not null references public.tournaments(id) on delete cascade,
  match_id       text not null references public.matches(id) on delete cascade,
  side           text check (side in ('A','B')),
  payload        jsonb not null,
  status         text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at     timestamptz not null default now()
);
create index if not exists match_submissions_t_idx on public.match_submissions(tournament_id);
create index if not exists match_submissions_m_idx on public.match_submissions(match_id);

alter table public.match_submissions enable row level security;
-- 運営(連盟メンバー)のみ参照・更新・削除。ゲスト/選手は下の RPC 経由で追加のみ(直接 SELECT は不可)。
drop policy if exists sub_member_all on public.match_submissions;
create policy sub_member_all on public.match_submissions for all to authenticated
  using (public.can_edit_tournament(tournament_id)) with check (public.can_edit_tournament(tournament_id));

-- 選手・ペア側からの結果送信。公開中の大会の未確定試合にだけ送れる。運営が承認するまで試合には反映されない。
create or replace function public.submit_match_result(p_match_id text, p_side text, p_payload jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare tid text; st text; pending int;
begin
  if p_side is not null and p_side not in ('A','B') then raise exception 'invalid side'; end if;
  if p_payload is null or length(p_payload::text) > 4000 then raise exception 'invalid payload'; end if;
  select m.tournament_id, m.status into tid, st from public.matches m where m.id = p_match_id;
  if tid is null then return false; end if;
  if not public.is_published(tid) then return false; end if;
  if st = 'done' then return false; end if;
  select count(*) into pending from public.match_submissions where match_id = p_match_id and status = 'pending';
  if pending >= 5 then raise exception 'too many pending submissions'; end if;
  insert into public.match_submissions(tournament_id, match_id, side, payload) values (tid, p_match_id, p_side, p_payload);
  return true;
end $$;
revoke all on function public.submit_match_result(text, text, jsonb) from public;
grant execute on function public.submit_match_result(text, text, jsonb) to anon, authenticated;
