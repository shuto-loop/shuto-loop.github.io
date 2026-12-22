/* Street routing in the page itself, on road data served beside it (roads.json, roads-main.bin, roads-*.bin).
   Runs as a Web Worker. Map data © OpenStreetMap contributors (ODbL). Stop signs, one-way streets, closures, turn rules and
   speed limits: 「交通規制情報」（公益財団法人日本道路交通情報センター）を加工して作成.
   Message in:  {id, from:{lat,lon,hd}, to:{lat,lon}, ramp:{lat,lon,hd}?, off:{lat,lon,hd}?, now}
     ramp: the goal is the entrance ramp starting there;  off: the start is the exit ramp ending there
   Message out: {id, leg} or {id, err} */
'use strict';
const KY=110950,KX=KY*Math.cos(35.68*Math.PI/180);
const X=lon=>(lon-139.75)*KX,Y=lat=>-(lat-35.68)*KY;
let IDX=null,WIN=[],base=new URL('./',self.location.href).href;
const packs=new Map(),tiles=new Map();
async function gun(buf){return new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())}
async function index(){if(!IDX){const r=await fetch(base+'roads.json');if(!r.ok)throw new Error('no road data');IDX=await r.json();WIN=IDX.win}return IDX}
async function slice(f,o,n){
 if(packs.has(f))return(await packs.get(f)).slice(o,o+n);
 const r=await fetch(base+`roads-${f}.bin`,{headers:{Range:`bytes=${o}-${o+n-1}`}});
 if(r.status===206){const b=await r.arrayBuffer();if(b.byteLength===n)return b}
 if(!r.ok)throw new Error('road data '+r.status);
 // a server without range requests: keep the whole file and cut from it
 if(!packs.has(f))packs.set(f,r.status===200?r.arrayBuffer():fetch(base+`roads-${f}.bin`).then(x=>x.arrayBuffer()));
 return(await packs.get(f)).slice(o,o+n);
}

