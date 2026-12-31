setInterval(async()=>{
 let radios=[...document.querySelectorAll('input[type=radio]')];
 let item=radios.map(r=>r.closest('label,li,div')).find(e=>e&&/Punjabi|Marathi|Bengali/.test(e.textContent));
 if(!item||item.dataset.fullDone)return;
 let box=item.parentElement; if(box.dataset.fullDone)return; box.dataset.fullDone=1;
 let tpl=item.cloneNode(true);
 let L=await(await fetch('languages.json')).json();
 box.innerHTML=''; let i=0;
 function add(){let f=document.createDocumentFragment();
  for(let n=0;n<300&&i<L.length;n++,i++){let e=tpl.cloneNode(true);
   e.querySelectorAll('*').forEach(x=>{if(x.children.length==0&&x.textContent.trim())x.textContent=L[i]});
   if(e.children.length==0)e.textContent=L[i];
   let r=e.querySelector('input'); if(r){r.value=L[i];r.checked=localStorage.myLang==L[i];
    r.onchange=()=>{localStorage.myLang=L[i];alert('Active Language: '+L[i])}}
   e.onclick=()=>{localStorage.myLang=e.textContent.trim()};
   f.appendChild(e)}
  box.appendChild(f)}
 add(); box.style.maxHeight='70vh'; box.style.overflowY='auto';
 box.onscroll=()=>{if(box.scrollTop+box.clientHeight>box.scrollHeight-500)add()};
},1000);
