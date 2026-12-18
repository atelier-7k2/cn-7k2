import sys,os
d=os.path.dirname(os.path.abspath(__file__))
r=lambda f:open(os.path.join(d,f),encoding='utf-8').read()
h=r('shell.html').replace('/*CSS*/',r('style.css')).replace('/*ENGINE*/',r('engine.js')).replace('/*UI*/',r('ui.js'))
out=sys.argv[1]; os.makedirs(os.path.dirname(out),exist_ok=True)
open(out,'w',encoding='utf-8').write(h); print(len(h),'octets')
