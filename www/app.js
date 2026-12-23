import * as db from './store.js';
import {RADIUS,esc,dist,panzoom,builtin,kakaoReady,kakaoShops,kakaoMap} from './maps.js';

const $=i=>document.getElementById(i),framed=window!==window.top;
const ls={get:k=>{try{return localStorage.getItem(k)}catch{return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch{}}};
const wait='노선도를 불러오는 중이에요. 잠시 뒤에 다시 눌러 주세요.';
// <dialog> 를 모르는 오래된 브라우저(iOS 15.3 이하)
for(const d of document.querySelectorAll('dialog'))if(!d.showModal){d.showModal=()=>{d.classList.add('old');d.setAttribute('open','');d.open=true};d.close=()=>{d.removeAttribute('open');d.open=false;d.dispatchEvent(new Event('close'))}}
const key=()=>ls.get('kakao')||window.KAKAO_JS_KEY||'';
let net,data,ST,LN,visits=[],pz,cur=-1,line='',only=false;

const toast=t=>{const e=$('toast');e.textContent=t;e.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>e.hidden=true,3200)};
const dark=c=>{const[r,g,b]=[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));return r*.3+g*.59+b*.11<150};
const lineTag=l=>`<span class="ln" style="--c:${LN[l].c};--t:${dark(LN[l].c)?'#fff':'#2e1610'}">${esc(LN[l].ko)}</span>`;
const label=n=>n.endsWith('역')||n.includes('(')?n:n+'역';
const when=t=>new Intl.DateTimeFormat('ko-KR',{dateStyle:'full'}).format(t);
const short=a=>a.replace(/^(서울특별시|서울|경기도|경기|인천광역시|인천|충청남도|충남|강원특별자치도|강원)\s+/,'');
const exitName=e=>e.ref?`${e.ref}번 출구`:'번호 없는 출구';
const kmap=s=>`https://map.kakao.com/link/map/${encodeURIComponent(s.name.replace(/,/g,' '))},${s.lat},${s.lng}`;
const kto=s=>`https://map.kakao.com/link/to/${encodeURIComponent(s.name.replace(/,/g,' '))},${s.lat},${s.lng}`;
const photoUrl=new Map(),src=v=>{if(!photoUrl.has(v.id))photoUrl.set(v.id,URL.createObjectURL(v.photo));return photoUrl.get(v.id)};
const forget=id=>{const u=photoUrl.get(id);if(u)URL.revokeObjectURL(u);photoUrl.delete(id)};

/* ---------- 배지: 방문 기록이 하나라도 있는 역 ---------- */
const petal=Array.from({length:32},(_,i)=>{const a=i*Math.PI/16,r=i%2?16.4:19;return`${(r*Math.cos(a)).toFixed(1)} ${(r*Math.sin(a)).toFixed(1)}`}).join('L');
const badgeArt=c=>`<path d="M${petal}z" fill="${c}" stroke="${c}" stroke-width="1.5" stroke-linejoin="round"/><circle r="14" fill="#ffd800" stroke="#fff" stroke-width="1.6"/><path d="M2-8l2-5" stroke="#4a2317" stroke-width="1.8" stroke-linecap="round"/><path d="M-6-6H6L4.5 9h-9z" fill="#fff" stroke="#4a2317" stroke-width="1.6" stroke-linejoin="round"/><path d="M-5.3 0H5.3L4.5 9h-9z" fill="#7b4430"/><rect x="-7.5" y="-9" width="15" height="3.6" rx="1.5" fill="#fff" stroke="#4a2317" stroke-width="1.6"/>`;
const colorOf=n=>{const s=ST.find(s=>s.n===n);return s?LN[s.l[0]].c:'#4a2317'};
const badge=n=>`<svg viewBox="-21 -21 42 42" role="img" aria-label="${esc(label(n))} 배지">${badgeArt(colorOf(n))}</svg>`;

// 특별 배지: 배지를 받은 역이 10개 늘 때마다 하나
const STEP=10,TIER=['#d4003b','#0052a4','#00875a','#7b3fa0','#e06a00'];
const stationsBeen=()=>new Set(visits.map(v=>v.station)).size;
const star=Array.from({length:10},(_,i)=>{const a=i*Math.PI/5-Math.PI/2,r=i%2?1.1:2.5;return`${(r*Math.cos(a)).toFixed(2)} ${(r*Math.sin(a)).toFixed(2)}`}).join('L');
const special=(n,off)=>{const c=off?'#a2948d':TIER[(n/STEP-1)%TIER.length],y=off?'#e4ddd8':'#ffd800',k=off?'#6d5f58':'#4a2317';
  return`<svg viewBox="-21 -21 42 46" role="img" aria-label="${n}개 역 특별 배지${off?' (아직 못 받음)':''}"><path d="M-10 9l-4 15 6-3 4 4 4-13zM10 9l4 15-6-3-4 4-4-13z" fill="${c}"/><path d="M${petal}z" fill="${y}" stroke="${k}" stroke-width="1.2" stroke-linejoin="round"/><circle r="13.5" fill="${c}" stroke="#fff" stroke-width="1.5"/>${[-6,0,6].map(x=>`<path d="M${star}z" fill="${y}" transform="translate(${x} ${x?-6.5:-8})"/>`).join('')}<text y="7" text-anchor="middle" font-family="'Do Hyeon',sans-serif" font-size="${n>99?11:14}" fill="#fff">${n}</text></svg>`};

