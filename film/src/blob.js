import * as T from 'three';import {brown,red,green} from '../logo.mjs';import {W as SW,H as SH,CX,CY} from './stage.js';
export const S=4,OX=CX-123*S,OY=CY-102.5*S; // logo space to screen
const C=160,Q=3,COL=6,N=28,NB=8;
const edt1=(f,n,d,v,z)=>{let k=0;v[0]=0;z[0]=-1e20;z[1]=1e20;for(let q=1;q<n;q++){let s;do{const r=v[k];s=(f[q]+q*q-f[r]-r*r)/(2*q-2*r)}while(s<=z[k]&&--k>-1);k++;v[k]=q;z[k]=s;z[k+1]=1e20}k=0;for(let q=0;q<n;q++){while(z[k+1]<q)k++;const r=v[k];d[q]=(q-r)*(q-r)+f[r]}};
const edt=(g,n)=>{const f=new Float64Array(n),d=new Float64Array(n),v=new Int32Array(n+1),z=new Float64Array(n+2);for(let x=0;x<n;x++){for(let y=0;y<n;y++)f[y]=g[y*n+x];edt1(f,n,d,v,z);for(let y=0;y<n;y++)g[y*n+x]=d[y]}for(let y=0;y<n;y++){for(let x=0;x<n;x++)f[x]=g[y*n+x];edt1(f,n,d,v,z);for(let x=0;x<n;x++)g[y*n+x]=d[x]}return g};
export function makeBlob(){
  const paths=[...red,...green,...brown],rows=Math.ceil(N/COL),W=COL*C,H=rows*C,data=new Float32Array(W*H),box=[];
  const svg=document.body.appendChild(document.createElementNS('http://www.w3.org/2000/svg','svg')),n=C*Q,cv=document.createElement('canvas');cv.width=cv.height=n;const g=cv.getContext('2d',{willReadFrequently:true});
  paths.forEach((d,i)=>{const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',d);svg.appendChild(p);const b=p.getBBox(),pad=5,z=Math.max(b.width,b.height)+2*pad,cx=b.x+b.width/2,cy=b.y+b.height/2;box.push([cx,cy,z,b.width,b.height]);
    g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,n,n);const k=n/z;g.setTransform(k,0,0,k,-(cx-z/2)*k,-(cy-z/2)*k);g.fill(new Path2D(d),'evenodd');const a=g.getImageData(0,0,n,n).data,o=new Float64Array(n*n),m=new Float64Array(n*n);for(let j=0;j<n*n;j++){const s=a[j*4+3]>127;o[j]=s?0:1e12;m[j]=s?1e12:0}edt(o,n);edt(m,n);
    const X=(i%COL)*C,Y=Math.floor(i/COL)*C;for(let y=0;y<C;y++)for(let x=0;x<C;x++){const j=(y*Q+1)*n+x*Q+1;data[(Y+y)*W+X+x]=(Math.sqrt(o[j])-Math.sqrt(m[j]))/k}});
  svg.remove();const tex=new T.DataTexture(data,W,H,T.RedFormat,T.FloatType);tex.minFilter=tex.magFilter=T.LinearFilter;tex.needsUpdate=true;
  const v4=(n)=>Array.from({length:n},()=>new T.Vector4()),U={A:{value:v4(N)},B:{value:v4(N)},X:{value:v4(NB)},Y:{value:v4(NB)},drop:{value:new T.Vector4()},k:{value:1},tex:{value:tex},dark:{value:0}};
  const vs='void main(){gl_Position=vec4(position.xy,0.,1.);}';
  const f1=`precision highp float;uniform vec4 A[${N}],B[${N}],X[${NB}],Y[${NB}],drop;uniform float k,dark;uniform sampler2D tex;
  float glyph(vec2 p,vec4 b,int i){vec2 q=(p-b.xy)/b.z+.5,c=clamp(q,.02,.98);vec2 cell=vec2(float(i%${COL}),float(i/${COL}));float d=texture2D(tex,(cell+c)/vec2(${COL}.,${rows}.)).r*${S}.*b.w;return d+length((q-c)*b.z);}
  float cap(vec2 p,float r1,float r2,float h){p.x=abs(p.x);float b=(r1-r2)/h,a=sqrt(1.-b*b),q=dot(p,vec2(-b,a));if(q<0.)return length(p)-r1;if(q>a*h)return length(p-vec2(0.,h))-r2;return dot(p,vec2(a,b))-r1;}
  void main(){vec2 p=vec2(gl_FragCoord.x,${SH}.-gl_FragCoord.y);float d[${N+NB+1}];float m=1e5;
  for(int i=0;i<${N};i++){d[i]=1e5;vec4 a=A[i];if(a.z<=0.&&a.w<=0.)continue;float c=length(p-a.xy)-a.z;if(a.w>0.&&c<m+260.)c=mix(c,glyph(p,B[i],i),a.w);d[i]=c;m=min(m,c);}
  for(int i=0;i<${NB};i++){int j=i+${N};d[j]=1e5;vec4 a=X[i];if(a.z<=0.)continue;vec2 q=p-a.xy;float s=sin(Y[i].z),c=cos(Y[i].z);q=mat2(c,-s,s,c)*q;vec2 w=abs(q)-a.zw+Y[i].x;d[j]=length(max(w,0.))+min(max(w.x,w.y),0.)-Y[i].x;m=min(m,d[j]);}
  d[${N+NB}]=1e5;if(drop.z>0.){d[${N+NB}]=cap(vec2(p.x-drop.x,drop.y-p.y),drop.z,drop.z*.12,max(drop.w,drop.z*.9));m=min(m,d[${N+NB}]);}
  float s=0.;vec3 col=vec3(0.);for(int i=0;i<${N+NB+1};i++){float w=exp(-min((d[i]-m)/k,60.));if(d[i]>9e4)w=0.;vec3 c=i<4?vec3(.761,.137,.157):i==4?vec3(.102,.659,.51):i<${N}?vec3(.478,.369,.357):i==${N+NB}?vec3(.80,.11,.12):(Y[i-${N}].y<.5?vec3(.075,.08,.09):Y[i-${N}].y<1.5?vec3(.863,.141,.122):vec3(0.,.4,0.));s+=w;col+=w*c;}
  col/=max(s,1e-6);gl_FragColor=vec4(mix(col,vec3(.065,.068,.075),dark),m-k*log(max(s,1.)));}`;
  const f2=`precision highp float;uniform sampler2D src;uniform float gloss,bev,alpha;
  void main(){vec2 u=gl_FragCoord.xy/vec2(${SW}.,${SH}.),e=1./vec2(${SW}.,${SH}.);vec4 c=texture2D(src,u);float d=c.a;
  #define H(o) (sqrt(max(0.,1.-pow(1.-clamp(-texture2D(src,u+(o)*e).a/bev,0.,1.),2.)))*bev)
  vec2 g=vec2(H(vec2(1.5,0.))-H(vec2(-1.5,0.)),H(vec2(0.,1.5))-H(vec2(0.,-1.5)))/3.;vec3 n=normalize(vec3(-g*1.1,1.));
  vec3 L=normalize(vec3(-.35,.75,.6)),h=normalize(L+vec3(0,0,1));float df=max(dot(n,L),0.),sp=pow(max(dot(n,h),0.),90.),sky=smoothstep(.35,.8,n.y)*(1.-smoothstep(.8,.98,n.y)),rim=pow(1.-n.z,2.);
  vec3 lit=c.rgb*(.5+.72*df)+vec3(1.)*sp*.9+vec3(1.)*sky*.32+c.rgb*rim*.35+vec3(.9,.95,1.)*smoothstep(-.6,-.9,n.y)*.10;vec3 col=mix(c.rgb,lit,gloss);
  float a=1.-smoothstep(-.7,.7,d);float sh=0.;for(int i=0;i<5;i++)sh+=smoothstep(26.,-16.,texture2D(src,u+vec2(float(i-2)*6.,16.+float(i%2)*8.)*e).a);sh*=.05*gloss;
  vec3 bg=vec3(.957,.957,.965);col=mix(bg*(1.-sh),col,a);gl_FragColor=vec4(col,1.);}`;
  const rt=new T.WebGLRenderTarget(SW,SH,{type:T.FloatType,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false}),V={src:{value:rt.texture},gloss:{value:1},bev:{value:18},alpha:{value:1}};
  const q=(f,u)=>{const s=new T.Scene(),m=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({vertexShader:vs,fragmentShader:f,uniforms:u,depthTest:false,depthWrite:false,toneMapped:false}));m.frustumCulled=false;s.add(m);return s},s1=q(f1,U),s2=q(f2,V),cam=new T.Camera();
  return {U,V,box,N,NB,home:i=>[OX+box[i][0]*S,OY+box[i][1]*S],
    glyph(i,x,y,r,m,sc=1){U.A.value[i].set(x,y,r,m);const z=box[i][2]*S*sc;U.B.value[i].set(x,y,z,sc)},
    clear(){for(const a of U.A.value)a.set(0,0,0,0);for(const a of U.X.value)a.set(0,0,0,0);U.drop.value.set(0,0,0,0);U.dark.value=0;U.k.value=1;V.gloss.value=1;V.bev.value=18},
    render(r){r.setRenderTarget(rt);r.render(s1,cam);r.setRenderTarget(null);r.render(s2,cam)}};
}
