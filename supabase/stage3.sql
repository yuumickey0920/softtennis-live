-- スグライブ 第3段階の追加スキーマ（schema.sql → stage2.sql の後に実行。何度実行しても安全）
-- ドロー(複数枚・コンソレ・リーグ)、勝者/敗者の進出リンク、団体戦(対戦と個別試合)、セルフチェックイン。

-- ========== matches 拡張 ==========
alter table public.matches
  add column if not exists draw             text    not null default '',        -- ドロー(シート)名
  add column if not exists kind             text    not null default 'main',    -- main / consolation / league
  add column if not exists next_id          text,                               -- 勝者の進出先(省略時は同じドローの次ラウンド)
  add column if not exists next_slot        text,
  add column if not exists loser_next_id    text,                               -- 敗者の進出先(コンソレ・交流戦)
  add column if not exists loser_next_slot  text,
  add column if not exists bye              boolean not null default false,     -- 不戦勝枠(空いている側がBYE)
  add column if not exists parent_id        text references public.matches(id) on delete cascade, -- 団体戦: 個別試合の親(対戦)
  add column if not exists rubber_no        int,
  add column if not exists pair_a           jsonb,                              -- 団体戦の出場ペア {pair,players,affiliation}
  add column if not exists pair_b           jsonb,
  add column if not exists orders           jsonb;                              -- 団体戦オーダー {A:[[選手…]],B:[[…]]}

alter table public.matches drop constraint if exists matches_kind_check;
alter table public.matches add constraint matches_kind_check check (kind in ('main','consolation','league'));
alter table public.matches drop constraint if exists matches_next_slot_check;
alter table public.matches add constraint matches_next_slot_check check ((next_slot is null or next_slot in ('A','B')) and (loser_next_slot is null or loser_next_slot in ('A','B')));
create index if not exists matches_parent_idx on public.matches(parent_id);

-- ========== エントリーの種別(男子ダブルス/女子ダブルス/団体戦 など) ==========
alter table public.entries add column if not exists category text not null default '';

-- ========== セルフチェックイン用 受付コード ==========
-- 受付コードは運営(連盟メンバー)だけが読める別テーブル。ゲストが読めるエントリー表には含めない。
create table if not exists public.entry_codes (
  entry_id       text primary key references public.entries(id) on delete cascade,
  tournament_id  text not null references public.tournaments(id) on delete cascade,
  code           text not null
);
create index if not exists entry_codes_t_idx on public.entry_codes(tournament_id);
alter table public.entry_codes enable row level security;
drop policy if exists codes_member_all on public.entry_codes;
create policy codes_member_all on public.entry_codes for all to authenticated
  using (public.can_edit_tournament(tournament_id)) with check (public.can_edit_tournament(tournament_id));

create or replace function public.gen_entry_code() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.entry_codes(entry_id, tournament_id, code)
  values (new.id, new.tournament_id, lpad((floor(random() * 10000))::int::text, 4, '0'))
  on conflict (entry_id) do nothing;
  return new;
end $$;
drop trigger if exists trg_entry_code on public.entries;
create trigger trg_entry_code after insert on public.entries for each row execute function public.gen_entry_code();
-- 既存エントリーにも発行
insert into public.entry_codes(entry_id, tournament_id, code)
select e.id, e.tournament_id, lpad((floor(random() * 10000))::int::text, 4, '0') from public.entries e
on conflict (entry_id) do nothing;

-- 選手・チームのスマホ受付: 名前(選手名・ペア名のいずれか)と受付コードが一致したときだけ到着済みにする。
-- 公開中かつ「セルフチェックイン」ONの大会のみ。戻り値は受付したエントリー名(失敗は null)。
create or replace function public.self_check_in_code(p_tid text, p_name text, p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare ok boolean; eid text; ename text; nm text;
begin
  select (t.published and not t.archived and coalesce((t.settings->>'self_check_in')::boolean, false))
    into ok from public.tournaments t where t.id = p_tid;
  if not coalesce(ok, false) then return null; end if;
  nm := regexp_replace(coalesce(p_name, ''), '[\s　]', '', 'g');
  if length(nm) < 1 or length(nm) > 60 then return null; end if;
  select e.id, e.name into eid, ename
  from public.entries e join public.entry_codes c on c.entry_id = e.id
  where e.tournament_id = p_tid and c.code = trim(coalesce(p_code, '')) and not e.withdrawn
    and (regexp_replace(e.name, '[\s　]', '', 'g') = nm
         or exists (select 1 from jsonb_array_elements_text(e.players) pl where regexp_replace(pl, '[\s　]', '', 'g') = nm))
  limit 1;
  if eid is null then return null; end if;
  update public.entries set checked_in = true, checked_in_at = coalesce(checked_in_at, now()) where id = eid;
  return ename;
end $$;
revoke all on function public.self_check_in_code(text, text, text) from public;
grant execute on function public.self_check_in_code(text, text, text) to anon, authenticated;

-- 旧: エントリーIDだけで受付できる関数は、IDがゲストにも見えるため匿名では使えなくする
revoke all on function public.self_check_in(text) from public, anon;
grant execute on function public.self_check_in(text) to authenticated;
