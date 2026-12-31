
(function(){
var models=["ACE-Step 1.5","YuE","DiffRhythm","SongGeneration","HeartMuLa","MusicGen","MusicGen Stereo","Stable Audio Open","JASCO","AudioLDM 2","InspireMusic","Bark"];
var engines=["hybrid","ace-step","soulx-singer","musicgen","stable-audio"];
function banao(id,label,opts,val){
 if(document.getElementById(id))return;
 var d=document.createElement('div');d.innerHTML='<label>'+label+'</label>';
 var sel=document.createElement('select');sel.id=id;
 opts.forEach(function(o){var op=document.createElement('option');op.value=o;op.textContent=o;if(o===val)op.selected=true;sel.appendChild(op);});
 d.appendChild(sel);
 var btn=document.getElementById('generateBtn');
 if(btn&&btn.parentNode)btn.parentNode.insertBefore(d,btn);else document.body.appendChild(d);
}
document.addEventListener('DOMContentLoaded',function(){
 banao('modelSelect','Model',models,'ACE-Step 1.5');
 banao('engineSelect','Engine',engines,'hybrid');
 banao('voiceSelect','Awaz (mahila / purush / dono)',['dono','mahila','purush'],'dono');
 var btn=document.getElementById('generateBtn');
 if(btn)btn.addEventListener('click',function(){
  var seting={model:document.getElementById('modelSelect').value,engine:document.getElementById('engineSelect').value,awaz:document.getElementById('voiceSelect').value,singerEngine:'soulx-singer',lyrics:(document.getElementById('lyrics')||{}).value||'',bhasha:(document.getElementById('language')||{}).value||'hi'};
  localStorage.setItem('ganaSetting',JSON.stringify(seting));
  var st=document.getElementById('status');if(st)st.textContent='Model juda: '+seting.model+' | Engine: '+seting.engine+' | Awaz: '+seting.awaz;
 },true);
});
})();
// fetchPakda
(function(){var f=window.fetch;window.fetch=function(u,o){try{if(typeof u==='string'&&u.indexOf('/api/jobs')===0&&o&&o.method==='POST'&&o.body){var d=JSON.parse(o.body);d.model=(document.getElementById('modelSelect')||{}).value||'ACE-Step 1.5';d.engine=(document.getElementById('engineSelect')||{}).value||'hybrid';d.awaz=(document.getElementById('voiceSelect')||{}).value||'dono';d.singerEngine='soulx-singer';o.body=JSON.stringify(d);}}catch(e){}return f(u,o);};})();
