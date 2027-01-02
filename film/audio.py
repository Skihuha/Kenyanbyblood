# Original score and effects for the film. 120 bpm, C major pentatonic, everything made from sine waves and noise.
import numpy as np,wave
SR=48000;D=52.0;N=int(SR*D);L=np.zeros(N);R=np.zeros(N);rs=np.random.default_rng(4);wet=np.zeros((2,N))
def put(x,t,g=1,pan=0,rv=0):
    i=int(t*SR)
    if i<0:x=x[-i:];i=0
    n=min(len(x),N-i)
    if n<=0:return
    a=(pan+1)*np.pi/4;L[i:i+n]+=x[:n]*g*np.cos(a)*1.2;R[i:i+n]+=x[:n]*g*np.sin(a)*1.2
    if rv:wet[0,i:i+n]+=x[:n]*g*rv*np.cos(a);wet[1,i:i+n]+=x[:n]*g*rv*np.sin(a)
T=lambda d:np.arange(int(SR*d))/SR
F=lambda m:440*2**((m-69)/12)
def filt(x,lo=0,hi=24000):
    f=np.fft.rfft(x,len(x)*2);q=np.fft.rfftfreq(len(x)*2,1/SR);f*=1/(1+(q/hi)**4);
    if lo:f*=1/(1+(lo/np.maximum(q,1))**4)
    return np.fft.irfft(f)[:len(x)]
def env(n,a,r):e=np.ones(n);a=int(a*SR);r=int(r*SR);e[:a]=np.linspace(0,1,a);e[-r:]*=np.linspace(1,0,r)**1.5;return e
def mar(m,d=.9):# warm marimba / kalimba
    t=T(d);f=F(m);return(np.sin(2*np.pi*f*t)*np.exp(-t*5.5)+.35*np.sin(2*np.pi*f*3.93*t)*np.exp(-t*17)+.18*np.sin(2*np.pi*f*9.5*t)*np.exp(-t*42)+.25*np.sin(2*np.pi*f*2*t)*np.exp(-t*9))*np.minimum(1,t/.002)
def bell(m,d=1.6):t=T(d);f=F(m);return sum(a*np.sin(2*np.pi*f*k*t)*np.exp(-t*q) for k,a,q in[(1,.6,3),(2.01,.35,4.2),(3.02,.2,6),(4.2,.1,9)])*np.minimum(1,t/.003)
def pad(ms,d):
    t=T(d);x=0
    for m in ms:
        for de in(-.07,.06,.0):x=x+sum(np.sin(2*np.pi*F(m+de)*k*t+rs.random()*6)/k**1.7 for k in(1,2,3,4,5))
    return filt(x/len(ms)/3,120,2400)*env(len(t),.18,.35)
def bass(m,d=.42):t=T(d);f=F(m);x=np.sin(2*np.pi*f*t)+.35*np.sin(4*np.pi*f*t)+.12*np.sin(6*np.pi*f*t);return np.tanh(x*1.3)*env(len(t),.006,.12)*np.exp(-t*2.2)
def kick(g=1):t=T(.34);return np.sin(2*np.pi*(46*t+(120/28)*(1-np.exp(-28*t))))*np.exp(-t*9)*g+.25*filt(rs.standard_normal(len(t)),800,6000)*np.exp(-t*220)
def shaker():t=T(.09);return filt(rs.standard_normal(len(t)),5200,15000)*np.sin(np.pi*np.minimum(1,t/.09))**1.5
def clap():
    t=T(.24);x=filt(rs.standard_normal(len(t)),900,6500);e=np.exp(-t*24)*.8
    for o in(0,.011,.022):e+=np.where(t>=o,np.exp(-(t-o)*190),0)
    return x*e
def conga(m,d=.28):t=T(d);f=F(m);return np.sin(2*np.pi*(f*t+2.2*(1-np.exp(-34*t))))*np.exp(-t*13)+.12*filt(rs.standard_normal(len(t)),900,4500)*np.exp(-t*110)
def heart(t0,g=1):
    for o,k in((0,1),(.2,.7)):
        t=T(.3);put(np.sin(2*np.pi*(44*t+1.1*(1-np.exp(-30*t))))*np.exp(-t*11)*np.minimum(1,t/.004),t0+o,.95*g*k,0,.12)
