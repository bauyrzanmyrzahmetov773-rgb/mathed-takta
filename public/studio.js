'use strict';
const panel=document.querySelector('aside'),settings=$('settings'),scene=document.createElement('canvas'),sc=scene.getContext('2d');
let sceneKey='',ready=false,currentId='',db,saveTimer,boardName='',panelVersion=0;
function drawScene(w,h,d){
  const key=[board.width,board.height,origin.x,origin.y,scale,revision].join('/');
  if(key!==sceneKey){
    scene.width=board.width;scene.height=board.height;
    sc.setTransform(d*scale,0,0,d*scale,d*origin.x,d*origin.y);
    items.forEach(o=>paint(sc,o));sceneKey=key;
  }
  ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(scene,0,0);ctx.restore();
}
function eraseSegment(from,to){
  if(from!==to)gesture.eraser.points.push(to);
  paint(sc,{type:'erase',width:eraserSize/scale,points:[from,to]});
}
function dbRequest(req){return new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
function records(){return db.transaction('boards').objectStore('boards')}
const backupKey='mathed-boards-v1';
function fallbackList(){return JSON.parse(localStorage.getItem(backupKey)||'[]')}
async function readBoard(id){return db?dbRequest(records().get(id)):fallbackList().find(r=>r.id===id)}
function saveNow(retiredBooks=[]){
  clearTimeout(saveTimer);if(!ready||!currentId)return Promise.resolve();
  snapshotPage();
  const record={id:currentId,name:boardName,pages:lessonPages,pageIndex,updated:Date.now()};
  if(!db){
    try{const list=fallbackList().filter(r=>r.id!==currentId);list.push(record);localStorage.setItem(backupKey,JSON.stringify(list));return Promise.resolve()}
    catch(e){return Promise.reject(e)}
  }
  const tx=db.transaction(retiredBooks.length?['boards','books']:['boards'],'readwrite');
  tx.objectStore('boards').put(record);
  for(const id of retiredBooks)tx.objectStore('books').delete(id);
  return new Promise((ok,no)=>{tx.oncomplete=ok;tx.onerror=()=>no(tx.error);tx.onabort=()=>no(tx.error)});
}
function queueSave(){clearTimeout(saveTimer);saveTimer=setTimeout(()=>saveNow().catch(()=>status('Сақтау мүмкін болмады. Сабақты суретке сақтаңыз.')),120)}
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveNow().catch(()=>{})});
window.addEventListener('pagehide',()=>{saveNow().catch(()=>{})});
async function switchBoard(record){
  if(!record)return;
  await saveNow();ready=false;document.body.inert=true;
  try{
    const pages=record.pages?.length?record.pages:[{items:record.items||[],origin:record.origin,scale:record.scale}];
    const index=Math.min(record.pageIndex||0,pages.length-1);
    await displayPage(pages[index]);
    lessonPages=pages;pageIndex=index;currentId=record.id;boardName=record.name;updatePager();
    history=[];draft=null;gesture=null;selection=null;revision++;sceneKey='';
    const select=$('boards');if(!Array.from(select.options).some(o=>o.value===currentId))select.add(new Option(boardName,currentId));
    select.value=currentId;localStorage.setItem('mathed-last-board',currentId);
    closeSide();hideSettings();modeSet('pen');refreshCursor();redraw();status('Есепті жазып, тексеру үшін қоршаңыз.');
  }finally{document.body.inert=false;ready=true}
  await saveNow();
}
function fresh(name){return {id:crypto.randomUUID(),name,items:[]}}
async function start(){
  try{const request=indexedDB.open('mathed-studio',2);request.onupgradeneeded=()=>{for(const name of ['boards','books'])if(!request.result.objectStoreNames.contains(name))request.result.createObjectStore(name,{keyPath:'id'})};db=await dbRequest(request).catch(()=>null);
    const list=db?await dbRequest(records().getAll()):fallbackList();list.forEach(o=>$('boards').add(new Option(o.name,o.id)));
    if(location.hash==='#board')await switchBoard(list.find(o=>o.id===localStorage.getItem('mathed-last-board'))||list[0]||fresh('Менің тақтам'));
    else ready=true;
  }catch{ready=true;status('Тақтаны автоматты сақтау қолжетімсіз.')}
}
$('boards').onchange=async()=>{const id=$('boards').value;try{await switchBoard(await readBoard(id))}catch{status('Тақтаны ашу мүмкін болмады.')}};
$('newBoard').onclick=async()=>{const result=form('Жаңа тақта','<label>Тақтаның аты<input id="newName" required maxlength="80" placeholder="Мысалы, 7А · Теңдеулер"></label>');$('ok').textContent='Ашу';$('newName').focus();if(!await result)return;const name=$('newName').value.trim();if(name)await switchBoard(fresh(name))};
function make(tag,text,parent){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(parent)parent.append(n);return n}
function hideSettings(){settings.hidden=true}
function refreshCursor(){
  const svg=mode==='pen'?'<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30"><path d="M2 27l3-9L21 2l6 6-16 16z" fill="'+penColor+'" stroke="white" stroke-width="2"/><path d="M2 27l3-9 6 6z" fill="#52656a"/></svg>':
    '<svg xmlns="http://www.w3.org/2000/svg" width="'+(eraserSize+4)+'" height="'+(eraserSize+4)+'"><circle cx="50%" cy="50%" r="'+eraserSize/2+'" fill="#d8f1ed" fill-opacity=".45" stroke="#376a70"/><path d="m7 11 5-5 4 4-5 5z" fill="#efa7ab" stroke="#465b63"/></svg>';
  if(mode==='pen'||mode==='erase'){const hot=mode==='pen'?'2 27':(eraserSize/2+2)+' '+(eraserSize/2+2);board.style.cursor='url("data:image/svg+xml,'+encodeURIComponent(svg)+'") '+hot+', crosshair'}
}
function toolMenu(btn){
  settings.replaceChildren();settings.hidden=false;
  const pos=btn.getBoundingClientRect();settings.style.left=Math.max(5,Math.min(innerWidth-295,pos.left))+'px';settings.style.top=pos.bottom+6+'px';
  if(mode==='pen'){
    const label=make('label','Қалам қалыңдығы ',settings),range=make('input',undefined,label),out=make('output',penWidth+' px',label);
    range.type='range';range.min=1;range.max=18;range.value=penWidth;range.oninput=()=>{penWidth=+range.value;out.textContent=penWidth+' px'};
    const colors=make('div',undefined,settings);
    for(const color of ['#20374b','#1966cc','#128568','#c53745','#8c50bb']){const b=make('button','',colors);b.className='swatch';b.style.background=color;b.title=color;b.onclick=()=>{penColor=color;picker.value=color;refreshCursor()}}
    const picker=make('input',undefined,colors);picker.type='color';picker.value=penColor;picker.title='Басқа түс';picker.oninput=()=>{penColor=picker.value;refreshCursor()};
  }else{
    for(const [name,size] of [['Кіші',12],['Орташа',28],['Үлкен',54]]){const b=make('button',name,settings);b.classList.toggle('active',size===eraserSize);b.onclick=()=>{eraserSize=size;refreshCursor();hideSettings()}}
    make('button','Бәрін өшіру',settings).onclick=()=>{checkpoint();items=[];selection=null;closeSide();hideSettings();redraw();status('Тақта тазартылды. «Кері» арқылы қалпына келтіре аласыз.')};
  }
}
eraserSize=28;
document.querySelectorAll('[data-mode]').forEach(btn=>btn.onclick=()=>{modeSet(btn.dataset.mode);refreshCursor();if(['pen','erase'].includes(mode))toolMenu(btn);else hideSettings()});
document.addEventListener('pointerdown',e=>{if(!settings.contains(e.target)&&!e.target.closest('[data-mode]'))hideSettings()});
function closeSide(){panel.hidden=true;panelVersion++}
$('closeSide').onclick=closeSide;
function side(title){panelVersion++;panel.hidden=false;$('sideTitle').textContent=title;$('sideBody').replaceChildren();return $('sideBody')}
function mathField(tag,text,parent){const element=make(tag,undefined,parent);showMath(element,text);return element}
function explain(r){const el=side(r.status==='wrong'?'Шешімін талдау':'Жазуды нақтылау');for(const [title,t] of [['Есеп',r.problem],['Қай жерде қате кетті?',r.error]])if(t){make('h3',title,el);mathField('p',t,el)}
  if(r.solution?.length){make('h3','Шығарылуы',el);const ol=make('ol',undefined,el);r.solution.forEach(t=>mathField('li',t,ol))}
  if(r.answer){make('h3','Жауабы',el);mathField('p',r.answer,el)}
}
async function ai(payload){
  const r=await fetch('/api/check',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const data=await r.json().catch(()=>({}));if(!r.ok)throw Error(data.message||'ЖИ қызметіне қосылу мүмкін болмады.');return data;
}
$('check').onclick=async()=>{
  if(busy||!ready)return;
  if(!selection){modeSet('circle');hideSettings();status('Тексеру үшін бір есепті басынан соңына дейін қоршаңыз.');return}
  const a={...selection},source=items.filter(o=>o.type!=='label'&&overlaps(bounds(o),a));
  if(!source.some(o=>o.type!=='erase'))return status('Қоршаудың ішіне есепті енгізіңіз.');
  const rev=revision;busy=true;$('check').disabled=true;status('Gemini есепті тексеруде…');
  try{
    const image=renderArea(a,source,1440,true).toDataURL('image/jpeg',.84).split(',')[1];
    const r=await ai({action:'check',image});
    if(rev!==revision)return status('Тақта өзгерді. Есепті қайта тексеріңіз.');
    if(r.status==='unclear'){explain(r);return status('Жазуды нақтылап, қайта тексеріңіз.')}
    if(!['correct','wrong'].includes(r.status))throw Error('Жауапты оқу мүмкін болмады.');
    const coord=(v,f)=>Number.isFinite(v)?Math.max(0,Math.min(1,v)):f;
    const anchor={x:a.x+a.w*coord(r.x,.85),y:a.y+a.h*coord(r.y,.82)},good=r.status==='correct';
    checkpoint();items=items.filter(o=>o.type!=='label'||!inside(o.anchor,a));
    items.push({type:'label',anchor,x:anchor.x+5,y:anchor.y-13,w:36,h:28,lines:[good?'✓':'−'],color:good?'#126546':'#ad2836',bg:good?'#d8f6e6':'#ffe4e4',feedback:r});selection=null;
    if(good)closeSide();else explain(r);redraw();status(good?'Дұрыс.':'Қате табылды. Шешімі оң жақта көрсетілді.');
  }catch(e){status(e.message)}finally{busy=false;$('check').disabled=false}
};
board.addEventListener('pointerdown',e=>{const p=point(e),label=items.findLast(o=>o.type==='label'&&o.feedback?.status==='wrong'&&inside(p,o));if(label&&mode!=='erase'){e.stopImmediatePropagation();explain(label.feedback)}},true);
function assistantPanel(tab='ask'){
  const el=side('ЖИ көмекші'),tabs=make('div',undefined,el);
  for(const [id,name] of [['ask','Сұрақ қою'],['quiz','Тест құрастыру']]){const b=make('button',name,tabs);b.classList.toggle('active',tab===id);b.onclick=()=>assistantPanel(id)}
  const f=make('form',undefined,el);
  function field(title,tag,options){const l=make('label',title,f),input=make(tag,undefined,l);if(options)options.forEach(t=>input.add(new Option(t,t)));input.required=true;return input}
  let question,level,subject,topic,count;
  if(tab==='ask'){question=field('Сұрағыңыз','textarea');question.rows=4;question.maxLength=3000;question.focus()}
  else{level=field('Оқу деңгейі','select',[...Array.from({length:11},(_,i)=>(i+1)+'-сынып'),'Жоғары математика']);subject=field('Пән','select',['Математика','Алгебра','Геометрия']);topic=field('Тақырып','input');topic.maxLength=200;count=field('Сұрақ саны','select',['3','5','10'])}
  const send=make('button',tab==='ask'?'Жауап алу':'Тест дайындау',f);send.className='primary';const result=make('div',undefined,el);result.setAttribute('aria-live','polite');
  f.onsubmit=async e=>{e.preventDefault();const version=panelVersion;send.disabled=true;result.textContent='Gemini жауап дайындауда…';
    try{const data=await ai(tab==='ask'?{action:tab,question:question.value}:{action:tab,level:level.value,subject:subject.value,topic:topic.value,count:+count.value});
      if(version!==panelVersion)return;result.replaceChildren();
      if(tab==='ask')mathField('p',data.answer,result);else{
        data.questions.forEach((q,i)=>{const group=make('fieldset',undefined,result);mathField('legend',(i+1)+'. '+q.question,group);
          q.choices.forEach((c,j)=>{const l=make('label',undefined,group),radio=make('input',undefined,l);radio.type='radio';radio.name='q'+i;radio.value=j;mathField('span',' '+c,l)});
        });
        const check=make('button','Тестті тексеру',result);
        check.onclick=()=>{let score=0;const groups=result.querySelectorAll('fieldset');data.questions.forEach((q,i)=>{const box=groups[i],selected=box.querySelector(':checked');let ok=selected&&+selected.value===q.correct;if(ok)score++;let feedback=box.querySelector('p')||make('p',undefined,box);showMath(feedback,(ok?'✓ Дұрыс. ':'Дұрыс жауап: '+q.choices[q.correct]+'. ')+(q.explanation||''))});check.textContent='Нәтиже: '+score+' / '+groups.length};
      }
    }catch(e){result.textContent=e.message}finally{send.disabled=false}
  };
}
$('assistant').onclick=()=>assistantPanel();refreshCursor();
