'use strict';
const openBranches=new Set();

async function spacePages(cancelled=()=>false){
  if(demo)return fixture.pages.map(p=>({...p}));
  const map=new Map(),seen=new Set();
  let cursor='';
  do{
    if(cancelled())return [];
    if(seen.has(cursor))throw Error('Confluence повторил страницу результатов. Обновите список.');
    seen.add(cursor);
    const response=await api('/wiki/api/v2/spaces/'+profile.spaceId+'/pages?depth=all&status=current&limit=250'+(cursor?'&cursor='+enc(cursor):''));
    for(const p of response.results){
      map.set(String(p.id),{kind:'page',id:String(p.id),title:p.title,parentId:String(p.parentId||''),
        parentType:p.parentType,position:p.position,time:p.version?.createdAt,authorId:p.version?.authorId});
    }
    const next=response._links?.next||response.nextPageLink;
    cursor=next?new URL(next,'https://local.invalid').searchParams.get('cursor'):'';
    if(next&&!cursor)throw Error('Не удалось прочитать следующую часть дерева.');
  }while(cursor);
  // Walk up through folders without fetching documents one by one.
  const queue=[...map.values()];
  for(const child of queue){
    if(cancelled())return [];
    const id=child.parentId;
    if(!/^\d+$/.test(id)||map.has(id)||child.parentType!=='folder')continue;
    let folder={id,kind:'folder',title:'Папка · '+id};
    try{
      const data=await api('/wiki/api/v2/folders/'+id);
      Object.assign(folder,{title:data.title||folder.title,parentId:String(data.parentId||''),parentType:data.parentType,position:data.position});
    }catch{folder.restricted=true}
    map.set(id,folder);queue.push(folder);
  }
  return [...map.values()];
}

async function documentTree(term,cancelled){
  const items=await spacePages(cancelled);
  if(!term||cancelled())return {rows:items};
  const matches=new Set(),seen=new Set();
  let cursor;
  do{
    if(cancelled())return {rows:[]};
    if(seen.has(cursor))throw Error('Повтор результатов поиска. Повторите запрос.');
    seen.add(cursor);
    const r=await pages(false,cursor,term);
    r.rows.forEach(x=>matches.add(String(x.id)));cursor=r.next;
  }while(cursor);
  return {rows:items.map(x=>({...x,match:matches.has(x.id)}))};
}

