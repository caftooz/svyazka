'use strict';
let seq=0, queue=new Map(), profile, demo=false, fixture, drafts=[], writeChain=Promise.resolve();
function call(op,args={}) {
  return new Promise((resolve,reject)=>{
    queue.set(++seq,{resolve,reject});
    Device.send(seq,JSON.stringify({op,...args}));
  });
}
function answer(id,err,value) {
  const entry=queue.get(id);
  queue.delete(id);
  if (!entry) return;
  if (err) return entry.reject(Error(err));
  try { entry.resolve(JSON.parse(value)); }
  catch(e) { entry.reject(Error('Некорректный ответ сервера')); }
}
const read=key=>call('read',{key});
function save(key,data){
  const value=JSON.stringify(data);
  const next=writeChain.then(()=>call('write',{key,value}));
  writeChain=next.catch(()=>notify('Не удалось сохранить данные на телефоне'));
  return next;
}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const api=(path,body,method=body?'POST':'GET')=>call('api',{path,method,data:JSON.stringify(body)});
const jira=(path,...args)=>api('/rest/api/3/'+path,...args);
const enc=encodeURIComponent;
const stamp=()=>new Date().toISOString();
const when=before=>new Date(Date.now()-before*60000).toISOString();
const statusNames=['К выполнению','В работе','Готово'];
const demoProfile={name:'Вы',me:'me',parent:'107',project:'VOL',projectName:'Волейбольная лига',space:'VOL',bank:'Банк идей',spaceName:'Волейбол'};
function samples(){
  const pages=[
    ['Подбор команды для одиночных игроков','Игрок указывает позицию и уровень. Перед турниром собираем из одиночных заявок временные команды для микста.',8,'Миша','матчмейкинг'],
    ['Рейтинг после матча','Рейтинг зависит от разницы в силе команд. Победа над фаворитом даёт больше очков.',62,'Вы','рейтинг'],
    ['Вызов на игру','Капитан выбирает соперника и предлагает дату. У второй команды есть 48 часов, чтобы принять вызов.',180,'Миша','матчи'],
    ['Финал сезона','Пригласить восемь лучших команд года на большой городской турнир.',1510,'Вы','турниры'],
    ['Роли в проекте','Игрок\nЗаполняет профиль и вступает в команду.\n\nКапитан\nПодаёт заявку и подтверждает состав.\n\nСудья\nВносит результаты матчей.',23,'Миша'],
    ['Регламент городского турнира','Этапы\nРегистрация, жеребьёвка, групповой этап и плей-офф.\n\nЗа сутки до матча капитан подтверждает участие.',380,'Вы']
  ].map(([title,text,time,author,tag],i)=>({id:String(100+i),title,text,time:when(time),author,labels:tag?['idea',tag]:[],kind:'page'}));
  const tasks=[
    ['Собрать форму регистрации',1,38,'Вы'],['Согласовать расписание игр',0,92,'Миша'],['Описать правила начисления очков',0,102,'Вы'],['Создать пространство проекта',2,500,'Миша']
  ].map(([title,group,time,author],i)=>({id:'VOL-'+(18-i),title,text:'Уточнить детали с командой и добавить результат в документацию.',group,status:statusNames[group],author,assignee:author,mine:author==='Вы',time:when(time),kind:'task',comments:[]}));
  pages.push({id:'107',title:'Банк идей',text:'Заметки проекта и мысли на будущее.',time:when(600),author:'Вы',labels:[],kind:'page'});
  for(const p of pages)if(p.labels.includes('idea'))p.parentId='107';
  pages.push({id:'106',parentId:'107',title:'Inbox',text:'Тренировка перед первым матчем\nОбмен игроками между командами\nПриз зрительских симпатий',time:when(60),author:'Вы',labels:[],kind:'page'});
  return {pages,tasks,hasTree:true};
}
const adf=text=>({type:'doc',version:1,content:text.split('\n').map(line=>({type:'paragraph',content:line?[{type:'text',text:line}]:[]}))});
function plain(n){
  if (!n) return '';
  if (typeof n==='string') return n;
  if (n.type==='hardBreak') return '\n';
  if (n.type==='mention'||n.type==='emoji') return n.attrs?.text||n.attrs?.shortName||'';
  if (n.type==='inlineCard') return n.attrs?.url||'';
  return (n.text||'')+(n.content||[]).map(plain).join('')+(['paragraph','heading','codeBlock'].includes(n.type)?'\n':'');
}
function simple(n){
  return !n || n.type==='doc' && (n.content||[]).every(p=>p.type==='paragraph' && (p.content||[]).every(t=>t.type==='text'&&!t.marks?.length));
}
function issue(row){
  const f=row.fields, s=f.status||{};
  const last=[...(row.changelog?.histories||[])].sort((a,b)=>Date.parse(b.created)-Date.parse(a.created))[0];
  const recent=last && Math.abs(Date.parse(last.created)-Date.parse(f.updated))<3000;
  return {kind:'task',id:row.key,title:f.summary,time:f.updated,status:s.name,
    group:({done:2,indeterminate:1})[s.statusCategory?.key]||0,
    mine:f.assignee?.accountId===profile.me,assignee:f.assignee?.displayName||'Не назначена',
    text:plain(f.description).replace(/\n$/,''),simple:simple(f.description),
    author:recent?last.author?.displayName:'',authorId:recent?last.author?.accountId:'', change:recent?last.items?.find(i=>i.field==='status')?.toString:''};
}
async function tasks(cursor,activity=false){
  if (demo) return {rows:fixture.tasks};
  const result=await jira('search/jql',{jql:`project = "${profile.project}" ORDER BY updated DESC`,
    fields:['summary','updated','assignee','status'],maxResults:activity?20:50,
    ...(activity?{expand:'changelog'}:{}),...(cursor?{nextPageToken:cursor}:{})});
  return {rows:result.issues.map(issue),next:result.nextPageToken};
}
async function pages(ideas,cursor,search=''){
  const terms=search.match(/[\p{L}\p{N}]+/gu)?.slice(0,10)||[];
  if(search&&!terms.length)throw Error('Для поиска введите буквы или цифры.');
  const condition=terms.map(t=>' AND text ~ "'+t+'"').join('');
  if (demo) return {rows:fixture.pages.filter(p=>(!ideas||p.labels.includes('idea'))&&terms.every(t=>(p.title+' '+p.text).toLowerCase().includes(t.toLowerCase())))};
  const cql=`space = "${profile.space}" AND type = page${ideas?' AND label = "idea"':''}${condition} ORDER BY lastmodified DESC`;
  const r=await api('/wiki/rest/api/content/search?cql='+enc(cql)+'&expand=version,metadata.labels&limit=40'+(cursor?'&cursor='+enc(cursor):''));
  const next=r._links?.next;
  return {rows:r.results.map(p=>({kind:'page',id:String(p.id),title:p.title,time:p.version?.when,
    author:p.version?.by?.displayName,authorId:p.version?.by?.accountId,labels:(p.metadata?.labels?.results||[]).map(l=>l.name)})),
    next:next?new URL(next,'https://local.invalid').searchParams.get('cursor'):null};
}
async function publish(note){
  const {title,text,labels,parentId=profile.parent,emoji}=note;
  const doc=Markdown.parse(text);
  if (demo){
    const p={kind:'page',id:String(Date.now()),parentId,emoji,title,text:plain(doc).trim(),doc,labels,time:stamp(),author:'Вы'};
    const updated={...fixture,pages:[p,...fixture.pages]};
    await save('demo',updated);fixture=updated;return p;
  }
  const value=JSON.stringify(doc);
  const rootLevel=parentId===''&&note.kind==='document';
  const p=await api('/wiki/api/v2/pages'+(rootLevel?'?root-level=true':''),{spaceId:profile.spaceId,status:'current',title,
    ...(parentId?{parentId}:{}),body:{representation:'atlas_doc_format',value}});
  return {kind:'page',id:String(p.id),title,text,time:stamp(),labels,author:profile.name};
}
async function label(p){
  if (!demo) await api('/wiki/rest/api/content/'+p.id+'/label',p.labels.map(name=>({prefix:'global',name})));
}
async function types(){
  if (demo) return [{id:'1',name:'Задача'},{id:'2',name:'Ошибка'}];
  const r=await jira('issue/createmeta/'+profile.project+'/issuetypes?maxResults=100');
  return (r.issueTypes||r.createMetaIssueType||r.values||[]).filter(t=>!t.subtask&&t.hierarchyLevel!==-1);
}
async function taskData(item){
  if (demo) item=fixture.tasks.find(t=>t.id===item.id);
  if (demo) return {...item,steps:statusNames.map((name,id)=>({name,id})).filter(s=>s.id!==item.group),simple:true};
  const path='issue/'+item.id;
  const [detail,steps,comments]=await Promise.all([jira(path+'?fields=summary,description,status,assignee,updated'),
    jira(path+'/transitions').catch(()=>null),jira(path+'/comment?orderBy=-created&maxResults=30').catch(()=>null)]);
  return {...issue(detail),steps:steps?.transitions,comments:comments?.comments.map(c=>({author:c.author.displayName,time:c.created,text:plain(c.body)}))};
}
async function changeTask(item,action,value){
  if (demo) {
    let t=fixture.tasks.find(x=>x.id===item?.id);
    if (!t) {
      t={id:'VOL-'+(1+Math.max(14,...fixture.tasks.map(x=>Number(x.id.split('-')[1])))),kind:'task',status:statusNames[0],group:0,comments:[],mine:false,assignee:'Не назначена'};
      fixture.tasks.unshift(t);
    }
    if (action==='transition') Object.assign(t,{group:Number(value),status:statusNames[value]});
    else if (action==='comment') t.comments.unshift({author:'Вы',time:stamp(),text:value});
    else Object.assign(t,value);
    t.author='Вы'; t.time=stamp(); await save('demo',fixture); return t.id;
  }
  const path=item?'issue/'+item.id:'issue';
  if (action==='transition') return jira(path+'/transitions',{transition:{id:String(value)}});
  if (action==='comment') return jira(path+'/comment',{body:adf(value)});
  const fields={summary:value.title};
  if (!item || item.simple && item.text!==value.text) fields.description=value.text?adf(value.text):null;
  if (!item) {
    fields.project={key:profile.project}; fields.issuetype={id:value.type};
    return (await jira(path,{fields})).key;
  }
  if (value.title===item.title) delete fields.summary;
  if (Object.keys(fields).length) await jira(path,{fields},'PUT');
  return item.id;
}
// Construct fresh, inert HTML. Remote scripts, URLs, CSS and event attributes are discarded.
function readable(html){
  const source=new DOMParser().parseFromString(html,'text/html');
  const copy=node=>{
    if (node.nodeType===3) return esc(node.textContent);
    if (node.nodeType!==1) return '';
    const name=node.localName;
    if (['script','style','iframe','object','svg','form','template'].includes(name)) return '';
    if (name==='br') return '<br>';
    if (name==='img') return esc(node.getAttribute('alt')||'[Изображение]');
    const inner=Array.from(node.childNodes,copy).join('');
    if (/^(p|blockquote|h[1-6]|pre|code|ol|ul|li|strong|b|em|i|table|tr|th|td|div|del)$/.test(name))
      return '<'+name+'>'+inner+'</'+name+'>';
    if (name==='a'){
      const id=node.getAttribute('data-linked-resource-id');
      if (/^\d+$/.test(id||'')&&node.getAttribute('data-linked-resource-type')==='page')
        return `<button class="link" data-page="${id}">${inner}</button>`;
    }
    return inner;
  };
  return copy(source.body);
}
async function pageData(p){
  if (demo) p=fixture.pages.find(row=>row.id===p.id)||p;
  if (demo) return {...p,html:p.doc?Markdown.render(p.doc):'<div class="pre">'+esc(p.text)+'</div>'};
  const data=await api('/wiki/api/v2/pages/'+p.id+'?body-format=view');
  return {...p,title:data.title,html:readable(data.body?.view?.value||'')};
}