def whoosh(t0,d=.6,g=.3,up=True,pan=(-.6,.6)):
    n=int(d*SR);x=rs.standard_normal(n);t=np.linspace(0,1,n);out=np.zeros(n);B=14
    for b in range(B):
        c=350*2**(b/B*4.6);w=np.exp(-((np.log2(c/350)/4.6-(t if up else 1-t))**2)*16);out+=filt(x,c*.7,c*1.4)*w
    out*=np.sin(np.pi*t**(1.4 if up else .7))**1.6;i=int(t0*SR);p=np.linspace(*pan,n);m=min(n,N-i);a=(p+1)*np.pi/4
    L[i:i+m]+=(out*np.cos(a)*g*2)[:m];R[i:i+m]+=(out*np.sin(a)*g*2)[:m]
def plop(t0,m=76,g=.4,pan=0):t=T(.13);f=F(m);put(np.sin(2*np.pi*(f*t+f*.02*np.exp(t*18)))*np.exp(-t*30)*np.minimum(1,t/.002),t0,g,pan,.25)
def click(t0,g=.25):t=T(.035);put(filt(rs.standard_normal(len(t)),1500,8000)*np.exp(-t*190)+.5*np.sin(2*np.pi*1900*t)*np.exp(-t*210),t0,g,.15)
def tap(t0):t=T(.07);put(np.sin(2*np.pi*(620*t))*np.exp(-t*70),t0,.32);click(t0,.2)
def chime(t0,ms,g=.22,st=.09):
    for i,m in enumerate(ms):put(bell(m),t0+i*st,g,-.2+.4*i/len(ms),.4)
def noise(t0,d,a,b,g,pan=0):t=T(d);put(filt(rs.standard_normal(len(t)),a,b)*np.sin(np.pi*np.minimum(1,t/d))**.7*np.exp(-t/d*2),t0,g,pan,.08)
def steps(t0,every,n,g=.2):[put(filt(rs.standard_normal(3600),200,1700)*np.exp(-T(.075)*60),t0+i*every,g,(-.15,.15)[i%2]) for i in range(n)]
def bellhit(t0):t=T(.2);put(np.sin(2*np.pi*2400*t)*np.exp(-t*32)+.5*np.sin(2*np.pi*3900*t)*np.exp(-t*45),t0,.12,.1,.2)
def thud(t0,g=.5):t=T(.14);put(np.sin(2*np.pi*(95*t-120*t*t))*np.exp(-t*28)+.3*filt(rs.standard_normal(len(t)),300,1800)*np.exp(-t*50),t0,g,.1,.1)
def beep(t0,g=.12):t=T(.11);put(np.sin(2*np.pi*1760*t)*env(len(t),.004,.02),t0,g,.2,.2)
# ---- picture sounds
whoosh(0,.44,.16,False,(0,0));plop(.43,64,.7);[plop(.5+i*.035,70+(i*5)%14,.15,(-.6+i*.12)) for i in range(9)]
[plop(.88+i*.045,[72,76,79,84][i],.24,.35) for i in range(4)];[put(mar([60,62,64,67,69,72,74,76][i%8]+12,.5),1.0+i*.022,.07,-.5+i*.035,.4) for i in range(23)]
heart(2.0,1);chime(1.5,[72,79,84],.13);whoosh(2.55,.5,.2,False,(.3,0));plop(2.92,52,.6);whoosh(3.1,1.2,.28,True,(-.4,.5));tap(4.25);whoosh(4.4,.45,.2)
[plop(4.5+i*.055,[72,74,76,79,81,84,86,88][i],.2,.1+i*.09) for i in range(8)]
tap(6.12);whoosh(6.18,.3,.1);tap(6.72);[click(6.55+i*.075,.16) for i in range(9)];[click(7.05+i*.075,.12) for i in range(7)];tap(7.72);tap(8.95);whoosh(8.5,.5,.24);plop(8.75,57,.55)
[whoosh(9+i*.5,.4,.1,True,(-.5,.5)) for i in range(4)];tap(11.02);whoosh(11.05,.4,.17,False);tap(11.5);tap(12.3);chime(12.42,[72,76,79,84],.2);chime(12.62,[88],.12);chime(12.9,[86],.12);whoosh(13.0,.55,.3)
steps(13.5,.354,11);steps(3.2,.18,5,.16);whoosh(3.5,.8,.22);thud(4.28,.4);plop(4.36,60,.3);noise(14.52,.07,1800,6000,.5);noise(14.66,.05,900,3000,.3);noise(14.74,.05,900,3000,.25);[plop(15.18+i*.11,48-i*2,.3) for i in range(2)];bellhit(15.53);noise(16.24,.16,400,2500,.4)
for x in(2.2,6.6,11):
    a=(x+4.8)/6.55+13.42;chime(a,[79,86],.15,.07);t=T(.12);put(filt(rs.standard_normal(len(t)),200,1400)*np.exp(-t*38),a,.4)
