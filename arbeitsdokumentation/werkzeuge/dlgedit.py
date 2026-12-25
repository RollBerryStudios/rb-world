import re
D='src/data/dialogs/'
class F:
    def __init__(self,name):
        self.p=D+name+'.ts'; self.s=open(self.p,encoding='utf-8').read(); self.name=name
    def node(self,nid,new):
        """Knoten (4 Leerzeichen eingerückt) vollständig ersetzen; new ohne abschließendes Komma/Zeilenende"""
        a=self.s.find(f"\n    {nid}: {{")
        assert a>=0,(self.name,nid)
        a+=1
        # einzeiliger Knoten?
        le=self.s.find('\n',a)
        line=self.s[a:le]
        if line.rstrip().endswith('},'):
            b=le+1
        else:
            b=self.s.find("\n    },\n",a); assert b>=0,(self.name,nid); b+=len("\n    },\n")
        self.s=self.s[:a]+new.rstrip('\n')+'\n'+self.s[b:]
    def add_nodes(self,new):
        assert self.s.endswith('  },\n};\n'); self.s=self.s[:-len('  },\n};\n')]+new+'  },\n};\n'
    def rep(self,old,new,count=1):
        assert self.s.count(old)==count,(self.name,old[:70],self.s.count(old)); self.s=self.s.replace(old,new)
    def hub(self,new):
        a=self.s.index('const hub = (): DialogOption[] => [\n'); b=self.s.index('\n];\n',a)+len('\n];\n')
        self.s=self.s[:a]+'const hub = (): DialogOption[] => [\n'+new.rstrip('\n')+'\n];\n'+self.s[b:]
    def hubtext(self):
        a=self.s.index('const hub = (): DialogOption[] => [\n'); b=self.s.index('\n];\n',a)
        return self.s[a+len('const hub = (): DialogOption[] => [\n'):b]
    def save(self): open(self.p,'w',encoding='utf-8').write(self.s)
