import numpy as np
def read(fn):
    b=open(fn,'rb').read(); i=b.index(b'\n\n')+2; j=b.index(b'\n',i); w=b[i:j].split(); H,W=int(w[1]),int(w[3]); p=j+1
    out=np.zeros((H,W,4),np.uint8)
    for y in range(H):
        assert b[p]==2 and b[p+1]==2; p+=4
        for c in range(4):
            x=0
            while x<W:
                n=b[p]; p+=1
                if n>128: out[y,x:x+n-128,c]=b[p]; p+=1; x+=n-128
                else: out[y,x:x+n,c]=np.frombuffer(b,np.uint8,n,p); p+=n; x+=n
    e=out[...,3].astype(np.float32); return out[...,:3]*np.where(e>0,2.0**(e-136),0)[...,None]
