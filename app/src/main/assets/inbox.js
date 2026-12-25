'use strict';
// Each row addresses a slice of a paragraph. Never flatten the entire Confluence page.
function inboxRows(doc){
  const result=[];
  function walk(node,ancestors){
    const children=node.content||[];
    if(node.type==='paragraph'){
      let start=0;
      for(let end=0;end<=children.length;end++){
        if(end<children.length&&children[end].type!=='hardBreak')continue;
        const parts=children.slice(start,end);
        const text=parts.map(plain).join('');
        if(text.trim()){
          const supported=parts.every(n=>n.type==='text');
          result.push({text,supported,parts,node,start,end,ancestors});
        }
        start=end+1;
      }
    }else if(['doc','orderedList','bulletList','listItem','blockquote'].includes(node.type)){
      for(const child of children)walk(child,[...ancestors,node]);
    }
  }
  walk(doc,[]);return result;
}
const inboxParagraph=text=>({type:'paragraph',content:text?[{type:'text',text}]:[]});
function changeInbox(doc,index,action,value){
  const copy=clone(doc);
  const items=inboxRows(copy);
  if(action==='add'){
    const last=copy.content[copy.content.length-1],p=inboxParagraph(value);
    if(last?.type==='bulletList'||last?.type==='orderedList')last.content.push({type:'listItem',content:[p]});
    else if(last?.type==='paragraph'&&!last.content?.length)last.content=p.content;
    else if(last?.type==='paragraph'&&last.content.some(n=>n.type==='hardBreak')){
      if(last.content[last.content.length-1].type!=='hardBreak')last.content.push({type:'hardBreak'});
      last.content.push(...p.content);
    }else copy.content.push(p);
    return copy;
  }
  const row=items[index];
  if(!row||!row.supported)throw Error('Для этой строки откройте страницу в редакторе.');
  const {node,start,end,ancestors,parts}=row;
  const content=node.content;
  if(action==='edit'){
    // Keep formatted runs outside the changed range, including their links.
    let first=0,tail=0;
    while(first<Math.min(value.length,row.text.length)&&row.text[first]===value[first])first++;
    while(tail<Math.min(value.length,row.text.length)-first&&row.text[row.text.length-tail-1]===value[value.length-tail-1])tail++;
    const slice=(a,b)=>{
      let offset=0;
      return parts.map(part=>{
        const text=part.text.slice(Math.max(0,a-offset),Math.max(0,b-offset));
        offset+=part.text.length;
        return {...part,text};
      }).filter(part=>part.text);
    };
    const middle=value.slice(first,value.length-tail);
    const insert=middle?[parts.length===1?{...parts[0],text:middle}:{type:'text',text:middle}]:[];
    content.splice(start,end-start,...slice(0,first),...insert,...slice(row.text.length-tail,row.text.length));
  }else if(action==='remove'){
    if(start>0)content.splice(start-1,end-start+1);
    else if(end<content.length)content.splice(0,end+1);
    else{
      let current=node;
      for(const parent of [...ancestors].reverse()){
        if(parent.type==='listItem'&&parent.content[0]===current&&parent.content.length>1&&parent.content[1].type!=='paragraph'){
          current.content=[];break;
        }
        parent.content.splice(parent.content.indexOf(current),1);
        if(parent.content.length)break;
        current=parent;
      }
    }
    if(!copy.content.length)copy.content.push(inboxParagraph(''));
  }else throw Error('Неизвестное действие');
  return copy;
}
async function findInbox(){
  const pages=await spacePages();
  const byId=new Map(pages.map(p=>[p.id,p]));
  const matches=pages.filter(p=>{
    if(p.kind!=='page'||p.title.trim().toLowerCase()!=='inbox')return false;
    if(!profile.parent||p.id===profile.parent)return true;
    const visited=new Set();
    for(let n=p;n&&!visited.has(n.id);n=byId.get(n.parentId)){
      if(n.parentId===profile.parent)return true;
      visited.add(n.id);
    }
    return false;
  });
  if(matches.length>1)throw Error('Найдено несколько страниц Inbox. Выберите их общую родительскую страницу точнее в настройках.');
  if(!matches.length)throw Error('Нет доступной страницы «Inbox» в разделе «'+(profile.bank||profile.spaceName)+'». Проверьте имя страницы и ID банка идей в настройках.');
  return matches[0];
}
async function writeInbox(page,model,index,action,text){
  if(editDrafts[docKey(page.id)])throw Error('Сначала завершите редактирование черновика страницы Inbox.');
  const doc=changeInbox(model.doc,index,action,text);
  try{await commitPage(page,{...model,doc})}
  catch(e){if(e.message===versionConflict)throw Error('Inbox изменился. Обновите список перед правкой.');throw e}
  load();
}
async function removeInboxSource(source){
  const page=await findInbox();
  if(page.id!==source.id)throw Error('страница Inbox изменилась');
  const model=await pageModel(page);
  if(model.version!==source.version||inboxRows(model.doc)[source.index]?.text!==source.text)
    throw Error('список уже изменился, исходная строка сохранена');
  await writeInbox(page,model,source.index,'remove');
}
async function openInbox(knownPage){
  const ticket=show('Inbox',loading());
  try{
    const page=knownPage||await findInbox();
    if(ticket!==modal)return;
    const model=await pageModel(page);
    if(ticket!==modal)return;
    if(model.title.trim().toLowerCase()!=='inbox')throw Error('Название страницы изменилось. Обновите список.');
    const items=inboxRows(model.doc);
    const backToList=()=>openInbox();
    function drawInbox(){
      show('Inbox',`<div class="spread"><div class="grow"><small>${esc(profile.bank||profile.spaceName)}</small><h2>Короткие мысли</h2></div>
        <button id="refreshInbox" class="icon" aria-label="Обновить Inbox">${icon('refresh')}</button></div>
        <form class="row quick"><input id="quickText" aria-label="Новая мысль" placeholder="Записать мысль…" required maxlength="4000" enterkeyhint="send">
        <button type="submit" class="primary" id="submit" aria-label="Добавить мысль">${icon('plus')}</button></form>
        <div class="spread"><small>Идей · ${items.length}</small><button class="link" id="inboxPage">Открыть страницу ${icon('arrow')}</button></div>
        ${editDrafts[docKey(page.id)]?'<p class="sub red">Есть черновик Inbox. Сохраните или удалите его в редакторе страницы.</p>':''}
        <div class="thoughts">${items.map((item,i)=>`<button class="thought" data-i="${i}"><span>${i+1}</span><span class="grow">${esc(item.text)}</span>${icon('arrow')}</button>`).join('')||empty('Добавьте первую мысль в Inbox','','inbox')}</div>`);
      click('refreshInbox',backToList);
      click('inboxPage',()=>openItem(page,backToList));
      document.querySelectorAll('.thought').forEach((el,i)=>el.onclick=()=>details(i));
      submit(async()=>{
        const input=$('#quickText'),text=input.value.trim();
        if(!text)throw Error('Введите мысль');
        input.readOnly=true;
        try{await writeInbox(page,model,-1,'add',text);await openInbox(page)}
        finally{input.readOnly=false}
      });
    }
    function details(index){
      const item=items[index];
      const resume=()=>details(index);
      show('Мысль из Inbox',`<form>
        ${field('thoughtText','Текст мысли','Одна строка',item.text,item.supported?'required':'readonly')}
        ${item.supported?primary('Сохранить изменения'):'<p class="sub">В строке есть встроенные объекты. Правьте их на исходной странице.</p>'}
        </form>
        <button id="promote" class="soft">${icon('doc')}Создать заметку</button>
        ${item.supported?`<button id="deleteThought" class="danger">${icon('trash')}Удалить мысль</button>`:'<button class="white" id="original">Открыть страницу</button>'}`,drawInbox);
      click('original',()=>openItem(page,backToList));
      if(item.supported)submit(async()=>{
        const input=$('#thoughtText'),text=input.value.trim();
        if(!text)throw Error('Введите мысль или нажмите «Удалить мысль»');
        if(text===item.text){drawInbox();return}
        input.readOnly=true;
        try{await writeInbox(page,model,index,'edit',text);await openInbox(page)}
        finally{input.readOnly=false}
      });
      click('promote',()=>{
        if(locked)return;
        const text=val('thoughtText');if(!text){notify('Введите текст мысли');return}
        compose({demo,title:text.slice(0,90),text,tags:'',time:stamp(),
          inbox:{id:page.id,version:model.version,index,text:item.text,supported:item.supported}});
      });
      click('deleteThought',()=>{
        if(locked)return;
        show('Подтверждение',`<h2>Удалить мысль из Inbox?</h2><div class="surface">${esc(item.text)}</div>
          <button class="white" id="cancelThought">Отмена</button>
          <button class="danger" id="confirmThought">Удалить мысль</button>`,resume);
        click('cancelThought',resume);
        bind('confirmThought',async()=>{await writeInbox(page,model,index,'remove');await openInbox(page)});
      });
    }
    drawInbox();
  }catch(e){
    if(ticket===modal){
      show('Inbox',empty(e.message,'<button class="soft" id="retryInbox">Повторить</button>','inbox'));
      click('retryInbox',openInbox);
    }
  }
}