/* ---------- the graph: tiles decoded into growing arrays, nodes joined across tiles by position ---------- */
const G={node:new Map(),nx:[],ny:[],nf:[],nn:[],nc:[],adj:[],id:new Set(),ef:[],et:[],el:[],fl:[],f2:[],sp:[],nm:[],sf:[],sb:[],lf:[],lb:[],tb:[],md:[],go:[0],gx:[],gy:[],b0:[],b1:[],ban:new Map(),cl:new Map()};
const dec=new TextDecoder();
function decTile(u,tl){
 let p=0;const vi=()=>{let r=0,m=1,b;do{b=u[p++];r+=(b&127)*m;m*=128}while(b>127);return r},vz=()=>{const v=vi();return v%2?-(v+1)/2:v/2};
 const nl=vi(),S=[];for(let i=0;i<nl;i++){const l=vi();S.push(dec.decode(u.subarray(p,p+l)));p+=l}
 const [W0,S0]=IDX.box;let la=Math.round((S0+Math.floor(tl/IDX.nx)*IDX.dy)*1e6),lo=Math.round((W0+(tl%IDX.nx)*IDX.dx)*1e6);
 const n=vi(),map=new Int32Array(n);
 for(let i=0;i<n;i++){la+=vz();lo+=vz();const f=u[p++],nm=f&2?S[vi()]:'',c=f&4?vi():0,key=la*1e9+lo;let k=G.node.get(key);
  if(k===undefined){k=G.nx.length;G.node.set(key,k);G.nx.push(X(lo/1e6));G.ny.push(Y(la/1e6));G.nf.push(f&1);G.nn.push(nm);G.nc.push(c);G.adj.push([]);if(c){const a=G.cl.get(c);if(a)a.push(k);else G.cl.set(c,[k])}}
  map[i]=k}
 const m=vi(),loc=new Int32Array(m);let id=0;
 for(let i=0;i<m;i++){
  id+=vi();const f=map[vi()],t=map[vi()],a=u[p++],b=u[p++],sp=u[p++]*5,nm=b&128?S[vi()]:'',sf=b&1?vi():0,sb=b&2?vi():0,lf=b&4?S[vi()]:'',lb=b&8?S[vi()]:'',tb=b&16?vi():-1;
  let md=null;if(b&32){md=[];for(let k=vi();k>0;k--)md.push(vi())}
  const ng=vi(),old=G.id.has(id);let e=old?G.idx.get(id):G.ef.length;loc[i]=e;
  let y=Math.round((35.68-G.ny[f]/KY)*1e5),x=Math.round((139.75+G.nx[f]/KX)*1e5);
  if(old){for(let k=0;k<ng;k++){vz();vz()}continue}
  G.id.add(id);G.idx.set(id,e);let px=G.nx[f],py=G.ny[f],L=0;G.gx.push(px);G.gy.push(py);
  const add=(qx,qy)=>{L+=Math.hypot(qx-px,qy-py);px=qx;py=qy;G.gx.push(qx);G.gy.push(qy)};
  for(let k=0;k<ng;k++){y+=vz();x+=vz();add(X(x/1e5),Y(y/1e5))}add(G.nx[t],G.ny[t]);G.go.push(G.gx.length);
  G.ef.push(f);G.et.push(t);G.el.push(Math.max(.5,L));G.fl.push(a);G.f2.push(b);G.sp.push(sp);G.nm.push(nm);G.sf.push(sf);G.sb.push(sb);G.lf.push(lf);G.lb.push(lb);G.tb.push(tb);G.md.push(md);
  G.b0.push(NaN);G.b1.push(NaN);
  const one=a&3;if(one!==2)G.adj[f].push(e*2);if(one!==1)G.adj[t].push(e*2+1);
 }
 for(let k=vi();k>0;k--){const a=vi(),b=vi(),w=vi(),A=loc[a>>1]*2+(a&1),B=loc[b>>1]*2+(b&1);const o=G.ban.get(A);if(o)o.push([B,w]);else G.ban.set(A,[[B,w]])}
}
G.idx=new Map();
const tileOf=(lat,lon)=>{const [W,S,E,N]=IDX.box;return lat<S||lat>=N||lon<W||lon>=E?-1:Math.floor((lat-S)/IDX.dy)*IDX.nx+Math.floor((lon-W)/IDX.dx)};
async function need(list){
 // several routes are asked for at once: a tile another one is still loading has to be waited for as well
 const w=[...new Set(list)].filter(t=>t>=0&&IDX.tiles[t]);
 for(const t of w)if(!tiles.has(t)){const p=slice(...IDX.tiles[t]).then(gun).then(u=>decTile(u,t));tiles.set(t,p);p.catch(()=>tiles.delete(t))}
 await Promise.all(w.map(t=>tiles.get(t)));
}
// all tiles touching a box round these points, m metres wider
function around(pts,m){const la=pts.map(p=>p[0]),lo=pts.map(p=>p[1]),dy=m/KY,dx=m/KX,o=[];
 for(let a=Math.min(...la)-dy;;a+=IDX.dy){a=Math.min(a,Math.max(...la)+dy);
  for(let b=Math.min(...lo)-dx;;b+=IDX.dx){b=Math.min(b,Math.max(...lo)+dx);o.push(tileOf(a,b));if(b>=Math.max(...lo)+dx)break}
  if(a>=Math.max(...la)+dy)break}
 return o}

