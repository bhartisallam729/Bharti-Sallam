const fs=require('fs');
async function j(url,opt){try{const r=await fetch(url,{...opt,signal:AbortSignal.timeout(15000)});return{ok:r.ok,txt:await r.text()}}catch(e){return{ok:false,txt:String(e)}}}
let chalRaha=null;async function selfRepair(repair){if(chalRaha)return chalRaha;chalRaha=selfRepairAsli(repair).finally(()=>{chalRaha=null});return chalRaha}async function selfRepairAsli(repair){
 const out={problem:[],thik:[],gpu:{}};
 let token='';try{token=fs.readFileSync('.kaggle-token','utf8').trim()}catch(e){out.problem.push('Kaggle chabi nahi mili')}
 for(const f of ['.env','.kaggle-token','kaggle-gpu-repair.py','kaggle-gpu-repair-2.py','public/index.html','src/server.js'])if(!fs.existsSync(f))out.problem.push('file jaanch: '+f+' gayab hai');else out.thik.push('file hai: '+f);
 const env={};try{for(const l of fs.readFileSync('.env','utf8').split('\n')){const m=l.match(/^([^=]+)=(.*)$/);if(m)env[m[1]]=m[2]}}catch(e){}
 for(const[name,slug,key]of[['gpu1','kaggle-gpu-repair','SHIVAM_GPU_WORKER_URL'],['gpu2','kaggle-gpu-repair-2','SHIVAM_GPU_WORKER_URL_2']]){
  const url=env[key]||'';const health=url?await j(url+'/api/health'):{ok:false};
  let kag='?';const ks=await j('https://www.kaggle.com/api/v1/kernels/status?userName=bhartisallam&kernelSlug='+slug,{headers:{Authorization:'Bearer '+token}});
  try{kag=JSON.parse(ks.txt).status}catch(e){}
  out.gpu[name]={kaggle:kag,pata:url||'nahi',judaa:health.ok};
  if(health.ok){out.thik.push(name+' juda hai');continue}
  if(kag==='running')out.problem.push(name+': GPU chal raha hai par pata mar gaya. Kaggle website se Stop Session karo, fir yehi command fir chalao, khud chalu hoke jud jayega');
  else if(repair&&(process.env.SHIVAM_ALLOW_KAGGLE_PUSH==='true'||env.SHIVAM_ALLOW_KAGGLE_PUSH==='true')&&token&&fs.existsSync(slug+'.py')){
   const r=await j('https://www.kaggle.com/api/v1/kernels/push',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({slug:'bhartisallam/'+slug,newTitle:slug,text:fs.readFileSync(slug+'.py','utf8'),language:'python',kernelType:'notebook',isPrivate:true,enableGpu:true,enableInternet:true})});
   (r.txt.includes('quota')||r.txt.includes('"hasError":true'))?out.problem.push(name+': Kaggle mana kar raha hai: '+r.txt.slice(0,200)):out.thik.push(name+' chalu bheja: '+r.txt.slice(0,200));
  }else out.problem.push(name+': GPU band hai');
 }
 if(repair&&(process.env.SHIVAM_ALLOW_KAGGLE_PUSH==='true'||env.SHIVAM_ALLOW_KAGGLE_PUSH==='true')){
  const n=await j('https://ntfy.sh/shivam-music-gpu-7k2x9/json?poll=1&since=2h');const mile={};
  for(const m of n.txt.matchAll(/(gpu[12]) (https:\/\/[a-z-]+\.trycloudflare\.com)/g))mile[m[1]]=m[2];
  if(Object.keys(mile).length){let e=fs.existsSync('.env')?fs.readFileSync('.env','utf8'):'';
   for(const[name,key]of[['gpu1','SHIVAM_GPU_WORKER_URL'],['gpu2','SHIVAM_GPU_WORKER_URL_2']])if(mile[name]){e=new RegExp('^'+key+'=','m').test(e)?e.replace(new RegExp('^'+key+'=.*$','m'),key+'='+mile[name]):e+'\n'+key+'='+mile[name]+'\n';process.env[key]=mile[name];out.thik.push(name+' naya pata juda '+mile[name])}
   fs.writeFileSync('.env',e);}
 }
 out.haal=out.problem.length?'PROBLEM HAI':'SAB THIK';
 try{fs.appendFileSync('repair.log',new Date().toISOString()+' '+JSON.stringify(out)+'\n');
 let h=fs.existsSync('HAAL.txt')?fs.readFileSync('HAAL.txt','utf8'):'';
 fs.writeFileSync('HAAL.txt',h.split('---KHUD JAANCH---')[0]+'---KHUD JAANCH---\n'+new Date().toISOString()+' '+out.haal+'\n'+out.problem.join('\n')+'\n'+out.thik.join('\n')+'\nGPU '+JSON.stringify(out.gpu)+'\n')}catch(e){}
 return out;
}
module.exports={selfRepair};
