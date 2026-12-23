"""출구(Daylight/OSM) + 메가커피(Overture/AllThePlaces) + 도로(Overture) 를 역에 붙인다.
usage: build_data.py network.json exits_dir places.parquet seg.parquet out_dir"""
import json,sys,math,re,glob,collections
import numpy as np, pyarrow.parquet as pq, pyarrow.compute as pc, shapely
from shapely.geometry import box
net,exd,places,seg,out=sys.argv[1:6]
st=json.load(open(net))['stations']; R=200
KY=111195.; KX=KY*math.cos(math.radians(37.5))
xy=lambda lng,lat:np.c_[np.asarray(lng)*KX,np.asarray(lat)*KY]
T=xy([s['lng'] for s in st],[s['lat'] for s in st]); byname=collections.defaultdict(list)
for i,s in enumerate(st): byname[s['n'].split('(')[0].removesuffix('역')].append(i)
# --- 매장: 브랜드명으로 고르고 25m 이내 중복 제거
rx=re.compile(r'메가\s*(엠지씨|MGC)?\s*커피|mega\s*(mgc)?\s*coffee|메가\s*MGC',re.I); M=[]
for p in pq.read_table(places).to_pylist():
    n=(p['names'] or {}).get('primary') or ''
    if rx.search(n):
        a=((p['addresses'] or [{}])[0].get('freeform') or '').strip()
        M.append((p['sources'][0]['dataset']!='AllThePlaces',-p['confidence'],n,p['bbox']['xmin'],p['bbox']['ymin'],a))
M.sort(); X=xy([m[3] for m in M],[m[4] for m in M]); keep=[]
for i in range(len(M)):
    if not any(np.hypot(*(X[i]-X[j]))<25 for j in keep if abs(X[i][0]-X[j][0])<25): keep.append(i)
M=[M[i] for i in keep]; X=X[keep]; print('매장',len(M),'주소없음',sum(not m[5] for m in M))
# --- 출구
E={}
for f in glob.glob(exd+'/*.json'):
    for i,lng,lat,t in json.load(open(f)): E[i]=(lng,lat,t)
ex=[[] for _ in st]; lost=0
for lng,lat,t in E.values():
    p=xy([lng],[lat])[0]; d=np.hypot(*(T-p).T); k=int(d.argmin())
    m=re.search(r'([가-힣0-9.·]+?)역',t.get('name','')+' '+t.get('description','')); j=min(byname.get(m[1]) or [None],key=lambda i:d[i] if i is not None else 0) if m else None
    if j is not None and d[j]<800: k=j
    if d[k]>(800 if k==j else 450): lost+=1; continue
    m=re.search(r'역\s*(\d+(?:-\d+)?)\s*번\s*출',t.get('name','')); named=k==j
    ref=(m[1] if m else '') or t.get('ref') or t.get('local_ref') or ''
    if not ref:
        m=re.search(r'(\d+(?:-\d+)?)\s*번?\s*(?:출구|출입구)?',t.get('name','')); ref=m[1] if m else ''
    ref=re.sub(r'\s*번?\s*(출구|출입구)$','',ref).strip()[:6]
    if any(e[0]==ref and np.hypot(*(xy([e[1]],[e[2]])[0]-p))<(60 if ref else 15) for e in ex[k]): continue
    ex[k].append((ref,lng,lat,named))
# 같은 번호가 겹치면 역 이름이 적힌 출구를 믿고, 이름 없는 점은 버린다
for k,L in enumerate(ex): ex[k]=[e for e in L if e[3] or not e[0] or not any(o[3] and o[0]==e[0] for o in L)]
num=lambda r:(tuple(int(x) for x in re.findall(r'\d+',r)) or (999,),r)
used={}; info=[]
def sid(i):
    return used.setdefault(i,len(used))
for k,s in enumerate(st):
    ex[k].sort(key=lambda e:num(e[0])); A=[]
    if ex[k]:
        P=xy([e[1] for e in ex[k]],[e[2] for e in ex[k]]); D=np.hypot(X[:,0,None]-P[:,0],X[:,1,None]-P[:,1])
        for i in np.where(D.min(1)<=600)[0]: A.append((float(D[i].min()),int(i)))
    else:
        D=np.hypot(*(X-T[k]).T); A=[(float(D[i]),int(i)) for i in np.where(D<=600)[0]]
    A.sort(); n=sum(a[0]<=R for a in A) if ex[k] else 0
    info.append({'e':[[e[0],round(e[1],6),round(e[2],6)] for e in ex[k]],'c':n,'m':[sid(i) for _,i in A[:max(n,8)]]})
S=[None]*len(used)
for i,j in used.items(): S[j]=[round(M[i][3],6),round(M[i][4],6),M[i][5]]
date=max(s['update_time'][:10] for p in pq.read_table(places,columns=['names','sources']).slice(0,200000).to_pylist() if p['names'] and rx.search(p['names']['primary'] or '') for s in p['sources'] if s['dataset']=='AllThePlaces')
json.dump({'at':date,'stores':S,'st':info},open(out+'/stores.json','w'),ensure_ascii=False,separators=(',',':'))
# --- 역 주변 도로 (내장 지도): 좌표는 역 중심에서의 m 정수
t=pq.read_table(seg); b=t['bbox']; g=shapely.from_wkb(t['geometry'].combine_chunks().to_numpy(zero_copy_only=False))
cl=t['class'].to_pylist(); sub=t['subtype'].to_pylist(); nm=[(n or {}).get('primary') for n in t['names'].to_pylist()]
W={'motorway':4,'trunk':4,'primary':4,'secondary':3,'tertiary':2,'residential':1,'unclassified':1,'living_street':1,'service':0,'pedestrian':0,'footway':0,'steps':0}
ok=[i for i in range(len(g)) if sub[i]=='road' and cl[i] in W and cl[i] not in('steps','footway')]
tree=shapely.STRtree(g[ok]); tot=0; chunks=collections.defaultdict(dict)
for k,s in enumerate(st):
    P=info[k]['e'] or [['',s['lng'],s['lat']]]
    x0,x1=min(p[1] for p in P)-300/KX,max(p[1] for p in P)+300/KX; y0,y1=min(p[2] for p in P)-300/KY,max(p[2] for p in P)+300/KY
    bx=box(x0,y0,x1,y1); L=[]
    for q in tree.query(bx,predicate='intersects'):
        i=ok[q]; c=g[i].intersection(bx).simplify(1.5/KX)
        for l in getattr(c,'geoms',[c]):
            if l.geom_type!='LineString' or l.length*KX<8: continue
            a=[]; px=py=0
            for lng,lat in l.coords:
                x,y=round((lng-s['lng'])*KX),round((s['lat']-lat)*KY); a+=[x-px,y-py]; px,py=x,y
            w=W[cl[i]]; L.append([w,nm[i] if w>=1 and nm[i] else 0,*a])
    chunks[k//22][k]=L
for c,v in chunks.items(): json.dump(v,open(f'{out}/roads-{c}.json','w'),ensure_ascii=False,separators=(',',':'))
print('출구',sum(map(len,ex)),'/',len(E),'미배정',lost,'출구없는 역',[s['n'] for s,i in zip(st,info) if not i['e']])
print('200m 이내 역',sum(i['c']>0 for i in info),'합',sum(i['c'] for i in info),'top',sorted(((i['c'],s['n']) for s,i in zip(st,info)),reverse=True)[:12], date)
