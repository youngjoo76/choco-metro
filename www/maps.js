export const RADIUS=200;
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const KY=111195,rad=Math.PI/180;
export const dist=(a,b)=>Math.hypot((a.lat-b.lat)*KY,(a.lng-b.lng)*KY*Math.cos(a.lat*rad));

// SVG 이동/확대: 드래그, 핀치, 휠. 움직이지 않고 뗀 것만 onTap.
export function panzoom(svg,g,{min,max,onTap,onView}){
  const v={x:0,y:0,k:1},pt=new Map();let moved=0,start=null;
  const at=e=>{const r=svg.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top}};
  const draw=()=>{g.setAttribute('transform',`translate(${v.x} ${v.y}) scale(${v.k})`);onView?.(v)};
  const zoom=(f,c)=>{const k=Math.min(max,Math.max(min,v.k*f));v.x=c.x-(c.x-v.x)*k/v.k;v.y=c.y-(c.y-v.y)*k/v.k;v.k=k;draw()};
  svg.addEventListener('pointerdown',e=>{if(!pt.size){moved=0;start=e.target}else moved=99;pt.set(e.pointerId,at(e))});
  svg.addEventListener('pointermove',e=>{
    const o=pt.get(e.pointerId);if(!o)return;
    const n=at(e),other=[...pt].find(([i])=>i!==e.pointerId)?.[1];
    if(other){const d=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)||1;v.x+=(n.x-o.x)/2;v.y+=(n.y-o.y)/2;zoom(d(n,other)/d(o,other),{x:(n.x+other.x)/2,y:(n.y+other.y)/2})}
    else{moved+=Math.hypot(n.x-o.x,n.y-o.y);if(moved>8){try{svg.setPointerCapture(e.pointerId)}catch{}v.x+=n.x-o.x;v.y+=n.y-o.y;draw()}}
    pt.set(e.pointerId,n);
  });
  const up=e=>{if(pt.delete(e.pointerId)&&e.type==='pointerup'&&moved<=8)onTap?.(start,at(e))};
  for(const t of['pointerup','pointercancel','pointerleave'])svg.addEventListener(t,up);
  svg.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*(e.ctrlKey?.01:.0015)),at(e))},{passive:false});
  return{v,zoom:f=>zoom(f,{x:svg.clientWidth/2,y:svg.clientHeight/2}),
    center(x,y,k=v.k,dy=0){v.k=Math.min(max,Math.max(min,k));v.x=svg.clientWidth/2-x*v.k;v.y=svg.clientHeight/2-dy-y*v.k;draw()}};
}

// 지도 이름표: 지점명이 있으면 지점명, 없으면 도로명과 번호
const tag=s=>s.name.replace(/^메가\s*(엠지씨|mgc)?\s*커피\s*/i,'')||s.addr.match(/\S*(?:로|길)\s*\d+(?:-\d+)?/)?.[0]||'';
const chunks={};
const roads=i=>{const c=Math.floor(i/22);return(chunks[c]??=fetch(`data/roads-${c}.json`).then(r=>{if(!r.ok)throw r.status;return r.json()}).catch(e=>{delete chunks[c];throw e})).then(j=>j[i])};

// 내장 지도. 단위는 m, 원점은 역 중심.
export async function builtin(box,idx,st,exits,shops,onShop){
  const kx=KY*Math.cos(37.5*rad),P=p=>[(p.lng-st.lng)*kx,(st.lat-p.lat)*KY];
  box.innerHTML='<svg><g></g></svg><span class="src">도로 © OpenStreetMap</span>';
  const svg=box.firstChild,g=svg.firstChild;
  let R=[];try{R=await roads(idx)}catch{box.lastChild.textContent='도로를 불러오지 못했어요'}
  if(!box.contains(svg))return;
  const W=[4,8,12,17,24],seen=new Set(),path=[],names=[];
  for(const [w,n,...a] of [...R].sort((p,q)=>p[0]-q[0])){
    let x=0,y=0,d='',L=0;const pts=[];
    for(let i=0;i<a.length;i+=2){x+=a[i];y+=a[i+1];d+=(i?'L':'M')+x+' '+y;if(i)L+=Math.hypot(a[i],a[i+1]);pts.push([x,y])}
    path.push(`<path class="road" d="${d}" stroke-width="${W[w]}"/>`);
    if(n&&w>1&&L>90&&!seen.has(n)){seen.add(n);const m=pts[pts.length>>1],q=pts[(pts.length>>1)-1];names.push(`<g class="fix" data-x="${(m[0]+q[0])/2}" data-y="${(m[1]+q[1])/2}"><text class="rn" y="4">${esc(n)}</text></g>`)}
  }
  const E=exits.map(P),fix=(p,cls,i,s)=>`<g class="fix ${cls}" data-i="${i}" data-x="${p[0]}" data-y="${p[1]}">${s}</g>`;
  const ring=c=>E.map(p=>`<circle class="${c}" cx="${p[0]}" cy="${p[1]}" r="${RADIUS}"/>`).join('');
  // 테두리를 먼저, 채움을 위에 그려 겹친 원이 한 덩어리로 보이게 한다. 도로는 그 위에 올린다.
  g.innerHTML=ring('edge')+ring('near')+path.join('')+names.join('')
    +E.map((p,i)=>fix(p,'ex',i,`<rect x="-13" y="-10" width="26" height="20" rx="4"/><text y="4.5">${esc(exits[i].ref||'출')}</text>`)).join('')
    +shops.map((s,i)=>fix(P(s),'cup'+(s.d>RADIUS||!exits.length?' off':''),i,`<path d="M-17-42h34l-4 30h-8l-5 12-5-12h-8z"/><text y="-21">${i+1}</text>${s.d<=RADIUS&&exits.length?`<text class="tag" y="17">${esc(tag(s))}</text>`:''}`)).reverse().join('');
  const fx=[...g.querySelectorAll('.fix')];
  const pz=panzoom(svg,g,{min:.15,max:5,onTap:t=>{const c=t.closest('.cup');if(c)onShop(+c.dataset.i)},onView:v=>{for(const f of fx)f.setAttribute('transform',`translate(${f.dataset.x} ${f.dataset.y}) scale(${1/v.k})`)}});
  const see=[...E,...shops.filter(s=>s.d<=RADIUS).map(P)];if(!see.length)see.push([-150,-150],[150,150]);
  const xs=see.map(p=>p[0]),ys=see.map(p=>p[1]),x0=Math.min(...xs)-70,x1=Math.max(...xs)+70,y0=Math.min(...ys)-125,y1=Math.max(...ys)+70;
  pz.center((x0+x1)/2,(y0+y1)/2,Math.min(box.clientWidth/(x1-x0),box.clientHeight/(y1-y0),2));
  return{focus(i){const p=P(shops[i]);pz.center(p[0],p[1],Math.max(pz.v.k,1.2));g.querySelectorAll('.cup').forEach(c=>c.classList.toggle('on',+c.dataset.i===i))}};
}

