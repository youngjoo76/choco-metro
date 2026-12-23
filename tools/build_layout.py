"""subway.json(OSM) -> network.json : 역/노선/노선도 좌표와 라벨 위치.
usage: build_layout.py subway.json infra.parquet out.json"""
import json,sys,math,collections
import numpy as np, pyarrow.parquet as pq
src,infra,out=sys.argv[1:4]
d=json.load(open(src))
COL={'1':'#0052A4','2':'#00A84D','3':'#EF7C1C','4':'#00A5DE','5':'#996CAC','6':'#CD7C2F','7':'#747F00','8':'#E6186C','9':'#BDB092','arex':'#0090D2','gyeongui':'#77C4A3','gyeongchun':'#178C72','suin':'#F5B400','shinbundang':'#D4003B','gyeonggang':'#2B5FC4','seohae':'#8FC31F','gtx-a':'#9A6292','incheon1':'#7CA8D5','incheon2':'#ED8B00','ui-sinseol':'#B7C452','sillim':'#6789CA','gimpo':'#AD8602','yongin':'#56AD2D','uijeongbu':'#FDA600'}
lines=[{'id':l['id'],'ko':l['ko'].replace('·',''),'c':COL[l['id']]} for l in d['lines'] if l['id'] in COL]
S={}
for s in d['stations']:
    L=[l for l in s['lines'] if l in COL]
    if L: S[s['ko']]=dict(n=s['ko'],en=s['en'],lat=s['lat'],lng=s['lon'],l=L)
# 이름만 같은 다른 역을 분리 (좌표는 Overture/OSM 역 지점에서 가져온다)
pts=collections.defaultdict(list)
for i in pq.read_table(infra,columns=['names','bbox','class']).to_pylist():
    if i['class'] in('subway_station','railway_station') and i['names']:
        pts[i['names']['primary'].removesuffix('역')].append((i['bbox']['ymin'],i['bbox']['xmin']))
def near(name,lat,lng):
    p=min(pts[name],key=lambda q:math.hypot(q[0]-lat,(q[1]-lng)*.79)); assert math.hypot(p[0]-lat,p[1]-lng)<.012,(name,p); return p
def split(name,line,new,a,b):
    p=S[name]; q=dict(p,n=new,l=[line]); p['l']=[x for x in p['l'] if x!=line]
    p['lat'],p['lng']=near(name,*a); q['lat'],q['lng']=near(name,*b); S[new]=q
split('신촌','gyeongui','신촌(경의중앙선)',(37.5552,126.9369),(37.5598,126.9423))
split('양평','gyeongui','양평(경의중앙선)',(37.5256,126.8861),(37.4928,127.4917))
def nm(n,l): return n+'(경의중앙선)' if l=='gyeongui' and n in('신촌','양평') else n
E={}
for e in d['edges']:
    if e['express'] or e['line'] not in COL: continue
    a,b=nm(e['from'],e['line']),nm(e['to'],e['line'])
    if a==b: continue
    E.setdefault((min(a,b),max(a,b)),[]) 
    if e['line'] not in E[(min(a,b),max(a,b))]: E[(min(a,b),max(a,b))].append(e['line'])
# 급행 등으로 중간 역을 건너뛰는 변 제거: 2~3구간짜리 우회로가 있고, 그 우회로의 어느 구간보다도 긴 변
def km(a,b): return math.hypot((S[a]['lat']-S[b]['lat'])*111.2,(S[a]['lng']-S[b]['lng'])*88.3)
def shortcut(a,b,l):
    adj=collections.defaultdict(set)
    for (x,y),L in E.items():
        if l in L and (x,y)!=(a,b) and km(x,y)<km(a,b): adj[x].add(y);adj[y].add(x)
    front={a}
    for _ in range(3):
        front={y for x in front for y in adj[x]}
        if b in front: return True
    return False
for k in sorted(E,key=lambda k:-km(*k)):
    for l in list(E[k]):
        if l not in('2','6') and shortcut(*k,l): print('drop',k,l); E[k].remove(l)
    if not E[k]: del E[k]
S['서울역']=S.pop('서울'); S['서울역']['n']='서울역'
E={tuple(sorted('서울역' if x=='서울' else x for x in k)):v for k,v in E.items()}
for k in list(E):
    for l in list(E[k]):
        if l!='2' and shortcut(*k,l): print('drop',k,l); E[k].remove(l)
    if not E[k]: del E[k]