/* ---------- main roads only: which way to go over long distances ---------- */
let MAIN=null;
const main=()=>MAIN||(MAIN=mainLoad().catch(e=>{MAIN=null;throw e}));
async function mainLoad(){
 const r=await fetch(base+'roads-main.bin');if(!r.ok)throw new Error('no main roads');const u=await gun(await r.arrayBuffer());
 let p=0;const vi=()=>{let r=0,m=1,b;do{b=u[p++];r+=(b&127)*m;m*=128}while(b>127);return r},vz=()=>{const v=vi();return v%2?-(v+1)/2:v/2};
 const n=vi(),lat=new Float64Array(n),lon=new Float64Array(n),adj=Array.from({length:n},()=>[]);let a=0,b=0;
 for(let i=0;i<n;i++){a+=vz();b+=vz();lat[i]=a/1e6;lon[i]=b/1e6}
 const m=vi();let f=0;
 for(let i=0;i<m;i++){f+=vi();const t=f+vz(),one=u[p++],L=vi(),tm=vi(),mid=[];let y=Math.round(lat[f]*1e4),x=Math.round(lon[f]*1e4);
  for(let k=vi();k>0;k--){y+=vz();x+=vz();mid.push([y/1e4,x/1e4])}
  if(one!==2)adj[f].push([t,tm,mid]);if(one!==1)adj[t].push([f,tm,mid])}
 return{n,lat,lon,adj}}
class Heap{constructor(){this.k=[];this.v=[]}get size(){return this.k.length}
 push(k,v){const K=this.k,V=this.v;let i=K.length;K.push(k);V.push(v);while(i){const p=(i-1)>>1;if(K[p]<=k)break;K[i]=K[p];V[i]=V[p];i=p}K[i]=k;V[i]=v}
 pop(){const K=this.k,V=this.v,r=V[0],k=K.pop(),v=V.pop(),n=K.length;if(n){let i=0;for(;;){let c=2*i+1;if(c>=n)break;if(c+1<n&&K[c+1]<K[c])c++;if(K[c]>=k)break;K[i]=K[c];V[i]=V[c];i=c}K[i]=k;V[i]=v}return r}}
async function corridor(A,B){
 const M=await main(),D=Math.hypot((A[1]-B[1])*KX,(A[0]-B[0])*KY),d=(i,q)=>Math.hypot((M.lon[i]-q[1])*KX,(M.lat[i]-q[0])*KY);
 const g=new Float64Array(M.n).fill(Infinity),pv=new Int32Array(M.n).fill(-1),pm=new Array(M.n),H=new Heap(),goal=new Map();
 for(const r of [2500,8000]){goal.clear();for(let i=0;i<M.n;i++){const a=d(i,A),b=d(i,B);if(a<r){const c=a*1.4/5;if(c<g[i]){g[i]=c;H.push(c+b/11,i)}}if(b<r)goal.set(i,b*1.4/5)}if(H.size&&goal.size)break}
 let best=Infinity,end=-1;const done=new Uint8Array(M.n);
 while(H.size){const u=H.pop();if(done[u])continue;done[u]=1;if(g[u]+d(u,B)/11>best)break;if(goal.has(u)&&g[u]+goal.get(u)<best){best=g[u]+goal.get(u);end=u}
  for(const [v,t,mid] of M.adj[u])if(g[u]+t<g[v]){g[v]=g[u]+t;pv[v]=u;pm[v]=mid;H.push(g[v]+d(v,B)/11,v)}}
 const T=[...around([A],1500),...around([B],1500)];
 if(end<0)return D<25000?[...T,...around([A,B],1000)]:T;
 let prev=B;const add=q=>{const n=Math.max(1,Math.ceil(Math.hypot((q[1]-prev[1])*KX,(q[0]-prev[0])*KY)/1500));for(let k=0;k<=n;k++)T.push(...around([[prev[0]+(q[0]-prev[0])*k/n,prev[1]+(q[1]-prev[1])*k/n]],700));prev=q};
 for(let u=end;u>=0;u=pv[u]){add([M.lat[u],M.lon[u]]);const mid=pm[u];if(pv[u]>=0&&mid)for(const q of M.lat[u]>M.lat[pv[u]]===((mid[0]||[0])[0]>(mid[mid.length-1]||[0])[0])?mid:[...mid].reverse())add(q)}
 add(A);return T}