function drawTree(){
  stopPageIcons();
  $('#newDocument').disabled=false;
  const mine=documentDrafts();
  const nodes=new Map(rows.map(p=>[p.id,{...p,children:[]}]));
  const roots=[],visible=new Set(),term=query.trim().toLowerCase();
  const search=!!term;
  for(const node of nodes.values()){
    const parent=nodes.get(node.parentId);
    if(parent&&parent!==node)parent.children.push(node);else roots.push(node);
    if(search&&(serverQuery?node.match:node.title.toLowerCase().includes(term))){
      node.hit=true;
      for(let n=node;n&&!visible.has(n.id);n=nodes.get(n.parentId))visible.add(n.id);
    }
  }
  const compare=(a,b)=>(a.position??Infinity)-(b.position??Infinity)||a.title.localeCompare(b.title,'ru',{numeric:true});
  const visited=new Set(),order=[];
  function walk(node,depth){
    if(visited.has(node.id)||search&&!visible.has(node.id))return;
    visited.add(node.id);
    const children=node.children.filter(c=>!search||visible.has(c.id)).sort(compare);
    const expanded=children.length&&(search||openBranches.has(node.id));
    order.push({node,depth,expanded,children});
    if(expanded)for(const child of children)walk(child,depth+1);
  }
  roots.sort(compare).forEach(n=>walk(n,0));
  const parents=rows.filter(p=>nodes.get(p.id).children.length);
  const closed=parents.length&&!roots.some(n=>n.children.length&&openBranches.has(n.id));
  const count=rows.filter(p=>p.kind==='page'&&(!search||nodes.get(p.id).hit)).length;
  $('#list').innerHTML=(!search?mine.map(d=>`<button class="card documentDraft">${tile('edit',3)}<span class="info"><strong>${esc(d.title||d.text.slice(0,55)||'Без названия')}</strong><small>Черновик · ${relative(d.time)}</small></span>${icon('arrow','arrow')}</button>`).join(''):'')+(warning?`<div class="surface">${esc(warning)}<br><button class="link" id="retry">Повторить</button></div>`:'')+
    (rows.some(p=>p.restricted)?'<p class="sub">Названия некоторых папок недоступны. Проверьте право read:folder:confluence.</p>':'')+
    `<div class="treeHead spread"><small>${search?'Найдено':'Страниц'} · ${count}</small>
      ${search?'<button class="link" id="resetTree">Сбросить поиск</button>':parents.length?`<button class="link" id="foldAll">${closed?'Развернуть всё':'Свернуть всё'}</button>`:''}</div>`+
    (order.length?'<div class="tree">'+order.map(({node,depth,expanded,children},i)=>{
      const folder=node.kind==='folder',canToggle=children.length&&!search;
      return `<div class="treeRow ${depth?'nested':''} ${node.hit?'hit':''}" data-level="${Math.min(depth,6)}" data-index="${i}" data-document-id="${esc(node.id)}">
        ${canToggle?`<button class="treeArrow" aria-expanded="${!!expanded}" aria-label="${expanded?'Свернуть':'Развернуть'} ${esc(node.title)}">${icon('arrow')}</button>`:'<span class="treeSpace"></span>'}
        <button class="treeTitle ${folder?'folder':'entry'}" ${folder&&!canToggle?'disabled':''}>${folder?icon('folder'):`<i class="pageIcon" aria-hidden="true">${pageGlyph(node)}</i>`}<span>${esc(node.title)}</span>
        ${node.children.length?`<small>${node.children.length}</small>`:''}</button>
        ${folder?'':`<button class="addChild" aria-label="Создать заметку в «${esc(node.title)}»">${icon('plus')}</button>`}</div>`;
    }).join('')+'</div>':warning?'':empty(search?'Ничего не найдено':'В пространстве нет страниц','','doc'));
  document.querySelectorAll('.documentDraft').forEach((el,i)=>el.onclick=()=>createDocument('',mine[i]));
  click('retry',()=>load());
  click('resetTree',()=>switchTab(2));
  click('foldAll',()=>{openBranches.clear();if(closed)parents.forEach(n=>openBranches.add(n.id));drawTree()});
  document.querySelectorAll('.treeRow').forEach((el,i)=>{
    const node=order[i].node;
    if(node.kind==='page'){
      el.querySelector('.addChild').onclick=()=>createDocument(node.id);
      observePageIcon(el.querySelector('.pageIcon'),node);
    }
    const toggle=()=>{if(openBranches.has(node.id))openBranches.delete(node.id);else openBranches.add(node.id);drawTree()};
    const arrow=el.querySelector('.treeArrow');if(arrow)arrow.onclick=toggle;
    el.querySelector('.treeTitle').onclick=node.kind==='folder'?toggle:()=>openItem(node);
  });
}