pass
t=T(.5);put(np.sin(2*np.pi*(170*t+22*np.sin(2*np.pi*3*t)/6))*.1*env(len(t),.1,.2),16.3,.3);whoosh(17.0,.95,.34,True,(-.3,.3))
steps(17.95,.296,26,.13);[click(18.42+i*.675,.12) for i in range(11)]
def horn(t0,p):
    for o,m in((0,69),(.13,73),(.26,76)):t=T(.12);put(sum(np.sin(2*np.pi*F(m)*k*t)/k for k in(1,2,3))*env(len(t),.01,.04),t0+o,.045,p,.3)
horn(21.5,.6);horn(23.6,-.3);chime(25.8,[72,76,79,84,88],.2,.07);whoosh(26.15,.5,.26);whoosh(26.55,.4,.16);chime(27.65,[84,91],.24,.13);whoosh(29.1,.5,.24);heart(30.5,.9);heart(31.5,.9);
t=T(1.6);put(np.sin(2*np.pi*(170*t+70*t*t))*.12*env(len(t),.2,.3)*(1+.5*np.sin(2*np.pi*11*t)),29.8,.35);whoosh(31.65,.5,.26)
for i,m in enumerate([72,76,79,84]):a=32+[.12,1.3,4.35,6.05][i];put(bell(m),a,.24,.2,.4);put(kick(.5),a,.3)
noise(32.45,.25,500,3000,.2);thud(33.03,.55);click(33.08,.3);click(33.2,.2);steps(33.35,.3,4,.18);thud(34.72,.4);noise(34.82,.24,300,1800,.35);thud(35.06,.6)
t=T(1.5);put((np.sin(2*np.pi*(62*t+14*t*t))+.5*np.sin(2*np.pi*(124*t+28*t*t))+.25*filt(rs.standard_normal(len(t)),80,500))*env(len(t),.15,.5),35.05,.15,.2,.1);whoosh(35.7,.8,.2);noise(36.05,.3,700,3500,.15);beep(37.18,.2);chime(37.25,[84,91],.16);whoosh(37.4,.6,.16);click(38.15,.3);bellhit(38.16);heart(38.5,.7)
_p,_w=put,whoosh
OFF=4
_put=put
def put(x,t0,*a,**k):return _put(x,t0+OFF,*a,**k)
def whoosh(t0,*a,**k):return _w(t0+OFF,*a,**k)
whoosh(35.1,.6,.28);t=T(1.1);put(filt(rs.standard_normal(len(t)),300,5000)*(t/1.1)**2*.35,35.4,.35,0,.3);[plop(35.55+i*.055,60+i*1.5,.16,.3) for i in range(16)];[plop(36.65+i*.1,[79,81,84,86,88][i],.22,.35) for i in range(5)]
whoosh(38.2,.5,.26);[plop(38.55+i*.07,67+i*2,.24,-.5+i*.16) for i in range(7)];chime(40.4,[79,84],.13);[tap(38.9+.55+i*1.3) for i in range(3)];chime(41.7,[84,88],.12);whoosh(42.2,.75,.3,False,(.5,0));plop(43.0,55,.6)
[put(mar([60,62,64,67,69,72,74,76][i%8]+12,.5),43.3+i*.016,.07,-.5+i*.035,.4) for i in range(23)];heart(44.5,1);heart(45.5,.95);heart(46.5,.8)
steps(44.45,.3,3,.16)
put,whoosh=_p,_w
# ---- music
ch=[(48,[60,64,67,71]),(45,[60,64,67,69]),(41,[57,60,65,69]),(43,[59,62,67,69])]
pat=[(0,72),(.25,76),(.75,79),(1,76),(1.25,81),(1.75,79),(2,74),(2.25,76),(2.75,84),(3,79),(3.5,76)];M0=(L.copy(),R.copy());L[:]=0;R[:]=0
bar=0;t=4.5
while t<46.5:
    root,c=ch[(bar if bar<16 else (1,3)[bar-16] if bar<18 else bar-18+16)%4];full=t<13.4 or 17.4<t<29.4 or 35.4<t<37 or t>42.4;mid=not full;soft=29.4<t<32
    put(pad(c,2.15),t,.17 if not soft else .2,0,.3)
    for i in range(4):
        b=t+i*.5
        if not soft:put(kick(),b,.5 if full else .33)
        if full and i%2:put(clap(),b,.17,.05,.2)
    for i in range(16):
        if not soft:put(shaker(),t+i*.125+(.014 if i%2 else 0),(.075 if i%4==2 else .035)*(1 if full else .6),.35)
    for o,m in[(.375,55),(.75,60),(.875,60),(1.375,55),(1.625,62),(1.75,60)]:
        if full:put(conga(m),t+o,.15,-.4,.15)
    for o,k in[(0,1),(.375,.7),(.75,.85),(1.25,.8),(1.5,.6)]:put(bass(root if o!=1.25 else root+7),t+o,.27*k*(.5 if soft else 1))
    tr=[0,-3,-3,-1][(bar if bar<16 else (1,3)[bar-16] if bar<18 else bar-18+16)%4]
    pent=[60,62,64,67,69,72,74,76,79,81,84,86,88]
    for o,m in pat:
        q=min(pent,key=lambda p:abs(p-(m+tr)));put(mar(q),t+o*.5,.19 if full else .13,.25*np.sin(o*3),.3)
        if t>42.4 or 21.4<t<25.6:put(mar(q+12,.6),t+o*.5+.125,.06,-.45,.4)
    bar+=1;t+=2