/* ---------- search ---------- */
const cls=e=>G.fl[e]>>4,link=e=>G.fl[e]>>3&1,toll=e=>G.fl[e]>>2&1;
//          motorway, link, trunk primary secondary tertiary unclassified residential living service   (m/s in town, lights apart)
const V=[20,11,10.4,9.4,8.8,7.6,5.8,4.6,2.8,2.4],FEEL=[1,1,1,1,1,1.03,1.12,1.25,1.6,1.9];
function bear(e,end){                                  // direction pointing away from that end, over the first 18 m
 const c=end?G.b1:G.b0;if(!Number.isNaN(c[e]))return c[e];const a=G.go[e],b=G.go[e+1],s=end?-1:1;let i=end?b-1:a;const x0=G.gx[i],y0=G.gy[i];let acc=0,x=x0,y=y0;
 for(let k=1;k<b-a;k++){const j=i+s,l=Math.hypot(G.gx[j]-G.gx[i],G.gy[j]-G.gy[i]);if(acc+l>=18){const f=(18-acc)/l;x=G.gx[i]+(G.gx[j]-G.gx[i])*f;y=G.gy[i]+(G.gy[j]-G.gy[i])*f;break}acc+=l;i=j;x=G.gx[i];y=G.gy[i]}
 return c[e]=Math.atan2(x-x0,-(y-y0))*180/Math.PI}
const norm=a=>((a%360)+540)%360-180;
const head=(s,at)=>at?norm(bear(s>>1,s&1?0:1)+180):bear(s>>1,s&1?1:0);     // direction of travel at the start (0) or end (1) of directed edge s
// where a branch has got to after 50 m, seen from the way in: tells lanes that split slowly from real turns
function reach(s,h0){const e=s>>1,r=s&1,a=G.go[e],b=G.go[e+1];let i=r?b-1:a,acc=0,x=G.gx[i],y=G.gy[i];const x0=x,y0=y,q=r?-1:1;
 for(let k=1;k<b-a;k++){const j=i+q,l=Math.hypot(G.gx[j]-G.gx[i],G.gy[j]-G.gy[i]);if(acc+l>=50){const f=(50-acc)/l;x=G.gx[i]+(G.gx[j]-G.gx[i])*f;y=G.gy[i]+(G.gy[j]-G.gy[i])*f;break}acc+=l;i=j;x=G.gx[i];y=G.gy[i]}
 return norm(Math.atan2(x-x0,-(y-y0))*180/Math.PI-h0)}
const turn=(a,b)=>norm(head(b,0)-head(a,1));                                 // right turns positive
const eNode=s=>s&1?G.ef[s>>1]:G.et[s>>1],sNode=s=>s&1?G.et[s>>1]:G.ef[s>>1];
const inner=s=>{const a=G.nc[sNode(s)];return a>0&&a===G.nc[eNode(s)]&&G.el[s>>1]<45};
let ACT=[];
function clock(now){                                    // which of the time windows are in force, by the clock in Japan
 const d=new Date(now+324e5),m=d.getUTCHours()*60+d.getUTCMinutes(),wd=d.getUTCDay(),sat=wd===6,sun=wd===0;
 const day=c=>{let h=false;[...c].reverse().forEach((x,i)=>{if(x!=='1')return;h=h||(i===0||i===1?sat||sun:i===2||i===4?sun:i===3?sat:false)});return h};
 ACT=WIN.map(w=>w.some(([a,b,dd,xx])=>(a<=b?m>=a-5&&m<b:m>=a-5||m<b)&&(!dd||day(dd))&&!(xx&&day(xx))))}
// the search also pays for toll roads and roads closed at this hour; drive() is the time alone, which is what gets shown
function drive(s){const e=s>>1,c=cls(e);let v=V[c];const sp=G.sp[e];if(sp)v=Math.min(v,sp/3.6*.82);if(link(e)&&c>1)v=Math.min(v,7.5);
 let t=G.el[e]/v*FEEL[c];if(s&1?G.sb[e]:G.sf[e])t+=4;if(G.md[e])t+=5*G.md[e].length;return t}