/* ---------- 데이터 ---------- */
const exitsOf=i=>data.st[i].e.map(([ref,lng,lat])=>({ref,lng,lat}));
// 매장마다 가장 가까운 출구와 직선거리를 붙인다
function measure(i,shops){
  const ex=exitsOf(i),from=ex.length?ex:[{ref:null,lat:ST[i].lat,lng:ST[i].lng}];
  return shops.map(s=>{let d=1e9,exit=null;for(const e of from){const q=dist(e,s);if(q<d){d=q;exit=e}}return{...s,d,exit}}).sort((a,b)=>a.d-b.d);
}
const bundled=i=>measure(i,data.st[i].m.map(j=>{const[lng,lat,addr]=data.stores[j];return{name:'메가MGC커피',addr,lat,lng}}));
const matches=q=>{q=q.trim().toLowerCase().replace(/역$/,'');if(!q)return[];const en=s=>s.en.toLowerCase();
  return ST.map((s,i)=>({s,i,r:s.n.startsWith(q)?0:s.n.includes(q)?1:en(s).startsWith(q)?2:q.length>2&&en(s).includes(q)?3:9})).filter(x=>x.r<9).sort((a,b)=>a.r-b.r||a.s.n.length-b.s.n.length)};
const indexOf=t=>{const n=t.trim();return ST.findIndex(s=>s.n===n||label(s.n)===n||s.n===n.replace(/역$/,''))};

/* ---------- 노선도 ---------- */
function drawMetro(){
  const seg=net.edges.map(([a,b,L])=>{const p=ST[a],q=ST[b],d=Math.hypot(q.x-p.x,q.y-p.y)||1,nx=-(q.y-p.y)/d,ny=(q.x-p.x)/d;
    return L.map((l,i)=>{const o=(i-(L.length-1)/2)*7;return`<path class="e" data-l="${l}" stroke="${LN[l].c}" d="M${p.x+nx*o} ${p.y+ny*o}L${q.x+nx*o} ${q.y+ny*o}"/>`}).join('')}).join('');
  const an={s:'start',m:'middle',e:'end'};
  $('metro').innerHTML=`<g>${seg}${ST.map((s,i)=>{const c=data.st[i].c,r=c?10:s.l.length>1?8:5.5,k=c?1.35:1.1;
    return`<g class="s${c?' has':''}${s.l.length>1?' x':''}" data-i="${i}"><circle cx="${s.x}" cy="${s.y}" r="${r}"/>${c?`<text class="n" x="${s.x}" y="${s.y+4}">${c}</text>`:''}<text x="${s.x+s.t[0]*k}" y="${s.y+(s.t[2]==='m'?s.t[1]*k:s.t[1])}" text-anchor="${an[s.t[2]]}">${esc(s.n.split('(')[0])}</text></g>`}).join('')}</g>`;
  const svg=$('metro');
  pz=panzoom(svg,svg.firstChild,{min:.12,max:4,
    onView:v=>{svg.classList.toggle('far',v.k<.62);svg.classList.toggle('farther',v.k<.28)},
    onTap:(t,p)=>{ // 손가락이 조금 빗나가도 가장 가까운 역을 잡는다
      const x=(p.x-pz.v.x)/pz.v.k,y=(p.y-pz.v.y)/pz.v.k,hit=t.closest?.('.s');let b=hit?+hit.dataset.i:-1,d=24/pz.v.k;
      if(b<0)ST.forEach((s,i)=>{const q=Math.hypot(s.x-x,s.y-y);if(q<d&&shown(i)){d=q;b=i}});
      if(b>=0)openStation(b,false)}});
  const c=ST[indexOf('시청')];pz.center(c.x,c.y,innerWidth<760?.75:.8);
}
const shown=i=>(!line||ST[i].l.includes(line))&&(!only||data.st[i].c>0);
function paint(){
  const been=new Set(visits.map(v=>v.station));
  for(const g of $('metro').querySelectorAll('.s')){const i=+g.dataset.i,s=ST[i],b=been.has(s.n),old=g.querySelector('.bd');g.classList.toggle('been',b);
    if(b&&!old){g.insertAdjacentHTML('afterbegin',`<g class="bd" transform="translate(${s.x} ${s.y})"><g>${badgeArt(LN[s.l[0]].c)}</g></g>`);g.lastChild.setAttribute('transform',`translate(${Math.sign(s.t[0])*10} ${s.t[2]==='m'?Math.sign(s.t[1])*9:0})`);g.parentNode.append(g)}
    if(!b&&old){old.remove();g.lastChild.removeAttribute('transform')}
    g.classList.toggle('dim',!shown(i));g.classList.toggle('on',i===cur)}
  for(const e of $('metro').querySelectorAll('.e'))e.classList.toggle('dim',!!line&&e.dataset.l!==line);
}
function chips(){
  $('chips').innerHTML=`<button data-o aria-pressed="${only}">200m 안에 있는 역만</button><button data-l="" aria-pressed="${!line}">전체 노선</button>`+net.lines.map(l=>`<button data-l="${l.id}" aria-pressed="${line===l.id}" style="--c:${l.c};--t:${dark(l.c)?'#fff':'#2e1610'}">${esc(l.ko)}</button>`).join('');
}
$('chips').onclick=e=>{const b=e.target.closest('button');if(!b)return;
  if('o' in b.dataset)only=!only;else{line=b.dataset.l;if(line){const s=ST.filter(s=>s.l.includes(line)),x=s.map(p=>p.x),y=s.map(p=>p.y),m=$('metro'),w=Math.max(...x)-Math.min(...x)+160,h=Math.max(...y)-Math.min(...y)+160;pz.center((Math.max(...x)+Math.min(...x))/2,(Math.max(...y)+Math.min(...y))/2,Math.min(1.2,m.clientWidth/w,m.clientHeight/h))}}
  for(const c of $('chips').children)c.setAttribute('aria-pressed','o' in c.dataset?only:c.dataset.l===line);
  paint()};

