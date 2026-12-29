// stills for checking: node still.cjs out.png t1 t2 ...
const {chromium}=require('playwright'),{execFileSync}=require('child_process'),fs=require('fs');(async()=>{const [out,...ts]=process.argv.slice(2);const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});const p=await b.newPage({viewport:{width:+(process.env.W||1920),height:+(process.env.H||1080)}});p.on('console',m=>/error|warn/.test(m.type())&&!/GPU stall|GL Driver|createShapes|PCFSoft|404/.test(m.text())&&console.log(m.type(),m.text().slice(0,400)));p.on('pageerror',e=>console.log('PAGEERR',e.message,e.stack.slice(0,500)));await p.goto(`http://localhost:8123/?w=${process.env.W||1920}&h=${process.env.H||1080}`);let s=Date.now();await p.evaluate(()=>boot());console.log('boot',Date.now()-s);const D='st'+(process.env.H||'');fs.mkdirSync(D,{recursive:true});const f=[];for(const t of ts){s=Date.now();await p.evaluate(t=>seek(t),+t);await p.screenshot({path:`${D}/${t}.png`});f.push(`${D}/${t}.png`);process.stdout.write(t+':'+(Date.now()-s)+'ms ')}console.log();await b.close();
execFileSync('python3',['-c',`
import sys;from PIL import Image,ImageDraw
f=sys.argv[2:];m0=Image.open(f[0]);c=3 if m0.width>m0.height else 8;W=640 if c==3 else 300;H=W*m0.height//m0.width;s=Image.new('RGB',(W*c,H*((len(f)+c-1)//c)))
for i,n in enumerate(f):
  m=Image.open(n).convert('RGB').resize((W,H));ImageDraw.Draw(m).text((6,6),n.split('/')[1][:-4],fill='blue');s.paste(m,(i%c*W,i//c*H))
s.save(sys.argv[1])`,out,...f])})()