function edgeCost(s){const e=s>>1,w=G.tb[e],t=drive(s)+(toll(e)?900:0);return w>=0&&ACT[w]?t*6+400:t}
function turnCost(a,b){
 const n=eNode(a);if((a>>1)===(b>>1))return G.adj[n].length<2?45:Infinity;
 const bs=G.ban.get(a);if(bs)for(const [x,w] of bs)if(x===b&&(!w||ACT[w-1]))return Infinity;
 const d=turn(a,b),q=Math.abs(d);let t=0;
 if(q>165&&!inner(a)&&!inner(b))t+=70;
 if(d>40)t+=inner(b)||inner(a)?5:9+(cls(b>>1)<=4&&!G.nf[n]?14:0);else if(d<-40)t+=inner(b)||inner(a)?2:4+(cls(b>>1)<=4&&!G.nf[n]?4:0);
 if(G.nf[n]&&!inner(a))t+=d<-40?6:9;
 return t}
function nearest(lat,lon,hd,R,opt={}){                  // directed edges near a point: {s, at (m from its start), d}
 const x=X(lon),y=Y(lat),o=[];
 for(let e=0;e<G.ef.length;e++){const f=G.ef[e];if(Math.abs(G.nx[f]-x)>R+G.el[e]||Math.abs(G.ny[f]-y)>R+G.el[e])continue;const c=cls(e);if(c<2)continue;
  let b=null,s=0;for(let i=G.go[e];i<G.go[e+1]-1;i++){const ax=G.gx[i],ay=G.gy[i],vx=G.gx[i+1]-ax,vy=G.gy[i+1]-ay,l=Math.hypot(vx,vy)||1e-6;let f=((x-ax)*vx+(y-ay)*vy)/l/l;f=f<0?0:f>1?1:f;const d=Math.hypot(x-ax-vx*f,y-ay-vy*f);if(!b||d<b.d)b={d,s:s+l*f,h:Math.atan2(vx,-vy)*180/Math.PI};s+=l}
  if(b.d>R)continue;const one=G.fl[e]&3,L=G.el[e];
  for(const r of [0,1]){if(one===1&&r||one===2&&!r)continue;const h=r?b.h+180:b.h,off=hd==null?0:Math.abs(norm(h-hd));if(off>100)continue;
   o.push({s:e*2+r,at:r?L-b.s:b.s,d:b.d,c:b.d*(hd==null?.5:.8)+(off>50?25:0)+(c>=9?6:0)+(c===2&&hd==null?4:0)+(opt.stay&&c>7?3:0)})}}
 o.sort((a,b)=>a.c-b.c);const k=o.length?Math.max(35,o[0].d*1.6+15):0;return o.filter(z=>z.d<=k).slice(0,14)}
function rampAt(p,start){                               // the ramp edge that starts (or ends) at a point of the Shuto graph
 const x=X(p.lon),y=Y(p.lat);let b=null;
 for(let e=0;e<G.ef.length;e++){if(cls(e)>1)continue;for(const r of [0,1]){const one=G.fl[e]&3;if(one===1&&r||one===2&&!r)continue;const s=e*2+r,n=start?sNode(s):eNode(s),d=Math.hypot(G.nx[n]-x,G.ny[n]-y);
   if(d<12){const h=Math.abs(norm(head(s,start?0:1)-p.hd));const c=d+h*.3;if(h<70&&(!b||c<b.c))b={s,c}}}}
 return b&&b.s}