/* ---------- 역 정보 ---------- */
let sheetShops=[],ticket=0;
// 카카오 실시간 검색 결과. 앱을 켜 둔 동안만 기억한다
const liveMemo=new Map();
function liveShops(K,i){
  if(!liveMemo.has(i)){const far=Math.max(0,...exitsOf(i).map(e=>dist(ST[i],e)));liveMemo.set(i,kakaoShops(K,ST[i],far+500).then(L=>measure(i,L)).catch(e=>{liveMemo.delete(i);throw e}))}
  return liveMemo.get(i);
}
async function openStation(i,move=true){
  const my=++ticket;cur=i;const s=ST[i];show('map');$('sheet').hidden=false;paint();
  if(move)requestAnimationFrame(()=>pz.center(s.x,s.y,Math.max(pz.v.k,.9),innerWidth<760?$('metro').clientHeight*.32:0));
  renderSheet(i,bundled(i),'');
  $('sheet').scrollTop=0;
  drawMap(i,null); // 내장 지도를 먼저 보여주고, 카카오가 준비되면 바꾼다
  if(!key()||framed)return;
  try{
    const K=await kakaoReady(key());if(my!==ticket)return;
    let live=null;
    try{live=await liveShops(K,i)}catch{}
    if(my!==ticket)return;
    if(live)renderSheet(i,live,'카카오맵에서 방금 검색한 결과');
    drawMap(i,K);
  }catch{if(my===ticket){toast('카카오맵에 연결하지 못해 내장 지도로 보여드려요. 키와 등록 도메인을 확인하세요.')}}
}
let mapApi=null;
async function drawMap(i,K){
  mapApi=null;const box=$('map'),ex=exitsOf(i);
  const pick=n=>{mapApi?.focus(n);const li=$('sheet').querySelector(`li[data-n="${n}"]`);li?.scrollIntoView({block:'nearest'})};
  const api=K?kakaoMap(K,box,ST[i],ex,sheetShops,pick):await builtin(box,i,ST[i],ex,sheetShops,pick);
  if(api&&box===$('map'))mapApi=api;
}
function renderSheet(i,shops,live){
  const s=ST[i],ex=exitsOf(i),inn=ex.length?shops.filter(x=>x.d<=RADIUS):[],out=shops.filter(x=>!inn.includes(x)).slice(0,5),mine=visits.filter(v=>v.station===s.n);
  sheetShops=[...inn,...out];
  const n=e=>inn.filter(x=>dist(e,x)<=RADIUS).length;
  const li=(x,k)=>`<li data-n="${k}"><span class="no">${k+1}</span><div><p><b>${esc(x.name==='메가MGC커피'?short(x.addr)||x.name:x.name)}</b></p><small>${x.exit?.ref!==null?esc(exitName(x.exit))+'에서':'역 중심에서'} 직선 ${Math.round(x.d)}m${x.name==='메가MGC커피'?'':' · '+esc(short(x.addr))}</small><div class="links"><button data-focus="${k}">지도에서 보기</button><a href="${kto(x)}" target="_blank" rel="noopener">카카오맵 길찾기</a></div></div><button data-log="${k}" aria-label="${k+1}번 매장 기록하기">기록</button></li>`;
  $('sheet').innerHTML=`<div class="top"><div><h2>${esc(label(s.n))}</h2><div class="dots">${s.l.map(lineTag).join('')}</div></div><button class="plain x-btn" data-close>닫기</button></div>
  <div class="count">${ex.length?`<span class="big">${inn.length}곳</span><p>출구 ${ex.length}개 가운데 한 곳에서라도 직선 ${RADIUS}m 안에 있는 메가커피예요.</p>`:`<p>이 역은 출구 좌표가 없어서 ${RADIUS}m 안 매장을 셀 수 없어요. 아래는 역 중심에서 잰 거리예요.</p>`}</div>
  <div class="map" id="map"></div>
  <div class="pad">
  ${mine.length?`<div class="won">${badge(s.n)}<p><b>${esc(label(s.n))} 배지를 받았어요!</b><br>${mine.length}번 방문, 마지막은 ${esc(when(mine[0].at))}</p></div>`:''}
  ${ex.length?`<h3>출구별 ${RADIUS}m 안 매장</h3><ul class="exits">${ex.map(e=>`<li class="${n(e)?'y':''}">${esc(exitName(e))} ${n(e)}곳</li>`).join('')}</ul>`:''}
  ${inn.length?`<h3>${RADIUS}m 안 매장</h3><ul class="shops">${inn.map(li).join('')}</ul>`:''}
  ${out.length?`<h3>조금 더 걸으면</h3><ul class="shops">${out.map((x,k)=>li(x,k+inn.length)).join('')}</ul>`:inn.length?'':'<p>600m 안에도 메가커피가 없어요.</p>'}
  <p class="note">매장: ${live||`${esc(data.at)} 기준 공개 데이터`}. 문을 닫았거나 새로 생긴 곳은 다를 수 있으니 출발 전에 카카오맵으로 확인하세요.</p></div>
  <div class="stick"><button class="go" data-log="">사진으로 기록</button><button data-log="" data-mission>${mine.length?'또 다녀왔어요':'미션 완료'}</button></div>`;
}
$('sheet').onclick=e=>{const b=e.target.closest('button');if(!b)return;
  if('close' in b.dataset)closeSheet();
  else if('focus' in b.dataset){mapApi?.focus(+b.dataset.focus);$('map').scrollIntoView({block:'center',behavior:'smooth'})}
  else if('log' in b.dataset)openForm({station:ST[cur].n,shop:b.dataset.log===''?null:sheetShops[+b.dataset.log],mission:'mission' in b.dataset})};
