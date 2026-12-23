// 방문 기록: 이 기기의 IndexedDB 에만 저장한다. 저장소를 쓸 수 없으면 메모리에 두고 volatile=true.
export let volatile=false;
const mem=new Map();
const open=new Promise(ok=>{
  try{
    const r=indexedDB.open('choco-metro',1);
    r.onupgradeneeded=()=>r.result.createObjectStore('visits',{keyPath:'id'});
    r.onsuccess=()=>ok(r.result);
    r.onerror=()=>{volatile=true;ok(null)};
  }catch{volatile=true;ok(null)}
});
async function tx(mode,fn){
  const db=await open;
  if(!db)return null;
  return new Promise((ok,no)=>{const t=db.transaction('visits',mode),q=fn(t.objectStore('visits'));t.oncomplete=()=>ok(q.result);t.onerror=t.onabort=()=>no(t.error)});
}
export async function all(){const r=await tx('readonly',s=>s.getAll());return (r??[...mem.values()]).sort((a,b)=>b.at-a.at)}
export async function put(v){if(await open)await tx('readwrite',s=>s.put(v));else mem.set(v.id,v)}
export async function del(id){if(await open)await tx('readwrite',s=>s.delete(id));else mem.delete(id)}

// 사진 줄이기 (긴 변 1600px JPEG)
export async function shrink(file){
  const url=URL.createObjectURL(file);
  try{
    const im=new Image();im.src=url;await im.decode();
    const k=Math.min(1,1600/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement('canvas');
    c.width=Math.round(im.naturalWidth*k);c.height=Math.round(im.naturalHeight*k);
    c.getContext('2d').drawImage(im,0,0,c.width,c.height);
    return await new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error('toBlob')),'image/jpeg',.85));
  }finally{URL.revokeObjectURL(url)}
}
// 앱 카메라 화면(video)의 현재 장면
export function frame(video){
  const w=video.videoWidth,h=video.videoHeight,k=Math.min(1,1600/Math.max(w,h)),c=document.createElement('canvas');
  c.width=Math.round(w*k);c.height=Math.round(h*k);c.getContext('2d').drawImage(video,0,0,c.width,c.height);
  return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error('toBlob')),'image/jpeg',.88));
}
// JPEG EXIF 의 촬영 시각(DateTimeOriginal) → ms, 없으면 null
export async function shotAt(file){
  try{
    const d=new DataView(await file.slice(0,262144).arrayBuffer());
    if(d.getUint16(0)!==0xffd8)return null;
    let p=2;
    while(d.getUint16(p)!==0xffe1||d.getUint32(p+4)!==0x45786966){if(d.getUint8(p)!==0xff)return null;p+=2+d.getUint16(p+2)}
    const b=p+10,le=d.getUint16(b)===0x4949,u2=o=>d.getUint16(b+o,le),u4=o=>d.getUint32(b+o,le);
    const find=(o,tag)=>{for(let i=0,n=u2(o);i<n;i++)if(u2(o+2+i*12)===tag)return u4(o+2+i*12+8)};
    const ex=find(u4(4),0x8769),o=ex&&find(ex,0x9003);
    if(!o)return null;
    let s='';for(let i=0;i<19;i++)s+=String.fromCharCode(d.getUint8(b+o+i));
    const m=s.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/);
    const t=m&&new Date(+m[1],m[2]-1,+m[3],+m[4],+m[5],+m[6]).getTime();
    return t>0?t:null;
  }catch{return null}
}
const b64=b=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(b)});
export async function backup(){
  const v=[];for(const r of await all())v.push({...r,photo:r.photo?await b64(r.photo):null});
  return new Blob([JSON.stringify({app:'choco-metro',v:1,visits:v})],{type:'application/json'});
}
export async function restore(file){
  const j=JSON.parse(await file.text());
  if(j.app!=='choco-metro'||!Array.isArray(j.visits))throw new Error('format');
  const rows=[];
  for(const r of j.visits){
    if(typeof r.id!=='string'||!Number.isFinite(r.at)||typeof r.station!=='string'||r.photo!==null&&!/^data:image\/(jpeg|png|webp);base64,/.test(r.photo))throw new Error('format');
    const [h,d]=(r.photo??',').split(','),bin=atob(d);
    rows.push({id:r.id,at:r.at,station:r.station,exit:String(r.exit??''),shop:r.shop&&{name:String(r.shop.name??''),addr:String(r.shop.addr??''),lat:+r.shop.lat||0,lng:+r.shop.lng||0},memo:String(r.memo??''),photo:r.photo&&new Blob([Uint8Array.from(bin,c=>c.charCodeAt(0))],{type:h.slice(5,-7)})});
  }
  for(const r of rows)await put(r);
  return rows.length;
}
