-- サーブ順(ペア内の1番手)・ゲームごとのレシーバー指定を保存する列
alter table public.matches add column if not exists serve_cfg jsonb;

create or replace function public.guest_update_match(tid text, code text, mid text, patch jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a text := public.code_auth(tid, code); k text;
  allowed text[] := array['status','game_format','final_points','first_server','side_pair','games_a','games_b','points_a','points_b',
    'winner_entry_id','finish_reason','input_mode','games','score_log','warnings','timeouts','winner_no','sign_confirmed',
    'start_time','end_time','started_at','ended_at','entry_a','entry_b','chief_umpire','assistant_umpire','line_umpire','umpire_id','pair_a','pair_b','finish_note','serve_cfg'];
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