function closeSheet(){ticket++;cur=-1;$('sheet').hidden=true;$('sheet').innerHTML='';paint()}

/* ---------- 내 주변 ---------- */
const locate=()=>new Promise((ok,no)=>navigator.geolocation?navigator.geolocation.getCurrentPosition(p=>ok({lat:p.coords.latitude,lng:p.coords.longitude}),no,{enableHighAccuracy:true,timeout:10000,maximumAge:30000}):no());
const nearest=p=>ST.reduce((b,s,i)=>{const d=Math.min(dist(p,s),...exitsOf(i).map(e=>dist(p,e)));return d<b.d?{i,d}:b},{i:-1,d:1e9});
$('btn-near').onclick=async()=>{try{toast('현재 위치를 찾는 중…');const n=nearest(await locate());if(n.d>30000)return toast('가까운 수도권 지하철역이 없어요.');openStation(n.i);toast(`가장 가까운 역은 ${label(ST[n.i].n)}, 약 ${n.d<1000?Math.round(n.d)+'m':(n.d/1000).toFixed(1)+'km'}예요.`)}catch{toast('위치를 쓸 수 없어요. 위치 권한을 확인하세요.')}};

/* ---------- 기록하기 ---------- */
let F=null;
const local=t=>{const d=new Date(t);return new Date(t-d.getTimezoneOffset()*6e4).toISOString().slice(0,10)};
function openForm({station='',shop=null,edit=null,mission=false}){
  F={edit,photo:edit?.photo??null,shops:[],at:edit?.at??Date.now(),fixed:!!edit};
  $('dlg-form').innerHTML=`<div class="top"><h2>${edit?'기록 고치기':mission?'미션 완료!':'오늘의 쵸코라떼'}</h2><button class="plain x-btn" data-close type="button">닫기</button></div>
  <form id="f"><img id="f-img" class="shot" alt="고른 사진 미리보기" hidden>
  ${edit?'':'<p class="note" style="margin:0">사진은 없어도 돼요. 사진 없이 저장해도 배지를 받아요.</p>'}<div class="pick"><button type="button" id="f-cam">바로 사진 찍기</button><label><input id="f-file" type="file" accept="image/*">사진첩에서 고르기</label></div>
  <label for="f-st">어느 역?<input id="f-st" list="f-list" autocomplete="off" placeholder="예: 홍대입구역" value="${esc(station&&label(station))}"></label>
  <datalist id="f-list">${ST.map(s=>`<option value="${esc(label(s.n))}">`).join('')}</datalist>
  <button id="f-loc" type="button">현재 위치로 역 찾기</button>
  <label for="f-shop">어느 지점?<select id="f-shop"></select></label>
  <label for="f-at">언제?<input id="f-at" type="date" value="${local(F.at)}" max="${local(Date.now())}"><small id="f-hint" class="note" role="status"></small></label>
  <label for="f-memo">한 줄 일기<textarea id="f-memo" rows="2" maxlength="200" placeholder="오늘 쵸코라떼는 어땠어?">${esc(edit?.memo)}</textarea></label>
  <p class="err" id="f-err" role="alert" hidden></p>
  <button class="go" id="f-save" type="button">${edit?'고친 내용 저장':mission?(visits.some(v=>v.station===station)?'방문 저장':'미션 완료하고 배지 받기'):'기록 저장'}</button></form>`;
  $('f-loc').hidden=framed;
  if(F.photo){$('f-img').src=URL.createObjectURL(F.photo);$('f-img').hidden=false}
  fillShops(shop??edit?.shop);
  $('f-st').oninput=()=>fillShops();
  $('f-at').onchange=()=>{F.fixed=true;$('f-hint').textContent=''};
  $('f-cam').onclick=()=>openCam();$('f-file').onchange=e=>pickPhoto(e.target);
  $('f-loc').onclick=async()=>{try{const p=await locate(),n=nearest(p);if(n.d>3000)return err('3km 안에 지하철역이 없어요. 역 이름을 직접 적어 주세요.');$('f-st').value=label(ST[n.i].n);fillShops(null,p);err('')}catch{err('위치를 쓸 수 없어요. 역 이름을 직접 적어 주세요.')}};
  $('f').onsubmit=e=>e.preventDefault();$('f-save').onclick=save;
  if(!$('dlg-form').open)$('dlg-form').showModal();
  $('dlg-form').scrollTop=0;
}
const err=t=>{$('f-err').textContent=t;$('f-err').hidden=!t};
function fillShops(want,here,live){
  const f=F,i=indexOf($('f-st').value),same=(a,b)=>a&&b&&dist(a,b)<30;
  let L=i<0?[]:live??bundled(i);
  if(!live&&i>=0&&i===cur&&sheetShops.length)L=sheetShops;
  if(!live&&i>=0&&key()&&!framed){ // 지점 이름이 있는 카카오 목록으로 바꾼다. 그사이 고른 매장은 유지
    kakaoReady(key()).then(K=>liveShops(K,i)).then(R=>{if(f!==F||indexOf($('f-st').value)!==i||!$('dlg-form').open||!R.length)return;const x=F.shops[+$('f-shop').value];fillShops(x&&(R.find(r=>dist(r,x)<30)??x),null,R)}).catch(()=>{});
  }
  if(want&&!L.some(x=>same(x,want)))L=[want,...L];
  F.shops=L;
  const near=here&&L.length?L.indexOf(L.reduce((a,b)=>dist(here,b)<dist(here,a)?b:a)):-1,k=want?L.findIndex(x=>same(x,want)):near>=0?near:L.length?0:-1;
  $('f-shop').innerHTML=L.map((x,n)=>`<option value="${n}"${n===k?' selected':''}>${esc(x.name==='메가MGC커피'?short(x.addr)||x.name:x.name)}${x.exit?.ref?` (${esc(x.exit.ref)}번 출구 ${Math.round(x.d)}m)`:''}</option>`).join('')+`<option value="-1"${k<0?' selected':''}>${i<0?'역을 먼저 골라 주세요':'목록에 없는 지점'}</option>`;
}
function setPhoto(blob,t,hint){
  F.photo=blob;$('f-img').src=URL.createObjectURL(blob);$('f-img').hidden=false;err('');
  if(t){F.at=t;F.fixed=true;$('f-at').value=local(t)}
  $('f-hint').textContent=hint;$('dlg-form').scrollTop=0;
}
// 사진첩에서 고르기: 사진 속 촬영 날짜로 "언제?"를 맞춘다
async function pickPhoto(inp,fresh=false){
  const file=inp.files[0],f=F;if(!file)return;
  err('');f.busy=true;
  try{
    const [blob,t]=await Promise.all([db.shrink(file),fresh?Date.now():db.shotAt(file)]);
    if(f===F)setPhoto(blob,t,t?'사진을 찍은 날짜로 맞췄어요.':'이 사진에는 찍은 날짜가 없어요. 날짜를 직접 확인해 주세요.');
  }catch{if(f===F)err('이 사진은 열 수 없어요. 다른 사진을 골라 주세요.')}
  f.busy=false;
}
// 앱 안 카메라
let stream=null,camTry=0,face='environment';
const stopCam=()=>{camTry++;stream?.getTracks().forEach(t=>t.stop());stream=null};
$('dlg-cam').addEventListener('close',stopCam);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&$('dlg-cam').open)$('dlg-cam').close()});
async function openCam(){
  const D=$('dlg-cam');stopCam();const my=camTry;
  D.innerHTML='<video playsinline muted autoplay></video><div class="ctl"><button type="button" id="c-x">닫기</button><button type="button" class="shut" id="c-shot" aria-label="찰칵, 사진 찍기" disabled></button><button type="button" id="c-flip">앞뒤 전환</button></div>';
  $('c-x').onclick=()=>D.close();
  $('c-flip').onclick=()=>{face=face==='user'?'environment':'user';openCam()};
  const v=D.querySelector('video');
  if(!D.open)D.showModal();
  try{
    const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:face},width:{ideal:1920},height:{ideal:1440}}});
    if(my!==camTry)return s.getTracks().forEach(t=>t.stop());
    stream=s;v.classList.toggle('me',s.getVideoTracks()[0].getSettings().facingMode==='user');
    v.srcObject=s;await v.play();$('c-shot').disabled=false;
    $('c-shot').onclick=async()=>{$('c-shot').disabled=true;try{const b=await db.frame(v);D.close();setPhoto(b,Date.now(),'사진을 찍은 오늘 날짜로 맞췄어요.')}catch{$('c-shot').disabled=false}};
  }catch(e){
    if(my!==camTry)return;
    stopCam();
    D.innerHTML=`<div class="fail"><p>${e?.name==='NotAllowedError'?'카메라 권한이 없어서 앱 안에서 찍을 수 없어요.':'이 기기에서는 앱 안 카메라를 열 수 없어요.'}<br>휴대폰 카메라로 찍어도 똑같이 기록돼요.</p><label><input id="c-file" type="file" accept="image/*" capture="environment">휴대폰 카메라 열기</label><button type="button" class="plain" id="c-x">닫기</button></div>`;
    $('c-x').onclick=()=>D.close();$('c-file').onchange=e=>{const i=e.target;D.close();pickPhoto(i,true)};
  }
}
async function save(e){
  e.preventDefault();const i=indexOf($('f-st').value),day=$('f-at').value;
  if(!F.fixed&&day===local(F.at))F.at=Date.now();
  const [y,m,d]=day.split('-'),at=!day?NaN:day===local(F.at)?F.at:new Date(+y,m-1,+d,12).getTime(); // 날짜를 직접 바꾸면 그날 정오
  if(F.busy)return err('사진을 준비하는 중이에요. 잠시 뒤에 다시 눌러 주세요.');
  if(i<0)return err('역 이름을 목록에서 골라 주세요.');
  if(!Number.isFinite(at))return err('날짜를 골라 주세요.');
  if(local(at)>local(Date.now()))return err('아직 오지 않은 날짜예요. 날짜를 확인해 주세요.');
  const x=F.shops[+$('f-shop').value],old=F.edit;
  const v={id:old?.id??Date.now().toString(36)+Math.random().toString(36).slice(2,8),at,station:ST[i].n,exit:x?(x.exit?.ref??old?.exit??''):'',shop:x?{name:x.name,addr:x.addr,lat:x.lat,lng:x.lng}:null,memo:$('f-memo').value.trim(),photo:F.photo};
  try{await db.put(v)}catch{return err('저장하지 못했어요. 기기의 저장 공간을 확인해 주세요.')}
  forget(v.id);navigator.storage?.persist?.().catch(()=>{});
  $('dlg-form').close();$('dlg-photo').close();
  const first=!old&&!visits.some(q=>q.station===v.station);
  await reload();show('album');
  first?openBadge(v.station):toast(old?'고쳤어요.':`${label(v.station)} 방문을 기록했어요.`);
}
function openBadge(n){
  const D=$('dlg-badge'),c=stationsBeen(),sp=c%STEP===0;
  D.innerHTML=`${sp?special(c):badge(n)}<h2>${sp?`${c}개 역 특별 배지 획득!`:`${esc(label(n))} 배지 획득!`}</h2><p>${sp?`${esc(label(n))} 배지로 ${c}개를 채웠어요. 대단해요!`:`지금까지 배지 ${c}개를 모았어요. 특별 배지까지 ${STEP-c%STEP}개 남았어요.`}</p><div class="row"><button class="go" data-a="map">노선도에서 보기</button><button data-a="ok">앨범 보기</button></div>`;
  D.onclick=e=>{const b=e.target.closest('[data-a]');if(!b)return;D.close();if(b.dataset.a==='map'){show('map');const s=ST[indexOf(n)];requestAnimationFrame(()=>pz.center(s.x,s.y,Math.max(pz.v.k,1.1)))}};
  D.showModal();
}
$('dlg-form').onclick=e=>{if(e.target.closest('[data-close]'))$('dlg-form').close()};

