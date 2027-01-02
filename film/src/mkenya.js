// Mkenya, KBBF's own character (../mkenya). This file poses her skeleton by hand for each moment of the film.
// Everything is in her own metres: +y up, +z the way she faces, +x her left. She is 1.65 m tall.
import * as T from 'three';import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';import {clone} from 'three/examples/jsm/utils/SkeletonUtils.js';
import {clamp,lerp} from './util.js';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),A=a=>a.isVector3?a.clone():V(...a),Q=()=>new T.Quaternion();
const models={};export async function loadMkenya(){for(const n of['mkenya','mkenya-lite'])models[n]=(await new GLTFLoader().loadAsync(`/mk/${n}.glb`)).scene}
/** the turn that carries one pair of directions onto another */
const basis=(d,p)=>{const x=A(d).normalize(),y=A(p).addScaledVector(x,-A(p).dot(x));if(y.lengthSq()<1e-8)y.set(x.y,-x.x,.01);y.normalize();return Q().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,V().crossVectors(x,y)))};
const turn=(d0,p0,d1,p1)=>basis(d1,p1).multiply(basis(d0,p0).invert());
const E3=(r=[0,0,0])=>Q().setFromEuler(new T.Euler(r[0]||0,r[1]||0,r[2]||0,'YXZ'));
export const CURL={relax:[.28,.4,.25],open:[.03,.06,.05],grip:[1.0,1.35,.75],hold:[.75,.85,.5],soft:[.5,.6,.35]};
export function makeMkenya({lite=false,jacket,skin,legs,hair,logo=true,card=false,glasses=false}={}){const wrap=hair?.startsWith?.('wrap:')?hair.slice(5):null;if(wrap)hair='short';
  const g=new T.Group(),root=clone(models[lite?'mkenya-lite':'mkenya']);g.add(root);const B={},faces=[],mats=new Map();let sk;
  root.traverse(o=>{if(o.isBone)B[o.name]=o;if(o.isMesh){o.castShadow=o.receiveShadow=true;o.frustumCulled=false;if(o.isSkinnedMesh)sk??=o;if(o.morphTargetInfluences){o.morphTargetInfluences=[...o.morphTargetInfluences];faces.push(o)}
    const n=o.material.name;if(!mats.has(n)){const m=o.material.clone();m.envMapIntensity=.9;if(jacket&&/Jacket_Red/.test(n)){m.vertexColors=false;m.color.set(jacket)}if(jacket&&/Stitching/.test(n))m.color.set(jacket).multiplyScalar(.6);if(skin&&/Skin|Mouth$/.test(n))m.color.multiply(new T.Color(skin));if(legs&&/Trousers/.test(n)){m.vertexColors=false;m.color.set(legs)};if(hair&&hair!=='short'&&/Hair/.test(n)){m.vertexColors=false;m.color.set(hair)}mats.set(n,m)}o.material=mats.get(n);
    const own=(o.name+' '+(o.parent?.name||''));if(/Card/.test(own)&&!card||/LogoPatch/.test(own)&&!logo||(hair==='short')&&/Hair/.test(own)&&!/Brow/.test(n)||hair&&/HairCoils/.test(own))o.visible=false;if(/Eye|Lash|Mouth|Brow/.test(n))o.castShadow=false}});
  g.updateMatrixWorld(true);const N=Object.keys(B),r0={},q0={},par={};for(const n of N){r0[n]=B[n].getWorldPosition(V());q0[n]=B[n].getWorldQuaternion(Q());par[n]=B[n].parent?.isBone?B[n].parent.name:null}
  const order=[];const visit=n=>{order.push(n);N.filter(m=>par[m]===n).forEach(visit)};N.filter(n=>!par[n]).forEach(visit);const rootQ=Object.fromEntries(N.filter(n=>!par[n]).map(n=>[n,B[n].parent.getWorldQuaternion(Q())]));
  const hipPar=B[par.Hips];const D={},X={};const sub=(a,b)=>r0[a].clone().sub(r0[b]);
  if(hair==='short'){const c=new T.Mesh(new T.SphereGeometry(.118,32,24,0,Math.PI*2,0,Math.PI*.56),new T.MeshStandardMaterial({color:wrap||'#0d0908',roughness:wrap?.8:1,envMapIntensity:wrap?.5:.15}));c.castShadow=true;const h=new T.Group();h.add(c);c.position.set(0,1.545,-.022);c.scale.set(.93,.98,1.06);c.rotation.x=-.34;B.Head.add(h);if(wrap){c.scale.set(1.07,1.2,1.2);const wm=c.material,ad=(g2,x,y,z,sx=1,sy=1,sz=1,rx=0,rz=0)=>{const q=new T.Mesh(g2,wm);q.position.set(x,y,z);q.scale.set(sx,sy,sz);q.rotation.set(rx,0,rz);q.castShadow=true;h.add(q)};ad(new T.TorusGeometry(.117,.019,12,48),0,1.553,-.022,1,1.13,1.1,Math.PI/2-.34);ad(new T.TorusGeometry(.108,.019,12,48),0,1.588,-.034,1,1.13,1.1,Math.PI/2-.3);ad(new T.SphereGeometry(.05,24,18),0,1.69,.0,1.15,.95,1);ad(new T.SphereGeometry(.034,20,14),.055,1.683,.02,1.5,.6,.8,0,.5);ad(new T.SphereGeometry(.034,20,14),-.055,1.683,.02,1.5,.6,.8,0,-.5)}h.matrixAutoUpdate=false;h.matrix.copy(B.Head.matrixWorld).invert();h.matrixWorldNeedsUpdate=true}
  if(glasses){const h=new T.Group(),gm=new T.MeshPhysicalMaterial({color:'#1B1F26',roughness:.25,clearcoat:1});for(const s of[-1,1]){const r=new T.Mesh(new T.TorusGeometry(.031,.0032,10,40),gm);r.position.set(s*.044,1.474,.117);r.rotation.y=s*.16;h.add(r);const a=new T.Mesh(new T.BoxGeometry(.004,.005,.13),gm);a.position.set(s*.083,1.478,.055);a.rotation.y=-s*.1;h.add(a)}const b=new T.Mesh(new T.BoxGeometry(.03,.004,.004),gm);b.position.set(0,1.48,.122);h.add(b);B.Head.add(h);h.matrixAutoUpdate=false;h.matrix.copy(B.Head.matrixWorld).invert();h.matrixWorldNeedsUpdate=true}
  const H={};for(const s of'LR'){const p=sub('Middle1_'+s,'Hand_'+s).normalize(),t=V(0,0,1);H[s]={p,t,n:s==='L'?V().crossVectors(p,t).normalize():V().crossVectors(t,p).normalize()}}
  /** reach from a shoulder or hip to a place, bending the joint toward the pole */
  const limb=(u,l,e,to,pole,rest)=>{const a=X[u],L1=sub(l,u).length(),L2=sub(e,l).length(),d=to.clone().sub(a),n=clamp(d.length(),Math.abs(L1-L2)+.01,(L1+L2)*.9985);d.normalize();const k=(L1*L1-L2*L2+n*n)/(2*n),h=Math.sqrt(Math.max(0,L1*L1-k*k)),pp=pole.clone().addScaledVector(d,-pole.dot(d)).normalize(),j=a.clone().addScaledVector(d,k).addScaledVector(pp,h),end=a.clone().addScaledVector(d,n);
    D[u]=turn(sub(l,u),rest,j.clone().sub(a),pp);D[l]=turn(sub(e,l),rest,end.clone().sub(j),pp);X[l]=j;X[e]=end};
  /** p: hips [x,y,z] move; pelvis spine chest neck head [pitch,yaw,roll]; eyes [pitch,yaw]; armL armR {to,pole,point,thumb,c:1 when measured on the chest}; legL legR {to,pole,pitch,yaw}; curlL curlR; face {Smile:1} */
  g.pose=(p={})=>{const own={Hips:p.pelvis,Spine:p.spine,Chest:p.chest,Neck:p.neck,Head:p.head,Eye_L:p.eyes,Eye_R:p.eyes};
    for(const n of order){const q=par[n];if(!q){D[n]=Q();X[n]=r0[n].clone();continue}if(X['$'+n])continue;D[n]=D[q].clone();if(!/^(LowerArm|Hand|LowerLeg|Foot)_/.test(n)||!X.$)X[n]=X[q].clone().add(sub(n,q).applyQuaternion(D[q]));
      if(own[n])D[n].multiply(E3(own[n]));if(n==='Hips'&&p.hips)X[n].add(A(p.hips));
      const s=n.at(-1);
      if(n.startsWith('UpperArm')){const a=p['arm'+s]||{};const ch=v=>v.applyQuaternion(D.Chest);const onC=v=>ch(A(v).sub(r0.Chest)).add(X.Chest);const sd=s==='L'?1:-1;const to=a.to?(a.c?onC(a.to):A(a.to)):onC([sd*.235,.825,.02]);const pole=a.pole?(a.c?ch(A(a.pole)):A(a.pole)):ch(V(sd*.35,0,-1));limb('UpperArm_'+s,'LowerArm_'+s,'Hand_'+s,to,pole,V(0,0,-1));
        const pt=a.point?(a.c?ch(A(a.point)):A(a.point)):null,th=a.thumb?(a.c?ch(A(a.thumb)):A(a.thumb)):null,h='Hand_'+s,l='LowerArm_'+s;if(pt||th){const dir=pt||H[s].p.clone().applyQuaternion(D[l]);D[h]=turn(H[s].p,H[s].t,dir,th||V(0,0,1).applyQuaternion(D[l]))}else D[h]=turn(H[s].p,H[s].t,H[s].p.clone().applyQuaternion(D[l]),ch(V(-sd*.25,0,1)));
        // the forearm shares half of the hand's twist, so the cuff never wrings
        const ax=sub(h,l).normalize(),rel=D[l].clone().invert().multiply(D[h]),dt=ax.x*rel.x+ax.y*rel.y+ax.z*rel.z,tw=new T.Quaternion(ax.x*dt,ax.y*dt,ax.z*dt,rel.w).normalize();if(tw.w<0)tw.set(-tw.x,-tw.y,-tw.z,-tw.w);D[l].multiply(Q().slerp(tw,.5));X['$'+l]=X['$'+h]=1}
      if(n.startsWith('UpperLeg')){const a=p['leg'+s]||{};const to=a.to?A(a.to):r0['Foot_'+s].clone(),pole=a.pole?A(a.pole):V(0,0,1);limb('UpperLeg_'+s,'LowerLeg_'+s,'Foot_'+s,to,pole,V(0,0,1));D['Foot_'+s]=E3([a.pitch||0,a.yaw||0,0]);X['$LowerLeg_'+s]=X['$Foot_'+s]=1;g['toe'+s]=a.toe||0}
      if(n.startsWith('Toe'))D[n].multiply(E3([g['toe'+s]||0,0,0]));
      const f=/^(Index|Middle|Ring|Little|Thumb)([123])_/.exec(n);if(f){let c=p['curl'+s]??'relax',o;if(typeof c==='object'&&!Array.isArray(c))o=c[f[1]]??c.all??'relax';else o=c;o=Array.isArray(o)?o:CURL[o];let k=o[f[2]-1];const h=H[s];let ax;if(f[1]==='Thumb'){k*=.45;ax=V().crossVectors(sub('Thumb2_'+s,'Thumb1_'+s).normalize(),h.n).normalize()}else ax=V().crossVectors(h.p,h.n).normalize();D[n].multiply(Q().setFromAxisAngle(ax,k))}
    }
    for(const k in X)if(k[0]==='$')delete X[k];
    const Wq={};for(const n of order){Wq[n]=D[n].clone().multiply(q0[n]);const q=par[n]?Wq[par[n]]:rootQ[n];B[n].quaternion.copy(q.clone().invert().multiply(Wq[n]))}
    const hp=par.Hips;B.Hips.position.copy(X.Hips.clone().sub(X[hp]).applyQuaternion(Wq[hp].clone().invert()));
    const F=p.face||{};for(const m of faces)for(const k in m.morphTargetDictionary)m.morphTargetInfluences[m.morphTargetDictionary[k]]=clamp(F[k]||0);
    g.X=X;g.D=D;return g};
  /** a place on the chest (or another bone), in her own metres, after posing */
  g.on=(n,v)=>A(v).sub(r0[n]).applyQuaternion(D[n]).add(X[n]);g.B=B;g.r0=r0;g.H=H;g.pose();return g}
