import re,glob,sys,os
D='src/data/dialogs/'
files=sorted(f for f in glob.glob(D+'*.ts') if not f.endswith(('index.ts','hurdles.ts')))
pat_paren=re.compile(r"\(([^()]*)\)")
sub2=re.compile(r"\b(du|ihr|euch|gemeinsam|zusammen)\b", re.I)
claims=re.compile(r"\b(Du bist|du bist|Du hast|du hast|Du warst|du warst|Du kommst|du kamst|Halt kurz|halt kurz|Du siehst aus|fass mal mit an|Fass mal mit an)\b")
tot=0
for f in files:
    s=open(f,encoding='utf-8').read()
    name=os.path.basename(f)[:-3]
    for m in re.finditer(r"text: '((?:[^'\\]|\\.)*)'", s):
        t=m.group(1)
        pre=s[:m.start()]
        # nur NPC-Texte (in text: [ ... ] oder node.text), keine Optionen: Optionen stehen in Zeilen mit goto/conditions nach text
        line_start=pre.rfind('\n')+1
        line=s[line_start:s.find('\n',m.end())]
        is_option = line.strip().startswith('{ text:') and ('goto' in line or 'effects' in line or 'conditions' in line) and 'when:' not in line
        if is_option: continue
        node=re.findall(r"\n    ([a-zA-Z_0-9]+): \{", pre)
        node=node[-1] if node else '?'
        hits=[]
        for pm in pat_paren.finditer(t):
            if sub2.search(pm.group(1)): hits.append('P:('+pm.group(1)[:110]+')')
        for cm in claims.finditer(t):
            a=max(0,cm.start()-30); hits.append('C:…'+t[a:cm.end()+60]+'…')
        if hits:
            tot+=1
            if len(sys.argv)>1 and sys.argv[1]!='all' and name not in sys.argv[1:]: continue
            print(f"{name}.{node}:"); 
            for h in hits: print('    ',h[:200])
print('Treffer gesamt',tot)