function search(q){
 const ramp=q.ramp?rampAt(q.ramp,true):null,off=q.off?rampAt(q.off,false):null;
 const goalN=ramp!=null?sNode(ramp):-1,ends=new Map();
 if(ramp==null)for(const z of nearest(q.to.lat,q.to.lon,null,220,{stay:1})){const o=ends.get(z.s);if(!o||z.c<o.c)ends.set(z.s,z)}
 if(ramp==null&&!ends.size)throw new Error('no road at the goal');
 const gx=ramp!=null?G.nx[goalN]:X(q.to.lon),gy=ramp!=null?G.ny[goalN]:Y(q.to.lat),VM=11.5;
 const n=G.ef.length*2,g=new Float64Array(n).fill(Infinity),pv=new Int32Array(n).fill(-1),done=new Uint8Array(n),H=new Heap(),h=s=>{const k=eNode(s);return Math.hypot(G.nx[k]-gx,G.ny[k]-gy)/VM};
 let best=Infinity,last=-1,startAt=new Map();
 // heading before a run of short edges (the inside of a crossing, a gap in the median), to see a U-turn made in two bends
 const eh=new Float32Array(n).fill(NaN),rl=new Float32Array(n);
 const uturn=(s,b)=>!Number.isNaN(eh[s])&&Math.abs(norm(head(b,0)-eh[s]))>152?240:0;
 const put=(s,c,p)=>{if(c<g[s]){g[s]=c;pv[s]=p;const l=G.el[s>>1];if(p>=0&&l<45){const on=!Number.isNaN(eh[p])&&rl[p]+l<75;eh[s]=on?eh[p]:head(p,1);rl[s]=(on?rl[p]:0)+l}else eh[s]=NaN;H.push(c+h(s),s)}};
 if(off!=null){g[off]=0;H.push(h(off),off);startAt.set(off,G.el[off>>1])}
 else{const S=nearest(q.from.lat,q.from.lon,q.from.hd,220);if(!S.length)throw new Error('no road at the start');
  for(const z of S){startAt.set(z.s,z.at);const part=1-z.at/G.el[z.s>>1],E=ends.get(z.s);
   if(E&&E.at>z.at){const c=z.c+E.c+edgeCost(z.s)*(E.at-z.at)/G.el[z.s>>1];if(c<best){best=c;last=-2;startAt.one=[z,E]}}
   put(z.s,z.c+edgeCost(z.s)*part,-1)}}
 while(H.size){const s=H.pop();if(done[s])continue;done[s]=1;if(g[s]+h(s)>=best)break;const nd=eNode(s);
  if(nd===goalN){const c=g[s]+turnCost(s,ramp)+uturn(s,ramp);if(c<best){best=c;last=s}}
  for(const b of G.adj[nd]){if(done[b]||cls(b>>1)<2)continue;const t=turnCost(s,b)+uturn(s,b);if(t===Infinity)continue;const c0=g[s]+t,E=ends.get(b);
   if(E){const c=c0+E.c+edgeCost(b)*E.at/G.el[b>>1];if(c<best){best=c;last=s;ends.hit=b}}
   put(b,c0+edgeCost(b),s)}}
 if(last===-1)throw new Error('no way through');
 let path=[];if(last===-2){const [z,E]=startAt.one;return{path:[z.s],from:z.at,to:E.at,time:best-(edgeCost(z.s)-drive(z.s))*(E.at-z.at)/G.el[z.s>>1],ramp}}
 for(let s=last;s>=0;s=pv[s])path.push(s);path.reverse();const from=startAt.get(path[0])||0;let to;
 if(ramp!=null){path.push(ramp);to=Math.min(G.el[ramp>>1],60)}else{path.push(ends.hit);to=ends.get(ends.hit).at}
 let extra=0;path.forEach((s,i)=>{if(i===0&&off!=null||i===path.length-1&&ramp!=null)return;const L=G.el[s>>1],a=i?0:from,b=i===path.length-1?to:L;extra+=(edgeCost(s)-drive(s))*Math.max(0,b-a)/L});
 return{path,from,to,time:Math.max(1,best-extra),ramp}}

