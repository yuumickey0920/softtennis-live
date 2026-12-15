// 外部DB差し込み用の雛形。@supabase/supabase-js を追加して4メソッドを実装する。
// load()/save(state) は state 全体の読み書き。テーブル分割する場合は tournaments / courts / staff / teams / matches / point_logs に対応づける。
// subscribe(cb) は Realtime で変更を受け取り cb(newState) を呼ぶ。
export function supabaseAdapter(){
 const url=import.meta.env.VITE_SUPABASE_URL,key=import.meta.env.VITE_SUPABASE_ANON_KEY;
 if(!url||!key)throw new Error('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY を設定してください');
 const todo=()=>{throw new Error('supabaseアダプタは未実装です')};
 return{load:todo,save:todo,reset:todo,subscribe:todo}}