/** One moment of walking. d is metres walked, a from 0 (standing) to 1. */
export const STRIDE=1.28;
export function walkPose(d,a=1,{swing=1}={}){const f=d/STRIDE,o={},duty=.56,half=STRIDE*duty/2;const drop=-.052*a;
  for(const[s,ph,x]of[['L',0,.075],['R',.5,-.075]]){const q=((f+ph)%1+1)%1;let z,y=.088,pitch=0,toe=0;if(q<duty){const m=q/duty;z=lerp(half,-half,m);pitch=m<.14?lerp(-.34,0,m/.14):m>.62?((m-.62)/.38)**1.4*.72:0;y=.088+(m<.14?.012*(1-m/.14):0)+(m>.62?((m-.62)/.38)**1.4*.082:0);toe=m>.62?((m-.62)/.38)**1.4*-.5:0}
    else{const m=(q-duty)/(1-duty),e=m*m*(3-2*m);z=lerp(-half,half,lerp(m,e,.55));y=.1+.07*(1-m)+.075*Math.sin(m*Math.PI)**1.2*(1-.35*m);pitch=lerp(.72,-.34,Math.min(1,m*1.25)**.9)}
    o['leg'+s]={to:[lerp(x*2,x,a),lerp(.088,y,a),lerp(-.014,z-.01,a)],pole:[x*.9,0,1],pitch:pitch*a,toe:toe*a,yaw:x>0?.1:-.1}}
  const w=f*Math.PI*2,c=Math.cos(w),s2=Math.cos(w*2+.5);o.hips=[.012*Math.sin(w+.4)*a,drop-.016*s2*a,0];o.pelvis=[.03*a,-.11*c*a,.035*Math.sin(w+.3)*a];o.spine=[.02*a,.08*c*a,-.02*Math.sin(w)*a];o.chest=[.03*a,.13*c*a,-.02*Math.sin(w)*a];o.neck=[-.03*a,-.05*c*a,0];o.head=[-.03*a+.012*s2*a,-.05*c*a,0];
  for(const[s,k,x]of[['L',-1,1],['R',1,-1]]){const sw=k*c*.27*a*swing;o['arm'+s]={c:1,to:[x*(.228+.0*a),.835+Math.max(0,sw)*.5+Math.abs(Math.min(0,sw))*.16,.03+sw],pole:[x*.35,-.1,-1]}}
  return o}
