-- 練習試合モード拡張: 試合の game_format に 1(1ゲームマッチ)を許可。
-- ノーアド/ファイナルなし/サーブ方向は matches.serve_cfg・score_log(jsonb)に保存するため列の追加は不要。
alter table public.matches drop constraint if exists matches_game_format_check;
alter table public.matches add constraint matches_game_format_check check (game_format in (1,3,5,7,9));
