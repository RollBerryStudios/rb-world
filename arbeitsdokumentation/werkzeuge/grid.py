import sys
from PIL import Image
out=sys.argv[1]; cols=int(sys.argv[2]); scale=float(sys.argv[3]); files=sys.argv[4:]
ims=[Image.open(f).convert('RGB') for f in files]
ims=[i.resize((int(i.width*scale),int(i.height*scale)),Image.LANCZOS) for i in ims]
w=ims[0].width; h=ims[0].height; rows=(len(ims)+cols-1)//cols
sh=Image.new('RGB',(w*cols,h*rows))
for n,i in enumerate(ims): sh.paste(i,((n%cols)*w,(n//cols)*h))
sh.save(out,quality=88); print(sh.size)