/* ---------- 앨범 ---------- */
let filter='';
async function reload(){visits=await db.all();if(filter&&!visits.some(v=>v.station===filter))filter='';paint();drawAlbum();if(cur>=0)closeSheet()}
function drawAlbum(){
  const A=$('view-album'),names=[...new Set(visits.map(v=>v.station))];
  if(!visits.length){A.innerHTML=`<div class="empty"><svg viewBox="0 0 120 150" aria-hidden="true"><path d="M30 34h60l-8 106q-1 6-7 6H45q-6 0-7-6z" fill="#fff" stroke="#4a2317" stroke-width="4"/><path d="M34 62h52l-6 74q-.5 5-6 5H46q-5.5 0-6-5z" fill="#7b4430"/><path d="M34 62q9 9 17 0t17 0 18 0l-1 12q-9 8-17 0t-17 0-16 0z" fill="#f6e3d3"/><rect x="24" y="24" width="72" height="13" rx="6" fill="#ffd800" stroke="#4a2317" stroke-width="4"/><path d="M62 24l6-22" stroke="#4a2317" stroke-width="7" stroke-linecap="round"/></svg><h2>첫 쵸코라떼를 기다리는 중</h2><p>다녀온 역과 지점을 남겨 주세요. 사진은 있어도 되고 없어도 돼요.</p><button class="go" data-new>첫 기록 남기기</button>${framed?'':'<button class="plain" data-set>백업 파일 불러오기</button>'}</div>`;return}
  const V=visits.filter(v=>!filter||v.station===filter),M=new Map(),has=data.st.filter(s=>s.c).length;
  for(const v of V){const d=new Date(v.at),k=`${d.getFullYear()}년 ${d.getMonth()+1}월`;M.has(k)?M.get(k).push(v):M.set(k,[v])}
  A.innerHTML=`<div class="sum"><div><span class="big">${visits.length}잔</span>지금까지 기록한 방문</div><div><span class="big">${names.length}개 역</span>배지를 받은 역</div><div><span class="big">${new Set(ST.filter(s=>names.includes(s.n)).flatMap(s=>s.l)).size}개 노선</span>다녀온 역이 있는 노선</div></div>
  <div class="album">${db.volatile?'<p class="err">이 화면에서는 기록이 저장되지 않아요. 창을 닫으면 사라집니다.</p>':framed?'<p class="note">미리보기 화면이라 기록은 이 브라우저에만 남아요. 진짜 추억은 앱을 설치한 뒤에 남겨 주세요.</p>':''}<div class="bar"><select id="flt" aria-label="역으로 골라 보기"><option value="">모든 역</option>${names.sort((a,b)=>a.localeCompare(b,'ko')).map(n=>`<option value="${esc(n)}"${n===filter?' selected':''}>${esc(label(n))}</option>`).join('')}</select></div>
  ${filter?'':`<h2>특별 배지</h2><ul class="badges">${Array.from({length:Math.floor(names.length/STEP)},(_,i)=>`<li>${special((i+1)*STEP)}${(i+1)*STEP}개 역</li>`).join('')}<li>${special((Math.floor(names.length/STEP)+1)*STEP,true)}${STEP-names.length%STEP}개 남음</li></ul><div class="prog" aria-hidden="true"><i style="width:${names.length%STEP*100/STEP}%"></i></div><h2>모은 배지</h2><ul class="badges">${[...new Set(visits.map(v=>v.station))].map(n=>`<li><button data-st="${esc(n)}">${badge(n)}${esc(label(n))}</button></li>`).join('')}</ul>`}
  ${[...M].map(([k,L])=>`<h2>${k}</h2><div class="grid">${L.map(v=>`<button class="card" data-v="${esc(v.id)}">${v.photo?`<img src="${src(v)}" alt="" loading="lazy">`:`<div class="nopic">${badge(v.station)}</div>`}<span><b>${esc(label(v.station))}</b>${esc(new Intl.DateTimeFormat('ko-KR',{month:'long',day:'numeric',weekday:'short'}).format(v.at))}<br>${esc(v.shop?(v.shop.name==='메가MGC커피'?short(v.shop.addr):v.shop.name):'지점 미선택')}</span></button>`).join('')}</div>`).join('')}</div>`;
  $('flt').onchange=e=>{filter=e.target.value;drawAlbum()};
}
$('view-album').onclick=e=>{const b=e.target.closest('button');if(!b)return;if('new' in b.dataset)openForm({});else if('set' in b.dataset)openSet();else if(b.dataset.st){const i=indexOf(b.dataset.st);if(i>=0)openStation(i)}else if(b.dataset.v)openPhoto(b.dataset.v)};
function openPhoto(id){
  const v=visits.find(x=>x.id===id),i=indexOf(v.station),D=$('dlg-photo');
  D.innerHTML=`<div class="top"><h2>${esc(label(v.station))}</h2><button class="plain x-btn" data-a="close">닫기</button></div>${v.photo?`<img class="shot" src="${src(v)}" alt="${esc(label(v.station))} 방문 사진">`:`<div class="nopic">${badge(v.station)}</div>`}<div class="pad">${v.memo?`<p><b>${esc(v.memo)}</b></p>`:''}<dl><dt>언제</dt><dd>${esc(when(v.at))}</dd><dt>노선</dt><dd class="dots">${i<0?'':ST[i].l.map(lineTag).join('')}</dd><dt>지점</dt><dd>${v.shop?`${esc(v.shop.name)}<br>${esc(v.shop.addr)}<br><a href="${kmap(v.shop)}" target="_blank" rel="noopener">카카오맵에서 보기</a>`:'고르지 않음'}</dd>${v.exit?`<dt>출구</dt><dd>${esc(v.exit)}번 출구에서 가장 가까움</dd>`:''}</dl><div class="row">${i<0?'':'<button data-a="map">노선도에서 보기</button>'}${!framed&&navigator.share?'<button data-a="share">공유</button>':''}<button data-a="edit">고치기</button><button class="danger" data-a="del">삭제</button></div></div>`;
  D.onclick=async e=>{const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a;
    if(a==='close')D.close();
    if(a==='map'){D.close();openStation(i)}
    if(a==='edit')openForm({station:v.station,edit:v});
    if(a==='share'){const f=v.photo&&new File([v.photo],'choco.jpg',{type:v.photo.type}),t={text:`${when(v.at)} ${label(v.station)} 쵸코라떼`};try{await navigator.share(f&&navigator.canShare?.({files:[f]})?{...t,files:[f]}:t)}catch{}}
    if(a==='del'){if(!b.dataset.sure){b.dataset.sure=1;b.textContent='정말 삭제할까요?';return}try{await db.del(id)}catch{return toast('삭제하지 못했어요.')}forget(id);D.close();await reload();toast('기록을 삭제했어요.')}};
  if(!D.open)D.showModal();
}

