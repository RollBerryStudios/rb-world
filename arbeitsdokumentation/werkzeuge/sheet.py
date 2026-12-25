import sys
from PIL import Image
out=sys.argv[1]; scale=float(sys.argv[2]); files=sys.argv[3:]
ims=[Image.open(f).convert('RGB') for f in files]
ims=[i.resize((int(i.width*scale),int(i.height*scale)),Image.LANCZOS) for i in ims]
w=sum(i.width for i in ims); h=max(i.height for i in ims)
sh=Image.new('RGB',(w,h)); x=0
for i in ims: sh.paste(i,(x,0)); x+=i.width
sh.save(out,quality=88); print(sh.size)
