'use strict';
let lessonPages=[{items:[]}],pageIndex=0,wantedPage=0,turn=0;
const emptyPage=()=>({items:[],origin:{x:0,y:0},scale:1});
const paperCache=new Map();
let openBook,openBookId,bookLoad;
function snapshotPage(){
  lessonPages[pageIndex]={items:items.map(({fn,img,...data})=>data),origin:{...origin},scale};
}
async function pdfLibrary(){
  const lib=await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
  return lib;
}
async function loadBook(id){
  if(id===openBookId && openBook)return openBook;
  const entry=await dbRequest(db.transaction('books').objectStore('books').get(id));
  if(!entry)throw Error('book missing');
  const lib=await pdfLibrary();
  return lib.getDocument({data:await entry.file.arrayBuffer(),isEvalSupported:false}).promise;
}
function paperImage(item){
  const key=item.book+'/'+item.number;
  if(paperCache.has(key))return paperCache.get(key);
  const pending=(async()=>{
    if(!bookLoad||bookLoad.id!==item.book)bookLoad={id:item.book,promise:loadBook(item.book)};
    const doc=await bookLoad.promise;
    const page=await doc.getPage(item.number),base=page.getViewport({scale:1});
    const view=page.getViewport({scale:Math.min(2,1750/Math.max(base.width,base.height))});
    const canvas=document.createElement('canvas');canvas.width=Math.ceil(view.width);canvas.height=Math.ceil(view.height);
    await page.render({canvasContext:canvas.getContext('2d'),viewport:view}).promise;
    return canvas;
  })();
  paperCache.set(key,pending);
  if(paperCache.size>5)paperCache.delete(paperCache.keys().next().value);
  pending.catch(()=>{if(paperCache.get(key)===pending)paperCache.delete(key);if(bookLoad?.id===item.book)bookLoad=null});
  return pending;
}
async function restorePage(page){
  return Promise.all(page.items.map(async o=>{
    if(o.type==='graph')return {...o,fn:formula(o.expr)};
    if(o.book){
      const img=await paperImage(o),w=o.w||800,h=o.h||w*img.height/img.width;
      return {...o,img,w,h};
    }
    if(o.type==='img'){const img=new Image();img.src=o.src;await img.decode();return {...o,img}}
    return o;
  }));
}
function applyPage(page,restored){
  items=restored;origin=page.origin||{x:16,y:12};scale=page.scale||1;
  if(!page.scale && items[0]?.book){
    const paper=items[0];
    scale=Math.max(.02,Math.min((board.clientWidth-32)/paper.w,(board.clientHeight-24)/paper.h,1.5));
    origin={x:(board.clientWidth-paper.w*scale)/2,y:12};
  }
  history=[];gesture=null;draft=null;selection=null;revision++;sceneKey='';closeSide();redraw();
}
async function displayPage(page){applyPage(page,await restorePage(page))}
const pager=$('pager');
function pageButton(id,label,title){
  const button=document.createElement('button');button.id=id;button.textContent=label;button.title=title;button.setAttribute('aria-label',title);pager.append(button);return button;
}
const addPage=pageButton('addPage','＋ Бет','Жаңа бет қосу');
const removePages=pageButton('removePages','Өшіру…','Беттерді өшіру');
function updatePager(index=pageIndex){
  const select=$('pageSelect');
  if(select.length!==lessonPages.length){
    const options=document.createDocumentFragment();
    lessonPages.forEach((_,i)=>options.append(new Option((i+1)+' / '+lessonPages.length,i)));
    select.replaceChildren(options);
  }
  wantedPage=index;select.value=index;pager.hidden=false;
  $('prevPage').disabled=index===0;$('nextPage').disabled=index===lessonPages.length-1;
}
function navigationLock(on){
  board.inert=on;document.querySelector('header').inert=on;document.querySelector('nav').inert=on;
  addPage.disabled=on;removePages.disabled=on;
}
let switching=false;
let pageJob=Promise.resolve();
async function goPage(index){
  if(index<0||index>=lessonPages.length)return false;
  const token=++turn;
  if(!switching)snapshotPage();
  switching=true;navigationLock(true);updatePager(index);status((index+1)+'-бет ашылуда…');
  try{
    const page=lessonPages[index];
    // Collapse queued clicks while a PDF page is rendering.
    const job=pageJob.then(()=>token===turn?restorePage(page):null);
    pageJob=job.catch(()=>{});
    const restored=await job;
    if(token!==turn)return false;
    applyPage(page,restored);pageIndex=index;queueSave();status((index+1)+'-бет');
    const next=lessonPages[index+1]?.items[0];
    if(next?.book)paperImage(next).catch(()=>{});
    return true;
  }catch{if(token===turn){updatePager();status('Бетті ашу мүмкін болмады. Қайта таңдаңыз.')}return false}
  finally{if(token===turn){switching=false;navigationLock(false)}}
}
$('prevPage').onclick=()=>goPage(wantedPage-1);$('nextPage').onclick=()=>goPage(wantedPage+1);
$('pageSelect').onchange=e=>goPage(Number(e.target.value));
addPage.onclick=()=>{lessonPages.push(emptyPage());goPage(lessonPages.length-1)};
removePages.onclick=async()=>{
  const confirmation=form('Беттерді өшіру','<label>Өшіру ауқымы<select id="removeScope"><option value="one">Осы бетті өшіру</option><option value="all">Осы тақтадағы барлық бетті өшіру</option></select></label><p>Таңдалған беттердегі жазбалар да өшіріледі.</p>');
  $('ok').textContent='Өшіру';
  const ok=await confirmation;
  if(!ok)return;
  const all=$('removeScope').value==='all';
  snapshotPage();
  const remaining=all?[]:lessonPages.filter((_,i)=>i!==pageIndex);
  const bookIds=pages=>new Set(pages.flatMap(p=>p.items.filter(o=>o.book).map(o=>o.book)));
  const retained=bookIds(remaining);
  const removed=[...bookIds(lessonPages)].filter(id=>!retained.has(id));
  if(!remaining.length)remaining.push(emptyPage());
  const index=Math.min(pageIndex,remaining.length-1);
  document.body.inert=true;
  try{
    await displayPage(remaining[index]);lessonPages=remaining;pageIndex=index;updatePager();
    await saveNow(removed);
    if(removed.includes(openBookId)){openBook=null;openBookId=null;bookLoad=null;paperCache.clear()}
    status(all?'Барлық бет өшірілді. Жаңа бос бет ашылды.':'Бет өшірілді.');
  }catch{status('Бетті өшіру немесе өзгерісті сақтау мүмкін болмады.')}
  finally{document.body.inert=false}
};
$('pdf').onchange=async()=>{
  const file=$('pdf').files[0];$('pdf').value='';if(!file)return;
  document.body.inert=true;status('PDF беттері ашылуда…');
  try{
    if(!db)throw Error('storage');
    const lib=await pdfLibrary(),doc=await lib.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise;
    const id=crypto.randomUUID(),tx=db.transaction('books','readwrite');
    tx.objectStore('books').put({id,file});
    await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=tx.onerror=()=>no(tx.error)});
    openBook=doc;openBookId=id;bookLoad=null;
    const pages=Array.from({length:doc.numPages},(_,i)=>({items:[{type:'img',book:id,number:i+1,x:0,y:0}]}));
    const restored=await restorePage(pages[0]);
    snapshotPage();
    if(lessonPages.length===1&&!items.length)lessonPages=[];
    pageIndex=lessonPages.length;lessonPages.push(...pages);applyPage(pages[0],restored);updatePager();
    await saveNow();status(file.name+' · '+doc.numPages+' бет ашылды.');
    if(pages[1])paperImage(pages[1].items[0]).catch(()=>{});
  }catch{status('PDF ашу немесе сақтау мүмкін болмады. Файлды, бос орынды және интернетті тексеріңіз.')}
  finally{document.body.inert=false}
};
function openEditor(){location.hash='board';$('landing').hidden=true;redraw()}
function renderHome(){
  const host=$('lessons');host.replaceChildren();
  for(const option of $('boards').options){
    const button=make('button',option.text,host);
    button.onclick=async()=>{try{const r=await readBoard(option.value);await switchBoard(r);openEditor()}catch{button.textContent='Тақтаны ашу мүмкін болмады'}};
  }
  if(!host.children.length)make('p','Алғашқы сабақты «Жаңа тақта» арқылы ашыңыз.',host);
}
$('createLesson').onclick=async()=>{
  const before=currentId;
  await $('newBoard').onclick();
  if(currentId!==before)openEditor();
};
window.addEventListener('hashchange',()=>{
  if(location.hash==='#board'&&currentId){$('landing').hidden=true;redraw()}
  else{$('landing').hidden=false;renderHome();saveNow().catch(()=>{})}
});
(async()=>{
  $('createLesson').disabled=true;
  await start();renderHome();$('landing').hidden=location.hash==='#board'&&!!currentId;
  $('createLesson').disabled=false;
})();
