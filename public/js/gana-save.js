(function(){
try{var p=localStorage.getItem('shivam_music_projects');if(p&&p!=='[]')localStorage.setItem('shivam_projects_backup',p);localStorage.removeItem('shivam_music_projects');}catch(e){}
var asalSet=Storage.prototype.setItem;
Storage.prototype.setItem=function(k,v){if(k==='shivam_music_projects')return;return asalSet.call(this,k,v);};
function naam(){var n=(document.getElementById('name')||document.getElementById('title')||{}).value;return (n&&n.trim())||('Gana '+new Date().toLocaleTimeString())}
function dbKholo(){return new Promise(function(res,rej){var r=indexedDB.open('shivam_gane_db',1);r.onupgradeneeded=function(){r.result.createObjectStore('gane',{keyPath:'id',autoIncrement:true});};r.onsuccess=function(){res(r.result)};r.onerror=function(){rej(r.error)};});}
function dbSave(item){return dbKholo().then(function(db){return new Promise(function(res){var tx=db.transaction('gane','readwrite');tx.objectStore('gane').add(item);tx.oncomplete=res;});});}
function dbList(){return dbKholo().then(function(db){return new Promise(function(res){var out=[],cur=db.transaction('gane').objectStore('gane').openCursor(null,'prev');cur.onsuccess=function(){var c=cur.result;if(c){out.push(c.value);c.continue();}else res(out);};cur.onerror=function(){res(out)};});});}
function dbDelete(id){return dbKholo().then(function(db){return new Promise(function(res){var tx=db.transaction('gane','readwrite');tx.objectStore('gane').delete(id);tx.oncomplete=res;});});}
var urls=[];
function dikhao(){
 var box=document.getElementById('projects');if(!box)return;
 var upar=box.previousElementSibling;while(upar&&!/H[1-6]|DIV|P/.test(upar.tagName))upar=upar.previousElementSibling;
 if(upar&&/project/i.test(upar.textContent))upar.textContent='Mere Bane Gane';
 dbList().then(function(list){
  urls.forEach(function(u){URL.revokeObjectURL(u)});urls=[];
  box.replaceChildren();
  if(!list.length){box.textContent='Abhi koi gana nahi bana. Gana banao, seedha yahan dikhega.';return;}
  list.forEach(function(g){
   var url=URL.createObjectURL(g.blob);urls.push(url);
   var item=document.createElement('div');item.className='project';
   var mb=(g.blob.size/1048576).toFixed(1);
   var t=document.createElement('div');t.textContent=g.name+' ('+mb+' MB)';item.appendChild(t);
   var med=document.createElement(g.type==='video'?'video':'audio');
   med.controls=true;med.preload='metadata';med.src=url;med.style.cssText='width:100%;max-width:420px;display:block;margin:6px 0;';item.appendChild(med);
   var ch='font-size:11px;padding:2px 8px;margin-right:6px;border-radius:8px;';
   var dl=document.createElement('button');dl.textContent='Download';dl.style.cssText=ch;
   dl.onclick=function(){var a=document.createElement('a');a.href=url;a.download=g.name.replace(/[^a-zA-Z0-9-_ ]/g,'')+(g.type==='video'?'.mp4':'.mp3');a.click();};
   var del=document.createElement('button');del.textContent='Delete';del.style.cssText=ch;
   del.onclick=function(){if(del.textContent!=='Pakka Delete?'){del.textContent='Pakka Delete?';setTimeout(function(){del.textContent='Delete'},4000);return;}dbDelete(g.id).then(dikhao);};
   item.appendChild(dl);item.appendChild(del);box.appendChild(item);
  });
 });
}
function status(msg){var box=document.getElementById('projects');if(!box)return;var st=document.getElementById('jodStatus');if(!st){st=document.createElement('div');st.id='jodStatus';box.prepend(st);}st.textContent=msg;}
var tukde=[],timer=null,dekhe={};
function tukdeJodo(){
 if(!tukde.length)return;var hisse=tukde;tukde=[];
 status('Tukde jud rahe hain: '+hisse.length+' hisse, pura gana ban raha hai...');
 Promise.all(hisse.map(function(u){return fetch(u).then(function(r){return r.blob()});}))
 .then(function(blobs){
  var pura=new Blob(blobs,{type:blobs[0].type||'audio/mpeg'});
  return dbSave({name:naam(),blob:pura,type:'audio',time:Date.now()});
 }).then(function(){dikhao();}).catch(function(){status('Jodne me dikkat aayi, tukde phir se banao');});
}
function jodo(url,type){
 if(!url||url.length<10||dekhe[url])return;dekhe[url]=1;
 if(type==='video'){fetch(url).then(function(r){return r.blob()}).then(function(b){return dbSave({name:naam(),blob:b,type:'video',time:Date.now()});}).then(dikhao);return;}
 tukde.push(url);
 status('Gana tukdo me ban raha hai: '+tukde.length+' hisse aaye, automatic judenge...');
 clearTimeout(timer);timer=setTimeout(tukdeJodo,10000);
}
var asalFetch=window.fetch;
window.fetch=function(){return asalFetch.apply(this,arguments).then(function(res){
 try{var ct=res.headers.get('content-type')||'';if(/audio|video/.test(ct))res.clone().blob().then(function(b){jodo(URL.createObjectURL(b),/video/.test(ct)?'video':'audio');});}catch(e){}
 return res;});};
function scan(){document.querySelectorAll('audio,video').forEach(function(m){if(m.closest&&m.closest('#projects'))return;var s=m.currentSrc||m.src;if(s)jodo(s,m.tagName==='VIDEO'?'video':'audio');});}
new MutationObserver(scan).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['src']});
document.addEventListener('play',function(e){var m=e.target;if(m&&/AUDIO|VIDEO/.test(m.tagName)&&!(m.closest&&m.closest('#projects'))){var s=m.currentSrc||m.src;if(s)jodo(s,m.tagName==='VIDEO'?'video':'audio');}},true);
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',function(){dikhao();scan();});else{dikhao();scan();}
function limit39(){
 document.querySelectorAll('input,select').forEach(function(el){
  var pehchan=((el.id||'')+' '+(el.name||'')+' '+(el.placeholder||'')).toLowerCase();
  if(!/dur|min|length|samay|time/.test(pehchan))return;
  if(el.tagName==='INPUT'){el.max=39;if(+el.value>39)el.value=39;
   el.onchange=function(){if(+el.value>39){el.value=39;alert('Limit 39 minute tak hai');}};
   el.oninput=function(){if(+el.value>39)el.value=39;};}
  if(el.tagName==='SELECT'){Array.from(el.options).forEach(function(o){if(+o.value>39)o.remove();});if(+el.value>39)el.value=39;}
 });
}
limit39();setInterval(limit39,2000);
function duplicateHatao(){
 var dekha={};
 document.querySelectorAll('select').forEach(function(sel){
  var t=sel.textContent||'';
  var key=/Mahila Awaz/.test(t)?'awaz':(/ACE-Step/.test(t)?'model':null);
  if(!key)return;
  if(dekha[key])sel.style.display='none';else dekha[key]=1;
 });
}
duplicateHatao();setInterval(duplicateHatao,2000);
function gpuButtonChhote(){
 document.querySelectorAll('button,a').forEach(function(b){
  var t=(b.textContent||'').trim().toUpperCase();
  var jagah=null;
  if(t.indexOf('GPU CHALU')>=0)jagah='left:10px;bottom:14px;';
  else if(t.indexOf('GPU BAND')>=0)jagah='right:10px;bottom:14px;';
  else if(t.indexOf('BACKUP SE CHALU')>=0)jagah='right:10px;bottom:58px;';
  if(!jagah)return;
  if(b.parentNode!==document.body)document.body.appendChild(b);
  b.style.cssText='position:fixed;'+jagah+'z-index:99999;font-size:11px;font-weight:bold;padding:8px 10px;width:auto;min-width:0;min-height:36px;height:auto;border-radius:12px;pointer-events:auto;touch-action:manipulation;box-shadow:0 2px 8px rgba(0,0,0,0.5);';
 });
}
gpuButtonChhote();setInterval(gpuButtonChhote,2000);
function bhashaListBharo(){
 var sel=document.getElementById('language');
 if(!sel||!window.BHASHA_LIST||sel.dataset.bhari)return;
 sel.dataset.bhari='1';var purani=sel.value;sel.innerHTML='';
 window.BHASHA_LIST.forEach(function(n){var o=document.createElement('option');o.value=n;o.textContent=n;sel.appendChild(o);});
 if(purani)sel.value=purani;
}
bhashaListBharo();setInterval(bhashaListBharo,2000);
function bhashaGintiDikhao(){
 var sel=document.getElementById('language');
 if(!sel||!window.BHASHA_LIST||document.getElementById('bhashaGinti'))return;
 var d=document.createElement('div');d.id='bhashaGinti';
 d.textContent='🌍 '+window.BHASHA_LIST.length+' bhasha - button dabao, list dikhegi';
 d.style.cssText='font-size:12px;color:#ffd54f;margin:4px 0;';
 sel.parentNode.insertBefore(d,sel);
}
bhashaGintiDikhao();setInterval(bhashaGintiDikhao,2000);
function khaaliButtonHatao(){
 document.querySelectorAll('select').forEach(function(sel){
  var o=sel.options[sel.selectedIndex];
  var dikh=o?o.textContent.trim():'';
  if(!dikh)sel.style.display='none';
 });
}
khaaliButtonHatao();setInterval(khaaliButtonHatao,2000);
})();