N=sorted(S); ix={n:i for i,n in enumerate(N)}; st=[S[n] for n in N]
P=np.array([((s['lng']-126.985)*88.3,-(s['lat']-37.545)*111.2) for s in st])
r=np.hypot(*P.T); R=16*np.log1p(r/6)          # 도심은 넓게, 외곽은 좁게
P=P/np.maximum(r,1e-6)[:,None]*R[:,None]*1.55
K=np.array([(ix[a],ix[b]) for a,b in E]); a,b=K.T
v=P[b]-P[a]; ang=np.round(np.arctan2(v[:,1],v[:,0])/(math.pi/4))*(math.pi/4)
deg=np.bincount(K.ravel(),minlength=len(N)); P0=P.copy(); n=len(N)
for it in range(1500):
    t=it/1500; F=np.zeros_like(P)
    if it%150==0:
        # 차수 2 역에서는 앞뒤 구간의 평균 방향을 써서 직선을 길게 유지
        v=P[b]-P[a]; ln=np.hypot(*v.T); inc=collections.defaultdict(list)
        for e,(x,y) in enumerate(K): inc[x].append((e,1)); inc[y].append((e,-1))
        w=v.copy()
        for x,L in inc.items():
            if len(L)==2:
                (e,s1),(f,s2)=L; w[e]-=.6*s1*s2*v[f]; w[f]-=.6*s1*s2*v[e]
        ang=np.round(np.arctan2(w[:,1],w[:,0])/(math.pi/4))*(math.pi/4)
    u=np.c_[np.cos(ang),np.sin(ang)]; v=P[b]-P[a]; ln=np.clip((v*u).sum(1),1.3,2)
    g=(u*ln[:,None]-v)*(.12+.2*t); np.add.at(F,b,g); np.add.at(F,a,-g)
    D=P[:,None]-P[None]; q=np.hypot(D[...,0],D[...,1])+np.eye(n)*9; m=np.clip(1.4-q,0,None)/q*.25
    F+=(D*m[...,None]).sum(1); F+=(P0-P)*.004*(1-t)
    P+=F/np.maximum(deg,1)[:,None]**.5
P=(P-P.min(0)+1.5)*40; W,H=(P.max(0)+70).tolist()
# 라벨: 8방향 중 역/선/다른 라벨과 가장 덜 겹치는 곳
segs=np.concatenate([np.linspace(P[x],P[y],9) for x,y in K]); boxes=[]
order=sorted(range(n),key=lambda i:-len(st[i]['l']))
for i in order:
    s=st[i]; x,y=P[i]; w=len(s['n'].split('(')[0])*11.5; best=None
    for pref,(dx,dy,an) in enumerate([(10,4,'s'),(-10,4,'e'),(0,-11,'m'),(0,20,'m'),(8,-7,'s'),(8,15,'s'),(-8,-7,'e'),(-8,15,'e')]):
        x0=x+dx-(w if an=='e' else w/2 if an=='m' else 0); y0=y+dy-10; x1,y1=x0+w,y0+13
        c=pref*.05+sum(3*max(0,min(x1,q[2])-max(x0,q[0]))*max(0,min(y1,q[3])-max(y0,q[1]))/40 for q in boxes)
        c+=((segs[:,0]>x0)&(segs[:,0]<x1)&(segs[:,1]>y0)&(segs[:,1]<y1)).sum()*.6
        if best is None or c<best[0]: best=(c,dx,dy,an,(x0,y0,x1,y1))
    boxes.append(best[4]); s['x'],s['y']=round(x,1),round(y,1); s['t']=[best[1],best[2],best[3]]
for s in st: s['lat']=round(s['lat'],6); s['lng']=round(s['lng'],6); s['l'].sort(key=[l['id'] for l in lines].index)
json.dump({'src':d['source'],'at':d['generatedAt'][:10],'w':round(W),'h':round(H),'lines':lines,'stations':st,'edges':[[ix[k[0]],ix[k[1]],v] for k,v in E.items()]},open(out,'w'),ensure_ascii=False,separators=(',',':'))
print(len(st),len(E),W,H)
