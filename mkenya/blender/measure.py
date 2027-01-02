"""python measure.py <out.npz> : finds where the two views of the picture were taken from, and where each feature of her face sits in space.
The points were read off the picture by hand (1312 x 1199 pixels); one symmetrical face has to explain both views. paint.py uses the result."""
import sys
import numpy as np; from scipy.optimize import least_squares; from scipy.spatial.transform import Rotation as Ro
N=None
# name: (3D guess on her left side, A near, A far, B near, B far)
L={'eye_in':((.022,-.078,1.468),(407,142),(379,142.5),(861,148),N),'eye_out':((.066,-.062,1.474),(439,134),(354,136),(890,139),(819,140)),'wing':((.078,-.052,1.480),(449,129.5),(347,131),(900,134),(811,131)),
'lash_top':((.046,-.085,1.486),(430,126.5),(361,128),(881,132),(822,132)),'lid_low':((.044,-.080,1.460),(424,140.5),(366,144),(876,144),(828,149.5)),
'brow_it':((.017,-.093,1.513),(400.5,108.5),(376,107.5),(848.5,113.5),(829.5,111)),'brow_ib':((.017,-.093,1.503),(402,116),(377,116),(851,121.5),(829.5,118.5)),'brow_pk':((.050,-.082,1.518),(430,103),(357,103.5),(881,108),(818,106)),'brow_tl':((.072,-.062,1.502),(449,117),(348,114),(900.5,122),(813.5,115)),
'wing_n':((.022,-.088,1.434),(407.5,164),(375.5,164),(858.5,171),N),'mouth':((.036,-.075,1.406),(426,180),(367,183),(879,186),(827,188)),
'subnas':((0,-.095,1.421),(390,173.5),N,(838,178.5),N),'lip_top':((0,-.098,1.409),(390,182),N,(838,189),N),'lip_mid':((0,-.094,1.397),(391,190),N,(840,196.5),N),'lip_bot':((0,-.093,1.379),(391,201.5),N,(842,208.5),N),'hairline':((0,-.085,1.560),(391,71.5),N,(847,74),N),
'ball':((0,-.112,1.440),(389,161),N,(834,167),N),'earring':((.095,.004,1.4275),(477.5,166),N,(945.5,170),N),'ear_top':((.10,.022,1.485),(496,129),N,(965,131),N),'chin':((0,-.075,1.352),(393,222),N,(850,230),N)}
K=list(L); X0=np.array([L[k][0] for k in K])
def cam(c): return c[0]*700, Ro.from_euler('yxz',c[1:4]).as_matrix(), c[4:6]
def proj(X,c): # view axes: right=+x, down=-z, depth y ; model x is image right for her left
    s,R,t=cam(c); P=np.stack([X[:,0],-X[:,2]+1.45,X[:,1]],1)@R.T; return s*P[:,:2]+t*100
def res(v):
    X=v[:len(K)*3].reshape(-1,3); r=[((X-X0)/[.010,.010,.010]).ravel()*.35, X[X0[:,0]==0,0]*3000]; M=X*[-1,1,1]
    for c,(n,f) in ((v[-12:-6],(1,2)),(v[-6:],(3,4))):
        for Y,j in ((X,n),(M,f)):
            i=[a for a,k in enumerate(K) if L[k][j] is not None]
            if i: r.append((proj(Y,c)[i]-np.array([L[K[a]][j] for a in i])).ravel())
    return np.concatenate(r)
best=None
for ya in (.1,.3,-.2):
    v0=np.r_[X0.ravel(),1,ya,0,0,3.95,1.5,1,ya*2 if ya>0 else -.5,0,0,8.6,1.56]; o=least_squares(res,v0)
    if best is None or o.cost<best.cost: best=o
v=best.x; X=v[:len(K)*3].reshape(-1,3); print('cost',best.cost)
for n,c in (('A',v[-12:-6]),('B',v[-6:])): print(n,'scale',c[0]*700,'yaw,pitch,roll',np.degrees(c[1:4]).round(1),'t',c[4:6]*100)
for k,a,b in zip(K,X0,X): print(f'{k:9s}',a,'->',b.round(4))
for j,c,m in ((1,v[-12:-6],1),(2,v[-12:-6],-1),(3,v[-6:],1),(4,v[-6:],-1)):
    q=proj(X*[m,1,1],c); print(j,' '.join(f"{k}:{(q[i]-L[k][j]).round(1)}" for i,k in enumerate(K) if L[k][j] is not None))
np.savez(sys.argv[1],X=X,K=K,A=v[-12:-6],B=v[-6:])
