# Vergleichstabellen (Markdown) aus den Ausgaben von messung.mjs: python3 messung_tabelle.py <messung.log> <alt> <neu>
#   z. B. python3 messung_tabelle.py messung.log 3.2.0 3.3.0
import re, sys
LOG,ALT,NEU=sys.argv[1:4]
R={}; cur=None
for l in open(LOG):
    m=re.match(r'(3\.\d\.0) (\w+) Menü ([\d.]+) s, Spielstart ([\d.]+) s, Fehler (\d+), Netz (\d+)',l)
    if m: cur=(m[2],m[1]); R[cur]={'menu':float(m[3]),'start':float(m[4])}; assert m[5]==m[6]=='0'; continue
    m=re.match(r'\s+(\S+): (\d+) ms .*?, (\d+) Aufrufe, (\d+)k',l)
    if m: R[cur][m[1]]=(int(m[2]),int(m[4]))
N={'Markt':'Markt, Mittag','Gasse':'Gasse, später Nachmittag','Tempel':'Vor dem Tempel','Wald':'Wald an der Alten Warte','Taverne':'Taverne, abends','Laden':'Laden','Schmiede':'Schmiede, abends','Kräuterhütte':'Kräuterhütte','Tempelraum':'Tempel innen','Stollen':'Stollen, Eingang','Stollen2':'Stollen, Halle','Gruft':'Gruft'}
Q=[('high','Hoch'),('medium','Mittel'),('low','Niedrig')]
f=lambda x:('±0' if x==0 else f'{x:+d}').replace('-','−')
pc=lambda a,b: f(round((b/a-1)*100))+' %'
t='| Szene | '+' | '.join(f'{n} (ms)' for _,n in Q)+' | Dreiecke „Hoch“ / „Niedrig“ (Tsd.) |\n|---|---|---|---|---|\n'
P={}
for k,n in N.items():
    c=[]
    for q,_ in Q:
        x,y=R[(q,ALT)][k],R[(q,NEU)][k]; c.append(f'{x[0]} → {y[0]} ({pc(x[0],y[0])})'); P[(q,k)]=round((y[0]/x[0]-1)*100)
    t+=f'| {n} | '+' | '.join(c)+' | '+' / '.join(f"{R[(q,ALT)][k][1]} → {R[(q,NEU)][k][1]}" for q in ('high','low'))+' |\n'
d=lambda v:f'{v:.1f}'.replace('.',',')
t+='| Start bis Menü (s) | '+' | '.join(f"{d(R[(q,ALT)]['menu'])} → {d(R[(q,NEU)]['menu'])}" for q,_ in Q)+' | |\n| Neues Spiel (s) | '+' | '.join(f"{d(R[(q,ALT)]['start'])} → {d(R[(q,NEU)]['start'])}" for q,_ in Q)+' | |'
G=[('Dorf',['Markt','Gasse','Tempel']),('Wald an der Alten Warte',['Wald']),('Innenräume',['Taverne','Laden','Schmiede','Kräuterhütte','Tempelraum']),('Gruft und Stollen',['Gruft','Stollen','Stollen2'])]
def sp(q,ks):
    v=[P[(q,k)] for k in ks]; a,b=min(v),max(v); return f'{f(a)} %' if a==b else f'{f(a)} bis {f(b)} %'
k=f'| Bildzeit gegen {ALT} | Hoch | Mittel | Niedrig |\n|---|---|---|---|\n'+'\n'.join(f'| {n} | '+' | '.join(sp(q,ks) for q,_ in Q)+' |' for n,ks in G)
print(k); print(); print(t)
