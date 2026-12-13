// データ層: 画面はこのファイルの関数だけを使う。保存先は VITE_DATA_PROVIDER で切り替える。
import {localAdapter} from './local.js';import {supabaseAdapter} from './supabase.js';import {makeSeed} from '../seed.js';
const store=import.meta.env.VITE_DATA_PROVIDER==='supabase'?supabaseAdapter():localAdapter();
let state=null;const subs=new Set(),emit=()=>subs.forEach(f=>f(state));
export const get=()=>state;
export const onChange=f=>{subs.add(f);return()=>subs.delete(f)};
export async function init(){state=await store.load();if(!state||state.v!==1){state=makeSeed();await store.save(state)}
 store.subscribe(s=>{state=s;emit()});emit()}
export function update(fn){fn(state);Promise.resolve(store.save(state)).catch(console.error);emit()}
export async function reset(){await store.reset();state=makeSeed();await store.save(state);emit()}
