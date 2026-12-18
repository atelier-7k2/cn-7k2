import sys,os
d=os.path.dirname(os.path.abspath(__file__))
r=lambda f:open(os.path.join(d,f),encoding='utf-8').read()
import base64
def face(f,w,st):
    b=base64.b64encode(open(os.path.join(d,'fonts',f),'rb').read()).decode()
    return "@font-face{font-family:'Bodoni Moda';font-style:%s;font-weight:%s;font-display:swap;src:url(data:font/woff2;base64,%s) format('woff2')}"%(st,w,b)
fonts=face('bodoni-moda-latin-400-normal.woff2',400,'normal')+face('bodoni-moda-latin-500-normal.woff2',500,'normal')+face('bodoni-moda-latin-400-italic.woff2',400,'italic')
h=r('shell.html').replace('/*CSS*/',r('style.css')).replace('/*ENGINE*/',r('engine.js')).replace('/*UI*/',r('ui.js')).replace('/*FONTS*/',fonts)
out=sys.argv[1]; os.makedirs(os.path.dirname(out),exist_ok=True)
open(out,'w',encoding='utf-8').write(h); print(len(h),'octets')
import re,json
v=re.search(r"VERSION='([0-9.]+)'",r('ui.js')).group(1)
open(os.path.join(os.path.dirname(out),'version.json'),'w').write(json.dumps({'version':v})+'\n'); print('version',v)