/* ---------- the drive written out: line, turns, stop signs, lights, limits ---------- */
function build(r){
 const P=[],S0=[],n=r.path.length;let s=0;
 const pt=(x,y)=>{const a=P[P.length-1];if(a){const d=Math.hypot(x-a[0],y-a[1]);if(d<.3)return;s+=d}P.push([x,y,s])};
 r.path.forEach((q,i)=>{const e=q>>1,rev=q&1,a=G.go[e],b=G.go[e+1],lo=i?0:r.from,hi=i===n-1?r.to:Infinity;S0.push(s-lo);let acc=0;
  for(let k=0;k<b-a;k++){const j=rev?b-1-k:a+k,x=G.gx[j],y=G.gy[j];if(k){const i0=rev?j+1:j-1,px=G.gx[i0],py=G.gy[i0],l=Math.hypot(x-px,y-py)||1e-6;
     if(acc<lo&&acc+l>lo)pt(px+(x-px)*(lo-acc)/l,py+(y-py)*(lo-acc)/l);if(acc+l>=hi){if(acc<hi)pt(px+(x-px)*(hi-acc)/l,py+(y-py)*(hi-acc)/l);acc+=l;break}acc+=l}
   if(acc>=lo&&acc<=hi)pt(x,y)}});
 if(P.length<2)throw new Error('nothing to drive');
 const len=s,endS=i=>S0[i]+G.el[r.path[i]>>1],M=[],roads=[],stops=[],sig=[],lim=[];
 r.path.forEach((q,i)=>{const e=q>>1,nm=G.nm[e];if(!inner(q)||!i){const l=roads[roads.length-1];if(!l||l.nm!==nm)roads.push({s:Math.max(0,S0[i]),nm,c:cls(e)})}
  const so=q&1?G.sb[e]:G.sf[e];if(so){const at=endS(i)-so;if(at>Math.max(0,S0[i])-1&&at<len-3&&i<n-(r.ramp!=null?1:0))stops.push(Math.max(0,at))}
  const sp=G.sp[e]||0,ll=lim[lim.length-1];if(!inner(q)&&(!ll||ll[1]!==sp))lim.push([Math.max(0,S0[i]),sp]);
  if(i<n-1&&G.nf[eNode(q)]&&!inner(q))sig.push(endS(i))});
 for(let i=0;i<n-1;){
  let j=i+1;while(j<n-1&&inner(r.path[j]))j++;
  const a=r.path[i],b=r.path[j],at=endS(i),d=norm(head(b,0)-head(a,1)),last=r.ramp!=null&&j===n-1;
  const nodes=new Set([eNode(a)]);for(let k=i+1;k<j;k++)nodes.add(eNode(r.path[k]));
  const all=new Set(nodes);for(const k of nodes)if(G.nc[k])for(const z of G.cl.get(G.nc[k])||[])all.add(z);
  let name='';for(const k of all)if(G.nn[k]){name=G.nn[k];break}
  const alts=[];for(const k of all)for(const o of G.adj[k])if(o!==b&&(o>>1)!==(a>>1)&&(o>>1)!==(b>>1)&&!inner(o)&&!r.path.slice(i,j).includes(o)){const t=norm(head(o,0)-head(a,1));if(Math.abs(t)<150)alts.push({t,c:cls(o>>1),nm:G.nm[o>>1],k:link(o>>1),o})}
  i=j;const ca=cls(a>>1),cb=cls(b>>1),q=Math.abs(d),same=G.nm[b>>1]!==''?G.nm[a>>1]===G.nm[b>>1]:G.nm[a>>1]===''&&ca===cb;let ic=null;
  if(last)ic=q<22?null:q<50?(d<0?'L':'R'):(d<0?'TL':'TR');
  else{
   const big=alts.filter(z=>z.c<=Math.max(cb+1,6)&&z.c<9),straight=big.filter(z=>Math.abs(z.t)<q-12);
   if(q>150)ic='U';
   else if(q>=52){if(alts.length&&!(same&&!big.some(z=>Math.abs(z.t)<52&&z.c<=cb)&&!straight.some(z=>z.c<=cb)))ic=d<0?'TL':'TR'}
   else{const near=big.filter(z=>Math.abs(z.t-d)<48&&Math.abs(z.t)<60);
    if(near.length){const o=near.reduce((m,z)=>Math.abs(z.t)<Math.abs(m.t)?z:m),h0=head(a,1),tb=reach(b,h0),to=reach(o.o,h0),lb=link(b>>1);
     // staying on the road that plainly runs on needs no word; leaving it, or a split of equals, does
     const on=Math.abs(tb)<=Math.abs(to)+4&&(!lb&&o.k||cb<o.c||same&&(o.nm!==G.nm[b>>1]||Math.abs(tb)<Math.abs(to)-6))||cb<=o.c&&Math.abs(tb)<Math.abs(to)-14;
     if(!on)ic=to>tb?'L':'R'}
    else if(q>=30&&straight.length)ic=d<0?'L':'R'}
  }
  if(!ic&&!last)continue;
  const e=a>>1,ln=a&1?G.lb[e]:G.lf[e];
  const m={s:Math.min(at,len),ic:ic||'S',d:Math.round(d),x:name,road:G.nm[b>>1]||'',ln:ln||'',last,sig:[...all].some(k=>G.nf[k])},p=M[M.length-1];
  // two bends of one turn (dual carriageways, staggered crossings)
  if(p&&!last&&m.s-p.s<30&&p.d*m.d>0&&Math.abs(p.d+m.d)<130&&Math.abs(p.d)<100){p.d+=m.d;p.ic=Math.abs(p.d)<52?(p.d<0?'L':'R'):p.d<0?'TL':'TR';p.road=m.road||p.road;p.x=p.x||m.x;continue}
  M.push(m)}
 const rs=M.filter(m=>m.ic==='U').length;
 return{P,len,time:r.time,M,roads,stops,sig,lim,uturns:rs}}
