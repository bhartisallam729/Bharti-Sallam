(function(){
var models=[
["local","Local Worker - CHALU HAI"],
["ACE-Step 1.5","ACE-Step 1.5 - GPU ya chabi chahiye, abhi band"],
["YuE","YuE - GPU chahiye"],
["DiffRhythm","DiffRhythm - GPU chahiye"],
["HeartMuLa","HeartMuLa - GPU chahiye"],
["SongGeneration","SongGeneration - GPU chahiye"],
["InspireMusic","InspireMusic - GPU chahiye"],
["MusicGen","MusicGen - sirf dhun, GPU chahiye"],
["MusicGen Stereo","MusicGen Stereo - sirf dhun, GPU chahiye"],
["Stable Audio Open","Stable Audio Open - sirf dhun, GPU chahiye"],
["JASCO","JASCO - sirf dhun, GPU chahiye"],
["AudioLDM 2","AudioLDM 2 - dhun, GPU chahiye"],
["Bark","Bark - awaz, GPU chahiye"],
["Eleven Music","Eleven Music - paise wali chabi chahiye"],
["Google Lyria","Google Lyria - paise wali chabi chahiye"],
["Mureka","Mureka - paise wali chabi chahiye"],
["MiniMax Music","MiniMax Music - paise wali chabi chahiye"],
["Stable Audio API","Stable Audio API - paise wali chabi chahiye"],
["Suno","Suno - jud hi nahi sakta, API nahi hai"],
["Udio","Udio - jud hi nahi sakta, API nahi hai"]
];
var engines=["hybrid","local","ace-step","soulx-singer","musicgen","stable-audio"];
function banao(id,label,opts,val){
 if(document.getElementById(id))return;
 var d=document.createElement('div');d.innerHTML='<label>'+label+'</label>';
 var sel=document.createElement('select');sel.id=id;
 opts.forEach(function(o){var v=Array.isArray(o)?o[0]:o,t=Array.isArray(o)?o[1]:o;var op=document.createElement('option');op.value=v;op.textContent=t;if(v===val)op.selected=true;sel.appendChild(op);});
 d.appendChild(sel);
 var btn=document.getElementById('generateBtn');
 if(btn&&btn.parentNode)btn.parentNode.insertBefore(d,btn);else document.body.appendChild(d);
}
document.addEventListener('DOMContentLoaded',function(){
 banao('modelSelect','Model (duniya ke bade model, sach haal ke sath)',models,'local');
 banao('engineSelect','Engine',engines,'hybrid');
 banao('voiceSelect','Awaz (mahila / purush / dono)',['dono','mahila','purush'],'dono');
 var btn=document.getElementById('generateBtn');
 if(btn)btn.addEventListener('click',function(e){var m=document.getElementById('modelSelect').value;if(m!=='local'){e.preventDefault();e.stopImmediatePropagation();alert(m+' abhi juda nahi hai. Chalu sirf Local Worker hai. GPU ya chabi lagegi tab chalega.');return;}
  var seting={model:document.getElementById('modelSelect').value,engine:document.getElementById('engineSelect').value,awaz:document.getElementById('voiceSelect').value,singerEngine:'soulx-singer',lyrics:(document.getElementById('lyrics')||{}).value||'',bhasha:(document.getElementById('language')||{}).value||'hi'};
  localStorage.setItem('ganaSetting',JSON.stringify(seting));
  var st=document.getElementById('status');if(st)st.textContent='Chuna model: '+seting.model+' | Engine: '+seting.engine+' | Awaz: '+seting.awaz;
 },true);
});
})();
(function(){var f=window.fetch;window.fetch=function(u,o){try{if(typeof u==='string'&&u.indexOf('/api/jobs')===0&&o&&o.method==='POST'&&o.body){var d=JSON.parse(o.body);d.model=(document.getElementById('modelSelect')||{}).value||'local';d.engine=(document.getElementById('engineSelect')||{}).value||'hybrid';d.awaz=(document.getElementById('voiceSelect')||{}).value||'dono';d.singerEngine='soulx-singer';o.body=JSON.stringify(d);}}catch(e){}return f(u,o);};})();
