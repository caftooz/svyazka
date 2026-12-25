'use strict';
const folded=new Set();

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
    const expanded=children.length&&(search||!folded.has(node.id));
    order.push({node,depth,expanded,children});
    if(expanded)for(const child of children)walk(child,depth+1);
  }
  roots.sort(compare).forEach(n=>walk(n,0));
  const parents=rows.filter(p=>nodes.get(p.id).children.length);
  const closed=parents.length&&parents.every(p=>folded.has(p.id));
  const count=rows.filter(p=>p.kind==='page'&&(!search||nodes.get(p.id).hit)).length;
  $('#list').innerHTML=(warning?`<div class="surface">${esc(warning)}<br><button class="link" id="retry">Повторить</button></div>`:'')+
    (rows.some(p=>p.restricted)?'<p class="sub">Названия некоторых папок недоступны. Проверьте право read:folder:confluence.</p>':'')+
    `<div class="treeHead spread"><small>${search?'Найдено':'Страниц'} · ${count}</small>
      ${search?'<button class="link" id="resetTree">Сбросить поиск</button>':parents.length?`<button class="link" id="foldAll">${closed?'Развернуть всё':'Свернуть всё'}</button>`:''}</div>`+
    (order.length?'<div class="tree">'+order.map(({node,depth,expanded,children},i)=>{
      const folder=node.kind==='folder',canToggle=children.length&&!search;
      return `<div class="treeRow ${depth?'nested':''} ${node.hit?'hit':''}" data-level="${Math.min(depth,6)}" data-index="${i}">
        ${canToggle?`<button class="treeArrow" aria-expanded="${!!expanded}" aria-label="${expanded?'Свернуть':'Развернуть'} ${esc(node.title)}">${icon('arrow')}</button>`:'<span class="treeSpace"></span>'}
        <button class="treeTitle ${folder?'folder':'entry'}" ${folder&&!canToggle?'disabled':''}>${icon(folder?'inbox':'doc')}<span>${esc(node.title)}</span>
        ${node.children.length?`<small>${node.children.length}</small>`:''}</button></div>`;
    }).join('')+'</div>':warning?'':empty(search?'Ничего не найдено':'В пространстве нет страниц','','doc'));
  click('retry',()=>load());
  click('resetTree',()=>switchTab(2));
  click('foldAll',()=>{folded.clear();if(!closed)parents.forEach(n=>folded.add(n.id));drawTree()});
  document.querySelectorAll('.treeRow').forEach((el,i)=>{
    const node=order[i].node;
    const toggle=()=>{if(folded.has(node.id))folded.delete(node.id);else folded.add(node.id);drawTree()};
    const arrow=el.querySelector('.treeArrow');if(arrow)arrow.onclick=toggle;
    el.querySelector('.treeTitle').onclick=node.kind==='folder'?toggle:()=>openItem(node);
  });
}
