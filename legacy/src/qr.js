// 依存なしのQRコード生成(バイトモード・誤り訂正レベルM・バージョン1〜10=約210文字まで)。
// 使い方: qrSvg('https://example.com/live') → SVG文字列 / qrMatrix(text) → boolean[][]
const ECC=[10,16,26,18,24,16,18,22,22,26],BLK=[1,1,1,2,2,4,4,4,5,5];
const raw=v=>{let r=(16*v+128)*v+64;if(v>=2){const a=Math.floor(v/7)+2;r-=(25*a-10)*a-55;if(v>=7)r-=36}return r};
const mul=(x,y)=>{let z=0;for(let i=7;i>=0;i--){z=(z<<1)^((z>>>7)*0x11D);z^=((y>>>i)&1)*x}return z};
const rsDiv=d=>{const r=Array(d).fill(0);r[d-1]=1;let root=1;for(let i=0;i<d;i++){for(let j=0;j<d;j++){r[j]=mul(r[j],root);if(j+1<d)r[j]^=r[j+1]}root=mul(root,2)}return r};
const rsRem=(data,div)=>{const r=Array(div.length).fill(0);for(const b of data){const f=b^r.shift();r.push(0);div.forEach((c,i)=>r[i]^=mul(c,f))}return r};
const bit=(x,i)=>((x>>>i)&1)!==0;
function utf8(s){return[...new TextEncoder().encode(s)]}
function dataCodewords(bytes,v){const cap=Math.floor(raw(v)/8)-ECC[v-1]*BLK[v-1],bits=[],put=(x,n)=>{for(let i=n-1;i>=0;i--)bits.push((x>>>i)&1)};
 put(4,4);put(bytes.length,v<10?8:16);bytes.forEach(b=>put(b,8));
 put(0,Math.min(4,cap*8-bits.length));put(0,(8-bits.length%8)%8);
 const out=[];for(let i=0;i<bits.length;i+=8)out.push(parseInt(bits.slice(i,i+8).join(''),2));
 for(let p=0xEC;out.length<cap;p^=0xEC^0x11)out.push(p);return out}
function interleave(data,v){const nb=BLK[v-1],el=ECC[v-1],rc=Math.floor(raw(v)/8),ns=nb-rc%nb,sl=Math.floor(rc/nb),div=rsDiv(el),blocks=[];
 for(let i=0,k=0;i<nb;i++){const d=data.slice(k,k+sl-el+(i<ns?0:1));k+=d.length;const e=rsRem(d,div);if(i<ns)d.push(0);blocks.push(d.concat(e))}
 const res=[];for(let i=0;i<blocks[0].length;i++)blocks.forEach((b,j)=>{if(i!==sl-el||j>=ns)res.push(b[i])});return res}
export function qrMatrix(text){const bytes=utf8(text);let v=1;
 for(;;v++){if(v>10)throw new Error('QR: テキストが長すぎます');const cap=Math.floor(raw(v)/8)-ECC[v-1]*BLK[v-1];if(4+(v<10?8:16)+bytes.length*8<=cap*8)break}
 const N=v*4+17,M=Array.from({length:N},()=>Array(N).fill(false)),F=Array.from({length:N},()=>Array(N).fill(false));
 const set=(x,y,d)=>{M[y][x]=d;F[y][x]=true};
 for(let i=0;i<N;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
 const finder=(cx,cy)=>{for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const d=Math.max(Math.abs(dx),Math.abs(dy)),x=cx+dx,y=cy+dy;if(x>=0&&x<N&&y>=0&&y<N)set(x,y,d!==2&&d!==4)}};
 finder(3,3);finder(N-4,3);finder(3,N-4);
 const na=v===1?0:Math.floor(v/7)+2,step=v===1?0:Math.ceil((v*4+4)/(na*2-2))*2,ap=v===1?[]:[6];
 if(v>1)for(let p=N-7;ap.length<na;p-=step)ap.splice(1,0,p);
 ap.forEach((x,i)=>ap.forEach((y,j)=>{if((i===0&&j===0)||(i===0&&j===na-1)||(i===na-1&&j===0))return;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(x+dx,y+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1)}));
 const fmt=mask=>{const d=mask;let r=d;for(let i=0;i<10;i++)r=(r<<1)^((r>>>9)*0x537);const b=((d<<10)|r)^0x5412;
  for(let i=0;i<=5;i++)set(8,i,bit(b,i));set(8,7,bit(b,6));set(8,8,bit(b,7));set(7,8,bit(b,8));for(let i=9;i<15;i++)set(14-i,8,bit(b,i));
  for(let i=0;i<8;i++)set(N-1-i,8,bit(b,i));for(let i=8;i<15;i++)set(8,N-15+i,bit(b,i));set(8,N-8,true)};
 fmt(0);
 if(v>=7){let r=v;for(let i=0;i<12;i++)r=(r<<1)^((r>>>11)*0x1F25);const b=(v<<12)|r;for(let i=0;i<18;i++){const a=N-11+i%3,c=Math.floor(i/3);set(a,c,bit(b,i));set(c,a,bit(b,i))}}
 const cw=interleave(dataCodewords(bytes,v),v);let k=0;
 for(let right=N-1;right>=1;right-=2){if(right===6)right=5;for(let vert=0;vert<N;vert++)for(let j=0;j<2;j++){const x=right-j,up=((right+1)&2)===0,y=up?N-1-vert:vert;if(!F[y][x]&&k<cw.length*8){M[y][x]=bit(cw[k>>>3],7-(k&7));k++}}}
 const mk=[(x,y)=>(x+y)%2===0,(x,y)=>y%2===0,(x,y)=>x%3===0,(x,y)=>(x+y)%3===0,(x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2===0,(x,y)=>x*y%2+x*y%3===0,(x,y)=>(x*y%2+x*y%3)%2===0,(x,y)=>((x+y)%2+x*y%3)%2===0];
 const mask=m=>{for(let y=0;y<N;y++)for(let x=0;x<N;x++)if(!F[y][x]&&mk[m](x,y))M[y][x]=!M[y][x]};
 const penalty=()=>{let p=0;for(let t=0;t<2;t++)for(let a=0;a<N;a++){let run=1;for(let b=1;b<N;b++){const c=t?M[b][a]:M[a][b],q=t?M[b-1][a]:M[a][b-1];if(c===q){run++;if(run===5)p+=3;else if(run>5)p++}else run=1}}
  for(let y=0;y<N-1;y++)for(let x=0;x<N-1;x++){const c=M[y][x];if(c===M[y][x+1]&&c===M[y+1][x]&&c===M[y+1][x+1])p+=3}
  const d=M.flat().filter(Boolean).length;p+=Math.floor(Math.abs(d*20-N*N*10)/(N*N))*10;return p};
 let best=0,bp=Infinity;for(let m=0;m<8;m++){mask(m);fmt(m);const p=penalty();if(p<bp){bp=p;best=m}mask(m)}
 mask(best);fmt(best);return M}
export function qrSvg(text,{margin=4,dark='#000',light='#fff'}={}){const M=qrMatrix(text),n=M.length,t=n+margin*2;let d='';
 M.forEach((row,y)=>{for(let x=0;x<n;x++)if(row[x])d+=`M${x+margin} ${y+margin}h1v1h-1z`});
 return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${t}" shape-rendering="crispEdges" role="img" aria-label="QRコード"><rect width="${t}" height="${t}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`}
