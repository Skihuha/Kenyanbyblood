export const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),lerp=(a,b,m)=>a+(b-a)*m;
export const ez={lin:x=>x,in:x=>x*x*x,out:x=>1-(1-x)**3,io:x=>x<.5?4*x**3:1-(-2*x+2)**3/2,ex:x=>x>=1?1:1-2**(-10*x),back:x=>1+2.2*(x-1)**3+1.2*(x-1)**2,sm:x=>x*x*(3-2*x)};
export const P=(t,a,b,e=ez.io)=>e(clamp((t-a)/(b-a)));
/** damped spring 0 to 1, starting at t0 */
export const spring=(t,t0,f=2.4,z=.5)=>{const x=t-t0;if(x<=0)return 0;const w=2*Math.PI*f,d=w*Math.sqrt(1-z*z);return 1-Math.exp(-z*w*x)*(Math.cos(d*x)+z*w/d*Math.sin(d*x))};
export const keys=(t,ks,e=ez.io)=>{if(t<=ks[0][0])return ks[0][1];for(let i=1;i<ks.length;i++)if(t<ks[i][0]){const m=e((t-ks[i-1][0])/(ks[i][0]-ks[i-1][0])),a=ks[i-1][1],b=ks[i][1];return Array.isArray(a)?a.map((v,j)=>lerp(v,b[j],m)):lerp(a,b,m)}return ks.at(-1)[1]};
export const rng=s=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
export const beat=(t,t0)=>{const x=t-t0;return x<0||x>.6?0:Math.exp(-x*9)*Math.sin(Math.min(x*22,Math.PI))+.6*(x>.2?Math.exp(-(x-.2)*11)*Math.sin(Math.min((x-.2)*22,Math.PI)):0)};
export const el=(html,parent)=>{const d=document.createElement('div');d.innerHTML=html.trim();const n=d.firstElementChild;(parent||document.getElementById('ui')).appendChild(n);return n};
export function title(text,{x,y,size=92,align='left',color='#111827',weight=800,parent}={}){
  const n=el(`<div class="title" style="left:${x}px;top:${y}px;font-size:${size}px;color:${color};font-weight:${weight};${align==='center'?'transform:translateX(-50%);text-align:center':''}"></div>`,parent),L=[];
  for(const [i,line] of text.split('\n').entries()){if(i)n.appendChild(document.createElement('br'));for(const [j,w] of line.split(' ').entries()){if(j)n.append(' ');const s=document.createElement('span');s.style.cssText='display:inline-block;white-space:nowrap';for(const c of w){const k=document.createElement('span');k.textContent=c;k.className='ch';s.append(k);L.push(k)}n.append(s)}}
  return {n,set(t,a,b=1e9,{typed=false}={}){const on=t>=a&&t<b+.5;n.style.display=on?'':'none';if(!on)return;const st=Math.min(.035,.45/L.length);
    L.forEach((k,i)=>{if(typed){k.style.opacity=t>=a+i*.075&&t<b+.02*i?1:0;k.style.borderRight=(t>=a+i*.075&&t<a+(i+1)*.075||i===L.length-1&&t>=a+i*.075&&t<b-.4&&Math.floor(t*2.5)%2===0)?'.05em solid #DC241F':'.05em solid transparent';k.style.marginRight='-.05em';return}
      const p=P(t,a+i*st,a+i*st+.5,ez.ex),q=P(t,b+i*st*.5,b+i*st*.5+.28,ez.in),o=p*(1-q);k.style.opacity=o;k.style.transform=`translateY(${((1-p)*.55-q*.4).toFixed(3)}em) rotate(${((1-p)*9).toFixed(2)}deg)`;const bl=(1-o)*.14;k.style.filter=bl>.004?`blur(${bl.toFixed(3)}em)`:'none'})}}}
