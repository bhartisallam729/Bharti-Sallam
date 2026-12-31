fetch('/shartein.json').then(r=>r.json()).then(c=>{
let box=document.createElement('div');
box.style.cssText='padding:12px;text-align:center;line-height:1.6';
box.innerHTML='<b>'+c.app+'</b><br>All World | '+c.models.length+' Gana Model<br>Copyright Nahi | Naya Gana | Har Bhasha ('+c.shartein.totalLanguages+')<br><b>Awaz: Robot/Computer Nahi, Asli Insaan Jaisi</b><br>';
let sel=document.createElement('select');sel.style.cssText='width:95%;padding:12px;font-size:16px';
[['purush','Purush Awaz'],['mahila','Mahila Awaz'],['dono','Mahila + Purush Dono']].forEach(x=>{let o=document.createElement('option');o.value=x[0];o.textContent=x[1];sel.appendChild(o)});
sel.value=localStorage.getItem('shivamVoice')||'dono';sel.onchange=()=>localStorage.setItem('shivamVoice',sel.value);box.appendChild(sel);
let m=document.createElement('select');m.style.cssText='width:95%;padding:12px;font-size:16px;margin-top:8px';
c.models.forEach(n=>{let o=document.createElement('option');o.value=n;o.textContent=n;m.appendChild(o)});
m.value=localStorage.getItem('shivamModel')||c.models[0];m.onchange=()=>localStorage.setItem('shivamModel',m.value);box.appendChild(m);
document.body.prepend(box);}).catch(()=>{});