async function route(q){
 await index();clock(q.now||Date.now());
 const A=q.off?[q.off.lat,q.off.lon]:[q.from.lat,q.from.lon],B=q.ramp?[q.ramp.lat,q.ramp.lon]:[q.to.lat,q.to.lon],D=Math.hypot((A[1]-B[1])*KX,(A[0]-B[0])*KY);
 if(tileOf(...A)<0||tileOf(...B)<0)throw new Error('outside the area');
 await need(D<6000?around([A,B],900+D*.12):await corridor(A,B));
 let r;try{r=search(q)}catch(e){await need(around([A,B],2500+D*.2));r=search(q)}
 return build(r)}
// limits along given points (the Shuto route): nearest expressway edge with a matching direction
async function limits(pts){await index();await need(pts.flatMap(p=>around([p],60)));
 const cell=new Map(),k=(x,y)=>Math.floor(x/200)+','+Math.floor(y/200);
 for(let e=0;e<G.ef.length;e++)if(cls(e)<2&&G.sp[e])for(let i=G.go[e];i<G.go[e+1]-1;i++){const ax=G.gx[i],ay=G.gy[i],bx=G.gx[i+1],by=G.gy[i+1],l=Math.hypot(bx-ax,by-ay),c=new Set();for(let z=0;z<=l;z+=100)c.add(k(ax+(bx-ax)*z/(l||1),ay+(by-ay)*z/(l||1)));c.add(k(bx,by));for(const q of c){const a=cell.get(q);if(a)a.push([e,i]);else cell.set(q,[[e,i]])}}
 return pts.map(([la,lo,hd])=>{const x=X(lo),y=Y(la);let b=null;for(const dx of [-200,0,200])for(const dy of [-200,0,200])for(const [e,i] of cell.get(k(x+dx,y+dy))||[]){const ax=G.gx[i],ay=G.gy[i],vx=G.gx[i+1]-ax,vy=G.gy[i+1]-ay,l=Math.hypot(vx,vy)||1e-6;let f=((x-ax)*vx+(y-ay)*vy)/l/l;f=f<0?0:f>1?1:f;const d=Math.hypot(x-ax-vx*f,y-ay-vy*f);if(d>25)continue;let h=Math.abs(norm(Math.atan2(vx,-vy)*180/Math.PI-hd));if((G.fl[e]&3)===2)h=180-h;if(h<35&&(!b||d<b[0]))b=[d,G.sp[e]]}return b?b[1]:0})}
self.onmessage=async ev=>{const q=ev.data;try{const t=performance.now();const o=q.pts?{lim:await limits(q.pts)}:{leg:await route(q)};self.postMessage({id:q.id,...o,ms:Math.round(performance.now()-t)})}catch(e){self.postMessage({id:q.id,err:String(e&&e.message||e)})}};
