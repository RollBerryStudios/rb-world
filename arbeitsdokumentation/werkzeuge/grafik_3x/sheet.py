# Einzelbilder aus ./shots/ zu einem Bogen zusammensetzen: python3 sheet.py <bogen> <spalten> <name> …
import sys
from PIL import Image
out,cols=sys.argv[1],int(sys.argv[2]); fs=sys.argv[3:]
ims=[Image.open(f'shots/{f}.png').convert('RGB') for f in fs]
w,h=ims[0].size; rows=-(-len(ims)//cols)
W=Image.new('RGB',(w*cols,h*rows))
for i,im in enumerate(ims): W.paste(im,((i%cols)*w,(i//cols)*h))
W.save(f'shots/{out}.png')