/* ---------- 설정 ---------- */
function openSet(){
  const D=$('dlg-set');
  D.innerHTML=`<div class="top"><h2>설정</h2><button class="plain x-btn" type="button" data-close>닫기</button></div><form id="s">
  ${framed?'<p>이 화면은 미리보기라 카카오맵과 백업을 쓸 수 없어요. 앱을 인터넷 주소에 올리면 켜집니다.</p>':`<label for="s-key">카카오맵 JavaScript 키<input id="s-key" autocomplete="off" spellcheck="false" value="${esc(ls.get('kakao')||'')}" placeholder="${window.KAKAO_JS_KEY?'이미 연결되어 있어요':'비워 두면 내장 지도 사용'}"></label><p class="note">키를 넣으면 역을 열 때마다 카카오맵이 뜨고 매장을 실시간으로 검색해요.</p><button class="go">키 저장</button>
  <fieldset><b>기록 백업</b><p class="note">사진과 기록은 이 기기에만 있어요. 휴대폰을 바꾸거나 브라우저 데이터를 지우기 전에 백업하세요.</p><div class="row"><button type="button" id="s-out">백업 파일 저장</button><button type="button" id="s-in">백업 불러오기</button></div><input id="s-file" type="file" accept=".json,application/json" hidden></fieldset>`}
  <p class="note">노선과 출구: © OpenStreetMap 기여자(ODbL). 매장: Overture Maps, AllThePlaces (${esc(data?.at??'')}). 메가MGC커피, 서울교통공사와 관계없는 가족용 앱이에요. 출구 좌표는 2024년 11월 기준이라 최근 바뀐 출구는 빠져 있을 수 있어요.</p></form>`;
  D.onclick=e=>{if(e.target.closest('[data-close]'))D.close()};
  $('s').onsubmit=e=>{e.preventDefault();if(framed)return;ls.set('kakao',$('s-key').value.trim());location.reload()};
  if(!framed){
    $('s-out').onclick=async()=>{const u=URL.createObjectURL(await db.backup()),a=document.createElement('a');a.href=u;a.download=`choco-metro-${local(Date.now())}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(u),6e4)};
    $('s-in').onclick=()=>data?$('s-file').click():toast(wait);
    $('s-file').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const n=await db.restore(f);for(const id of[...photoUrl.keys()])forget(id);D.close();await reload();show('album');toast(`${n}개 기록을 불러왔어요.`)}catch{toast('이 앱의 백업 파일이 아니에요.')}e.target.value=''};
  }
  D.showModal();
}
$('btn-set').onclick=openSet;if(window.early)openSet(); // 앱 코드가 오기 전에 누른 경우

/* ---------- 탭, 검색, 시작 ---------- */
function show(t){$('view-map').hidden=t!=='map';$('view-album').hidden=t!=='album';if(t!=='map'&&cur>=0)closeSheet();for(const x of['map','album'])t===x?$('tab-'+x).setAttribute('aria-current','page'):$('tab-'+x).removeAttribute('aria-current')}
$('tab-map').onclick=()=>show('map');$('tab-album').onclick=()=>show('album');
$('tab-add').onclick=()=>!data?toast(wait):openForm({station:cur>=0?ST[cur].n:''});
$('zi').onclick=()=>pz?.zoom(1.4);$('zo').onclick=()=>pz?.zoom(1/1.4);
const hits=()=>{const L=ST?matches($('q').value).slice(0,8):[];$('hits').hidden=!$('q').value.trim();$('hits').innerHTML=L.map(({s,i})=>`<li><button data-i="${i}">${esc(label(s.n))}<span class="dots">${s.l.slice(0,2).map(lineTag).join('')}</span><b>${data.st[i].c}곳</b></button></li>`).join('')||'<li class="pad">찾는 역이 없어요.</li>'};
const go=i=>{$('q').value='';$('hits').hidden=true;$('q').blur();if(!shown(i)){line='';only=false;chips()}openStation(i)};
$('q').oninput=hits;$('q').onfocus=hits;
$('q').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){const b=$('hits').querySelector('button');if(b)go(+b.dataset.i)}if(e.key==='Escape')$('hits').hidden=true};
$('hits').onclick=e=>{const b=e.target.closest('button');if(b)go(+b.dataset.i)};
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.find'))$('hits').hidden=true});
if(framed)$('btn-near').hidden=true;

try{
  [net,data]=await Promise.all(['network','stores'].map(n=>fetch(`data/${n}.json`).then(r=>{if(!r.ok)throw r.status;return r.json()})));
  ST=net.stations;LN=Object.fromEntries(net.lines.map(l=>[l.id,l]));
  $('key-badge').innerHTML=badgeArt('#00A84D');chips();drawMetro();$('loading').hidden=true;
  try{visits=await db.all()}catch{toast('저장된 기록을 읽지 못했어요.')}
  paint();drawAlbum();
}catch(e){console.error(e);$('loading').textContent='데이터를 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.'}
if(!framed&&'serviceWorker' in navigator&&!window.Capacitor)navigator.serviceWorker.register('sw.js').catch(()=>{});