put(pad([48,55,60,64,67],5.2),46.6,.24,0,.4);put(pad([53,60,65,69],.0+1.6),2.9,.13,0,.4);[put(mar(m,1.6),48.6+i*.25,.2,.1*i-.3,.5) for i,m in enumerate([72,76,79,84,88])];put(bell(84,2.5),50.0,.14,0,.6)
# gentle duck under the beat, then the room
g=np.ones(N);g[int(46.35*SR):int(46.6*SR)]=np.linspace(1,1,int(46.6*SR)-int(46.35*SR));L=L*g*.95+M0[0];R=R*g*.95+M0[1]
ir=rs.standard_normal((2,int(1.5*SR)))*np.exp(-T(1.5)*4.2);k=2**int(np.ceil(np.log2(N+ir.shape[1])))
for ch_,o in((0,L),(1,R)):w=np.fft.irfft(np.fft.rfft(wet[ch_],k)*np.fft.rfft(filt(ir[ch_],250,5500),k),k)[:N];o+=w*.028
x=np.stack([L,R],1);x=np.tanh(x*1.25)/1.05;x[-int(1.1*SR):]*=np.linspace(1,0,int(1.1*SR))[:,None]**1.4;x*=.89/np.abs(x).max()
w=wave.open('score.wav','wb');w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes((x*32767).astype('<i2').tobytes());w.close();print('rms dB',20*np.log10(np.sqrt((x**2).mean())))