// Confluence stores published title emojis as hexadecimal Unicode code points.
// An opaque ID for a custom image is not a glyph and must not become a URL.
function decodePageIcon(raw){
  if(raw==null)return '';
  if(typeof raw==='object')raw=raw.unicode??raw.emoji??raw.value;
  let s=String(raw??'').trim();
  if(!s||s.length>128)return '';
  if(s[0]==='"'||s[0]==='{'){
    try{
      const data=JSON.parse(s);
      s=typeof data==='string'?data:String(data.unicode??data.emoji??data.value??'');
    }catch{return ''}
  }
  if(/^(?:U\+)?[\da-f]{2,6}(?:[-_ ](?:U\+)?[\da-f]{2,6}){0,15}$/i.test(s)){
    const codes=s.replace(/U\+/ig,'').split(/[-_ ]/).map(x=>parseInt(x,16));
    if(codes.some(n=>n>0x10ffff))return '';
    s=String.fromCodePoint(...codes);
  }
  return /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[#*0-9]\ufe0f?\u20e3)(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|[\ufe0e\ufe0f\u200d\u{e0020}-\u{e007f}]){0,15}$/u.test(s)?s:'';
}

const demoIcons={'100':'🤝','101':'🏆','102':'🏐','103':'🎉','104':'👥','105':'📋','106':'📥','107':'💡'};
let iconCache=new Map(),iconObserver,iconQueue=new Map(),iconRequests=0,iconPause=0;
function stopPageIcons(){
  iconObserver?.disconnect();iconObserver=null;iconQueue.clear();
}
function resetPageIcons(){
  stopPageIcons();iconCache=new Map();iconPause=0;
}
function pageGlyph(node){
  const symbol=demo?decodePageIcon(node.emoji||demoIcons[node.id]):iconCache.get(node.id)?.value;
  return symbol||icon('doc');
}
function observePageIcon(el,node){
  if(demo||!/^\d+$/.test(node.id))return;
  const cached=iconCache.get(node.id);
  if(cached?.until>Date.now()&&cached.time===node.time)return;
  el.dataset.pageId=node.id;
  el.dataset.version=node.time||'';
  if(!iconObserver){
    iconObserver=new IntersectionObserver((entries,observer)=>{
      if(observer!==iconObserver)return;
      for(const entry of entries){
        const target=entry.target;
        if(entry.isIntersecting)iconQueue.set(target,target.dataset.pageId);
        else iconQueue.delete(target);
      }
      requestPageIcons();
    },{root:$('main'),rootMargin:'90px 0px'});
  }
  iconObserver.observe(el);
}
function requestPageIcons(){
  while(iconRequests<2&&iconQueue.size&&Date.now()>=iconPause){
    const [el,id]=iconQueue.entries().next().value;
    iconQueue.delete(el);
    if(!el.isConnected||tab!==2)continue;
    const cache=iconCache;
    let entry=cache.get(id);
    if(!entry?.pending){
      entry={time:el.dataset.version||undefined,value:entry?.value};
      cache.set(id,entry);
      iconRequests++;
      entry.pending=api('/wiki/api/v2/pages/'+id+'/properties?key=emoji-title-published')
        .then(data=>{
          const prop=data.results?.find(x=>x.key==='emoji-title-published');
          entry.value=decodePageIcon(prop?.value);
          entry.until=Date.now()+300000;
        }).catch(e=>{
          entry.until=Date.now()+30000;
          if(cache===iconCache&&/\(429\)/.test(e.message))iconPause=Date.now()+60000;
        }).finally(()=>{
          iconRequests--;entry.pending=null;requestPageIcons();
        });
    }
    entry.pending.then(()=>{
      if(el.isConnected&&cache===iconCache)el.innerHTML=entry.value||icon('doc');
    });
  }
}

const documentScope=()=>JSON.stringify([demo,profile.host,profile.me,profile.spaceId]);
function documentDrafts(){
  return drafts.filter(d=>d.kind==='document'&&d.scope===documentScope());
}
function createDocument(parentId='',draft=null){
  const d=draft||{kind:'document',scope:documentScope(),demo,parentId,title:'',text:'',emoji:'',time:stamp()};
  const byId=new Map(rows.map(p=>[p.id,p]));
  const parents=rows.filter(p=>p.kind==='page').map(p=>{
    const names=[],seen=new Set();
    for(let n=p;n&&!seen.has(n.id);n=byId.get(n.parentId)){seen.add(n.id);names.push(n.title)}
    return {id:p.id,path:names.reverse().join(' / ')};
  }).sort((a,b)=>a.path.localeCompare(b.path,'ru',{numeric:true}));
  const missing=d.parentId&&!byId.has(d.parentId);
  const symbols=['','📄','📝','📌','💡','🎯','📋','📘','📚','📅','🔍','🚀','✅','⭐','⚡','💬','🛠️','👥','📊','🏐','🏆'];
  function keep(){
    d.title=$('#docTitle').value;d.text=$('#docBody').value;
    d.parentId=$('#docParent').value;d.time=stamp();
    drafts=drafts.filter(x=>x!==d);
    if(d.title.trim()||d.text.trim())drafts.unshift(d);
    return save('drafts',drafts);
  }
  function exit(){
    closePanel();if(tab===2)drawTree();
  }
  show('Новая заметка',`<form id="documentForm">
    <div class="spread"><small id="docSaved">${draft?'Черновик на телефоне':esc(profile.spaceName)}</small>
      <button type="submit" class="primary" id="submit">${demo?'Создать':'Опубликовать'}</button></div>
    <label for="docParent">Расположение</label>
    <select id="docParent">
      <option value="">Корень пространства</option>
      ${missing?`<option value="${esc(d.parentId)}" selected>Страница недоступна · выберите другую</option>`:''}
      ${parents.map(p=>`<option value="${esc(p.id)}" ${p.id===d.parentId?'selected':''}>${esc(p.path)}</option>`).join('')}
    </select>
    <label for="docTitle">Название</label>
    <div class="row"><button id="chooseEmoji" aria-label="Выбрать иконку" type="button" aria-expanded="false" aria-controls="emojiChoices">${esc(d.emoji)||icon('doc')}</button>
      <input class="grow" id="docTitle" placeholder="Название заметки" maxlength="255" value="${esc(d.title)}" required></div>
    <div hidden id="emojiChoices">${symbols.map((e,i)=>`<button type="button" aria-label="${e||'Стандартная иконка'}" data-symbol="${i}">${e||icon('doc')}</button>`).join('')}</div>
    ${markdownField('docBody','Markdown')}
    </form>
    <p class="sub">При закрытии текст останется в черновиках на этом устройстве.</p>
    <button type="button" id="discardDocument" class="white">Удалить черновик</button>`,()=>{
      keep().catch(()=>{});exit();
    });
  attachMarkdown('docBody',d.text);
  const form=$('#documentForm'),saved=$('#docSaved'),picker=$('#emojiChoices');
  function autosave(){
    saved.textContent='Сохранение…';
    keep().then(()=>{saved.textContent=drafts.includes(d)?'Черновик на телефоне':profile.spaceName})
      .catch(()=>{saved.textContent='Не удалось сохранить черновик'});
  }
  form.oninput=autosave;
  click('chooseEmoji',()=>{
    picker.hidden=!picker.hidden;$('#chooseEmoji').setAttribute('aria-expanded',String(!picker.hidden));
  });
  picker.querySelectorAll('button').forEach((btn,i)=>btn.onclick=()=>{
    d.emoji=symbols[i];$('#chooseEmoji').innerHTML=d.emoji||icon('doc');
    picker.hidden=true;$('#chooseEmoji').setAttribute('aria-expanded','false');autosave();
  });
  const removeDraft=async()=>{
    drafts=drafts.filter(x=>x!==d);
    await save('drafts',drafts);
  };
  click('discardDocument',()=>{
    if(locked)return;
    keep().catch(()=>{});
    if(!drafts.includes(d)){exit();return}
    const resume=()=>createDocument('',d);
    show('Удалить черновик?',`<h2>${esc(d.title||'Без названия')}</h2><p class="sub">Локальные правки будут удалены с телефона.</p>
      <button class="white" id="cancelDoc">Продолжить редактирование</button><button class="danger" id="dropDoc">Удалить черновик</button>`,resume);
    click('cancelDoc',resume);bind('dropDoc',async()=>{await removeDraft();exit()});
  });
  submit(async()=>{
    const title=val('docTitle');
    if(!title)throw Error('Введите название заметки.');
    const parent=val('docParent');
    if(parent&&byId.get(parent)?.kind!=='page')throw Error('Выберите доступную родительскую страницу.');
    const controls=[...form.elements];controls.forEach(f=>f.disabled=true);
    let page;
    try{
      await keep();
      page=await publish({kind:'document',title,text:d.text,labels:[],parentId:parent,emoji:d.emoji});
    }catch(error){controls.forEach(f=>f.disabled=false);throw error}
    // An icon or local cleanup failure must never submit the same page twice.
    let message='Заметка создана';
    if(d.emoji&&!demo){
      try{
        const value=Array.from(d.emoji,c=>c.codePointAt(0).toString(16)).join('-');
        await api('/wiki/api/v2/pages/'+page.id+'/properties',{key:'emoji-title-published',value});
      }catch{message='Заметка создана. Не удалось сохранить иконку в Confluence.'}
    }
    try{await removeDraft()}catch{message='Заметка создана. Не удалось убрать локальный черновик.'}
    for(let n=byId.get(parent),seen=new Set();n&&!seen.has(n.id);n=byId.get(n.parentId)){
      seen.add(n.id);openBranches.add(n.id);
    }
    query=serverQuery='';drawTop();closePanel();notify(message);
    if(tab!==2)return;
    const generation=request+1;
    load().then(()=>{
      if(tab!==2||generation!==request||!$('#panel').hidden)return;
      const row=document.querySelector('[data-document-id="'+CSS.escape(page.id)+'"]');
      if(row){row.classList.add('created');row.scrollIntoView({block:'nearest'})}
    });
  });
}
