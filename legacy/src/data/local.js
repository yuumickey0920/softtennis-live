const KEY='stt:state:v1';
// localStorage版。別タブ(/live と /admin)の更新は storage イベントで反映される。
export const localAdapter=()=>({
 async load(){try{return JSON.parse(localStorage.getItem(KEY))}catch{return null}},
 async save(s){localStorage.setItem(KEY,JSON.stringify(s))},
 async reset(){localStorage.removeItem(KEY)},
 subscribe(cb){const f=e=>{if(e.key===KEY&&e.newValue)cb(JSON.parse(e.newValue))};addEventListener('storage',f);return()=>removeEventListener('storage',f)}});