/** everything between two poses, for easing from one action into another */
export function mix(a,b,m){if(m<=0)return a;if(m>=1)return b;const o={...a};const num=(x,y)=>x.map((v,i)=>lerp(v,y[i]??v,m));for(const k of new Set([...Object.keys(a),...Object.keys(b)])){const x=a[k],y=b[k];if(Array.isArray(x)||Array.isArray(y)){const z=(x||y).map(()=>0);o[k]=num(x||z,y||z)}else if(k==='face'){o.face={};for(const q of new Set([...Object.keys(x||{}),...Object.keys(y||{})]))o.face[q]=lerp((x||{})[q]||0,(y||{})[q]||0,m)}else if(/^(arm|leg)/.test(k)){if(!x||!y){o[k]=m<.5?x:y;continue}const r={...(m<.5?x:y)};for(const q of['to','pole','point','thumb'])if(x[q]&&y[q])r[q]=num(x[q],y[q]);for(const q of['pitch','yaw','toe'])r[q]=lerp(x[q]||0,y[q]||0,m);o[k]=r}else if(/^curl/.test(k)){const c=v=>Array.isArray(v)?v:typeof v==='string'?CURL[v]:null,p=c(x??'relax'),q=c(y??'relax');o[k]=p&&q?num(p,q):(m<.5?x:y)}}return o}
export const blink=(t,s=0)=>{const q=(t+s)%3.1;return q<.16?Math.sin(q/.16*Math.PI):0};
