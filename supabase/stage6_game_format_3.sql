-- Stage 6: 3ゲームマッチを追加
alter table public.tournaments drop constraint if exists tournaments_game_format_check;
alter table public.tournaments add constraint tournaments_game_format_check check (game_format in (3,5,7,9));
alter table public.matches drop constraint if exists matches_game_format_check;
alter table public.matches add constraint matches_game_format_check check (game_format in (3,5,7,9));