// 카카오맵 (JavaScript 키가 있을 때)
let sdk=null;
export function kakaoReady(key){
  return sdk??=new Promise((ok,no)=>{
    const s=document.createElement('script'),fail=()=>{sdk=null;s.remove();no(new Error('kakao'))},t=setTimeout(fail,8000);
    s.src=`https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&libraries=services&autoload=false`;
    s.onload=()=>{if(!window.kakao?.maps)return fail();window.kakao.maps.load(()=>{clearTimeout(t);ok(window.kakao.maps)})};
    s.onerror=()=>{clearTimeout(t);fail()};
    document.head.append(s);
  });
}
// 역 주변 메가커피를 카카오에서 실시간 검색 (최대 45곳)
export function kakaoShops(K,center,radius){
  return new Promise((ok,no)=>{
    const out=[];
    new K.services.Places().keywordSearch('메가MGC커피',(d,status,page)=>{
      if(status===K.services.Status.ZERO_RESULT)return ok(out);
      if(status!==K.services.Status.OK)return no(new Error(status));
      for(const p of d)if(/메가\s*(엠지씨|mgc)?\s*커피/i.test(p.place_name))out.push({name:p.place_name,addr:p.road_address_name||p.address_name,lat:+p.y,lng:+p.x});
      page.hasNextPage?page.nextPage():ok(out);
    },{location:new K.LatLng(center.lat,center.lng),radius:Math.min(20000,Math.round(radius)),sort:K.services.SortBy.DISTANCE});
  });
}
export function kakaoMap(K,box,st,exits,shops,onShop){
  box.innerHTML='<div></div>';
  const L=p=>new K.LatLng(p.lat,p.lng),map=new K.Map(box.firstChild,{center:L(st),level:3}),b=new K.LatLngBounds();
  b.extend(L(st));
  const pin=(p,html,cls,z,fn)=>{const e=document.createElement(fn?'button':'span');e.textContent=html;e.style.cssText=cls;if(fn)e.onclick=fn;new K.CustomOverlay({map,position:L(p),content:e,zIndex:z,yAnchor:.5})};
  for(const e of exits){b.extend(L(e));pin(e,e.ref||'출','background:#ffd800;color:#2e1610;border:1.5px solid #2e1610;border-radius:4px;padding:0 6px;font:600 12px/18px sans-serif',2)}
  // 겹친 원들의 바깥 테두리만 그린다: 다른 원 안에 들어가는 호는 뺀다
  for(const e of exits){
    const ky=RADIUS/KY,kx=ky/Math.cos(e.lat*rad);let run=[];
    const flush=()=>{if(run.length>1)new K.Polyline({map,path:run.map(L),strokeWeight:4,strokeColor:'#e0a800',strokeOpacity:.9});run=[]};
    for(let a=0;a<=360;a+=3){const p={lat:e.lat+ky*Math.sin(a*rad),lng:e.lng+kx*Math.cos(a*rad)};
      if(exits.some(o=>o!==e&&dist(o,p)<RADIUS-.5))flush();else run.push(p)}
    flush();
  }
  shops.forEach((s,i)=>{if(s.d<=RADIUS)b.extend(L(s));
    if(s.d<=RADIUS&&exits.length){const t=document.createElement('span');t.textContent=tag(s);t.className='ktag';new K.CustomOverlay({map,position:L(s),content:t,zIndex:4,yAnchor:-.75})}
    pin(s,i+1,`background:#4a2317;color:#fff;border:2px solid #fff;border-radius:50%;min-height:0;width:36px;height:36px;padding:0;font:600 15px sans-serif;opacity:${s.d<=RADIUS?1:.6}`,3,()=>onShop(i))});
  map.setBounds(b,24,22,30,22);
  return{focus(i){map.setLevel(2);map.panTo(L(shops[i]))}};
}
