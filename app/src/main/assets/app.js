'use strict';
const $=s=>document.querySelector(s);
const glyphs={
 eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 done:'M4 12l5 5L20 6',
 folder:'M3 5h7l2 3h9v12H3z',
 inbox:'M3 13l4-9h10l4 9v7H3zM3 13h5l2 3h4l2-3h5',
 trash:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7',
 idea:'M9 18h6m-5 3h4M8 15c0-2-3-3-3-7a7 7 0 0 1 14 0c0 4-3 5-3 7Z',
 task:'M14 4h6v16H4V4h5m0-2h6v4H9zM8 13l3 3 5-6',
 doc:'M5 2h9l5 5v15H5z M14 2v6h5M9 12h6m-6 4h4',
 feed:'M2 12h5l3-9 4 18 3-9h5',plus:'M5 12h14M12 5v14',close:'M6 6l12 12M6 18 18 6',
 search:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l6 6',
 arrow:'M9 6l6 6-6 6',back:'M19 12H5M11 5l-7 7 7 7',
 refresh:'M20 5v6h-6M4 19v-6h6M4 9a8 8 0 0 1 15-1l1 3M4 13l1 3a8 8 0 0 0 15-1',
 settings:'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
 send:'M3 10 21 3l-7 18-3-8-8-3Zm8 3L21 3',edit:'M15 5l4 4M4 20l5-1L21 7l-4-4L5 15z',
 external:'M14 3h7v7m0-7L10 14m-1-9H4v15h15v-5',
 spark:'M11 3c1 6 3 8 9 9-6 1-8 3-9 9-1-6-3-8-9-9 6-1 8-3 9-9ZM19 2v5m-2.5-2.5h5',
 people:'M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 20a7 7 0 0 1 14 0m0-16c4 0 5 6 1 8m1 2c3 1 4 3 4 6',
 rank:'M4 19v-5m6 5V9m6 10V4m5 15H2',
 flag:'M5 22V3c6-4 9 4 15 0v11c-6 4-9-4-15 0'
};
const icon=(name,cls='')=>`<svg aria-hidden="true" class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${glyphs[name]}"/></svg>`;
const logo=`<svg class="logo" viewBox="0 0 64 64"><rect width="64" height="64" rx="17" fill="#394eea"/><path fill="white" d="M12 31 26 14H39L25 31 39 48H26Z"/><path fill="#baf4d2" d="M33 31 43 19H55L45 31 55 43H43Z"/></svg>`;
const orbit=`<svg class="orbit" viewBox="0 0 160 160" fill="none"><g stroke="#c6ddff" stroke-width="1" opacity=".55" transform="rotate(-36 80 80)"><ellipse cx="80" cy="80" rx="76" ry="32"/><ellipse cx="80" cy="80" rx="94" ry="49"/><circle cx="80" cy="80" r="63"/></g><circle cx="35" cy="75" r="3" fill="#d2ffe3"/><circle cx="113" cy="28" r="4" fill="white"/></svg>`;
const sections=['Идеи','Задачи','Документы','Активность'];
const icons=['idea','task','doc','feed'];
let serverQuery='';
let tab=0, filter=0, rows=[], next, request=0, modal=0, back, locked=false, pendingShare=null, messageTimer, query='', searchOpen=false, warning='';
function notify(text){
  clearTimeout(messageTimer);
  $('#toast').textContent=text; $('#toast').hidden=false;
  messageTimer=setTimeout(()=>$('#toast').hidden=true,3600);
}
function click(id,fn){const el=$('#'+id);if(el) el.onclick=()=>fn()}
function show(title,body,returnTo=closePanel,writer=false){
  back=returnTo; modal++; $('#toast').hidden=true;
  $('#panel').hidden=false; $('#shell').hidden=true;
  const header=writer?'':`<header><span>${esc(title)}</span>${back?`<button aria-label="Закрыть" id="dismiss" class="icon">${icon('close')}</button>`:''}</header>`;
  $('#panel').innerHTML=`${header}<div class="content${writer?' writing':''}">${body}<div class="red" id="notice" role="alert"></div></div>`;
  click('dismiss',goBack);
  return modal;
}
function goBack(){
  if(locked) return true;
  if(!$('#panel').hidden){if(!back)return false;back();return true}
  if(serverQuery){switchTab(tab);return true}
  if((searchOpen&&tab!==2)||filter||query){searchOpen=tab===2;filter=0;query='';drawTop();draw();return true}
  if(tab!==0){switchTab(0);return true}
  return false;
}
function closePanel(){
  modal++; $('#panel').hidden=true; $('#panel').innerHTML=''; $('#shell').hidden=false;
  if(pendingShare!==null&&profile){const t=pendingShare;pendingShare=null;capture(t)}
}
async function run(button,fn){
  if(locked)return;
  locked=true; const original=button.innerHTML;button.disabled=true;button.textContent=button.closest('.writer')?'…':'Подождите…';
  const notice=$('#notice');if(notice)notice.textContent='';
  try{await fn()}catch(e){
    if(notice?.isConnected){notice.textContent=e.message;notice.scrollIntoView({block:'nearest'})}
    else notify(e.message)
  }finally{locked=false;button.disabled=false;button.innerHTML=original}
}
const bind=(id,fn)=>click(id,()=>run($('#'+id),fn));
const submit=fn=>{$('form').onsubmit=e=>{e.preventDefault();run($('#submit'),fn)}};
const tile=(name,t=0)=>`<span class="tile t${t}">${icon(name)}</span>`;
const field=(id,title,placeholder='',value='',attrs='')=>`<label for="${id}">${title}</label><input id="${id}" placeholder="${esc(placeholder)}" value="${esc(value)}" ${attrs}>`;
const area=(title,value='',placeholder='')=>`<label for="text">${title}</label><textarea id="text" maxlength="30000" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`;
const val=id=>$('#'+id).value.trim();
const primary=(text,g='')=>`<button class="primary" id="submit" type="submit">${g?icon(g):''}${text}</button>`;
const empty=(text,action='',g='spark')=>`<div class="empty">${icon(g)}<p>${esc(text)}</p>${action}</div>`;
const loading=()=>empty('Загрузка…','','refresh');
function welcome(){
  show('Связка',`<div class="welcome"><div class="visual">${orbit}
    <div class="card">${tile('idea',3)}<strong>Идея для турнира</strong></div>
    <div class="card">${tile('task',1)}<strong>Открыть регистрацию</strong></div></div>
    <h1>Связка</h1><p>Идеи и документы из Confluence, задачи из Jira и обновления команды в одном месте.</p></div>
    <button id="connect" class="primary">Подключить Atlassian Cloud ${icon('arrow')}</button>
    <button id="demo" class="soft">Попробовать демо</button>
    <p class="sub">Демо работает без аккаунта. Все изменения остаются на телефоне.</p><button id="welcomeCheck" class="link full">Проверить обновления</button>`,null);
  updateBanner();click('welcomeCheck',()=>syncSettings(welcome));
  click('connect',()=>setup(welcome));bind('demo',async()=>{await save('mode','demo');await begin(true)});
}
function setup(returnTo,renew=false){
  show('Подключение',`<h2>Atlassian Cloud</h2><p class="sub">Нужны Jira и Confluence на одном сайте. Данные отправляются напрямую в Atlassian.</p>
    <form autocomplete="off">
    ${field('host','Адрес сайта','team.atlassian.net','','required autocapitalize="off"')}
    ${field('email','Почта аккаунта','name@example.com','','type="email" required')}
    <label class="row"><input type="checkbox" id="scoped" checked>Два токена с ограниченными правами</label>
    <div id="permissions" class="sub"><details><summary>Какие разрешения выбрать?</summary>
       <p>Jira</p><code>read:jira-user<br>read:jira-work<br>write:jira-work</code>
       <p>Confluence</p><code>read:space:confluence<br>read:page:confluence<br>write:page:confluence<br>search:confluence<br>write:confluence-content<br>read:attachment:confluence<br>write:attachment:confluence<br>read:content-details:confluence<br>read:folder:confluence<br>delete:page:confluence</code></details></div>
    <button type="button" class="link" id="tokens">Создать токен в Atlassian ${icon('external')}</button>
    ${field('jiraToken','Токен Jira','','','type="password" required autocomplete="new-password"')}
    <div id="wikiField">${field('wikiToken','Токен Confluence','','','type="password" autocomplete="new-password"')}</div>
    ${field('project','Ключ проекта Jira','VOL','','required')}
    ${field('space','Ключ пространства Confluence','TEAM','','required')}
    ${field('parent','Ссылка или ID страницы «Банк идей»','Необязательно')}
    <p class="sub">Без ID идеи появятся под главной страницей пространства. В обоих случаях добавляется метка idea.</p>
    ${primary('Проверить и подключить')}</form>`,returnTo);
  if(renew){
    for(const k of ['host','project','space','parent']){$('#'+k).value=profile[k];$('#'+k).readOnly=k!=='parent'}
    $('#email').value=profile.email;$('#email').readOnly=true;
  }
  click('tokens',()=>Device.open('tokens'));
  $('#scoped').onchange=()=>{
    const flag=$('#scoped').checked;
    $('#wikiField').hidden=!flag;
    $('label[for=jiraToken]').textContent=flag?'Токен Jira':'Общий токен без областей доступа';
    $('#permissions').hidden=!flag;
  };
  submit(async()=>{
    const info=await call('connect',{...Object.fromEntries(['host','email','jiraToken','wikiToken','project','space','parent'].map(k=>[k,val(k)])),scoped:$('#scoped').checked});
    await save('mode','cloud'); await begin(false,info);
  });
}
function settings(){
  show('Настройки',`<div class="row">${logo}<h2>Связка</h2><small>${esc(installed)}</small></div>
    <div class="surface"><h3>${esc(profile.name)}</h3><div class="sub">${demo?'Деморежим':esc(profile.host)}</div>
    Jira · ${esc(profile.projectName)} (${esc(profile.project)})<br>Confluence · ${esc(profile.spaceName)}<br>Идеи · ${esc(profile.bank||'Под главной страницей')}</div>
    <p class="sub">Для быстрой записи добавьте виджет «Записать идею» на главный экран Android. Из других приложений можно отправлять текст через «Поделиться».</p>
    ${demo?'<button class="primary" id="connect">Подключить Atlassian Cloud</button>':'<button class="soft" id="renew">Обновить токены или банк идей</button>'}
    <button class="soft" id="syncSettings">${icon("refresh")}Обновления</button>
    <button class="danger" id="clear">${demo?'Сбросить демо и выйти':'Отключить аккаунт'}</button>
    <p class="sub">При выходе удаляются все локальные данные, включая черновики. Данные на сайте сохраняются.</p>`);
  click('connect',()=>setup(settings));
  click('renew',()=>setup(settings,true));
  click('syncSettings',()=>syncSettings());
  click('clear',()=>{
    show('Выход',`<h2>Удалить локальные данные?</h2><p class="sub">Черновиков на устройстве — ${drafts.length+Object.keys(editDrafts).length}. Восстановить их после выхода не получится.</p><button class="danger" id="confirm">Удалить и выйти</button><button class="white" id="cancel">Отмена</button>`,settings);
    click('cancel',settings);
    bind('confirm',async()=>{await writeChain;await call('clear');resetSync();resetPageIcons();request++;drafts=[];rows=[];profile=null;fixture=null;$('#list').innerHTML='';welcome()});
  });
}
async function begin(isDemo,cfg){
  openBranches.clear();resetPageIcons();demo=isDemo; profile=demo?demoProfile:cfg;
  if(demo){
    fixture=JSON.parse(await read('demo')||'null')||samples();
    // Upgrade the original demo once. Avoid resurrecting items the user deleted.
    if(!fixture.hasTree){
      const defaults=samples();
      fixture.pages.push(...defaults.pages.filter(p=>['106','107'].includes(p.id)&&!fixture.pages.some(x=>x.id===p.id)));
      for(const p of fixture.pages)if(p.labels.includes('idea')&&!p.parentId)p.parentId=demoProfile.parent;
      fixture.hasTree=true;
      await save('demo',fixture);
    }
  }
  drafts=JSON.parse(await read('drafts')||'[]');
  $('#account').innerHTML=logo+`<span>${esc(profile.projectName)}</span>${demo?'<small>Демо</small>':''}`;
  await startSync();switchTab(0);closePanel();
}
function relative(time){
  if(!time)return '';
  let d=new Date(time),mins=Math.floor((Date.now()-d)/60000);
  if(!Number.isFinite(mins))return '';
  return mins<1?'только что':mins<60?mins+' мин назад':mins<1440?Math.floor(mins/60)+' ч назад':d.toLocaleDateString('ru',{day:'numeric',month:'short'});
}
function switchTab(index){
  if(index!==tab)openBranches.clear();
  stopPageIcons();
  tab=index;serverQuery='';filter=0;query='';searchOpen=tab===2;
  $('main').scrollTop=0;
  $('nav').innerHTML=sections.map((s,i)=>`<button class="${tab===i?'active':''}"><span>${icon(icons[i])}</span>${s}</button>`).join('');
  [...$('nav').children].forEach((el,i)=>el.onclick=()=>switchTab(i));
  drawTop();load();
}
function drawTop(){
  const tabs=[[],['Все','Мои','В работе','Готово'],[],['Всё','Jira','Confluence','Коллеги']][tab];
  $('#top').innerHTML=`<div class="spread title"><h1>${sections[tab]}</h1>
   <div class="row">${tab!==2?`<button class="icon" aria-label="Поиск" id="find">${icon('search')}</button>`:''}
   ${tab===2?`<button id="newDocument" class="soft" aria-label="Создать заметку" disabled>${icon('plus')}Заметка</button>`:''}
   ${tab===1?`<button id="createTask" class="soft">${icon('plus')}Задача</button>`:''}</div></div>
   ${tab===0?`<button class="hero" id="newIdea">${orbit}<span><strong>Записать идею</strong><span class="small">${esc(profile.bank||profile.spaceName)} · idea</span></span><span class="plus">${icon('plus')}</span></button>`:''}
   ${tab===0?`<button id="inbox" class="card inboxLink">${tile('inbox',1)}<span class="info"><strong>Inbox</strong><small>Короткие мысли · по одной на строку</small></span>${icon('arrow','arrow')}</button>`:''}
   ${tab===3?'<p class="sub">Последние изменения задач и страниц</p>':''}
   ${searchOpen?`<div class="search">${icon('search')}<input id="query" type="search" placeholder="${tab===2?'Название или текст':'Поиск среди загруженных'}" value="${esc(query)}"></div>`:''}
   ${tab===2?'<button class="soft full" id="remote">Искать по всему пространству</button><div class="sub" id="scope"></div>':''}
   ${tabs.length?`<div class="tabs">${tabs.map((t,i)=>`<button class="${i===filter?'active':''}">${t}</button>`).join('')}</div>`:''}`;
  click('inbox',openInbox);click('newIdea',()=>capture(''));click('createTask',()=>editTask());
  click('find',()=>{searchOpen=!searchOpen;query='';drawTop();draw();$('#query')?.focus()});
  if($('#query'))$('#query').oninput=e=>{
    query=e.target.value;
    if(serverQuery&&serverQuery!==query.trim()){serverQuery='';$('#scope').textContent='';load()}
    else draw();
  };
  if(tab===2){
    click('newDocument',()=>createDocument());
    click('remote',()=>{
      if(!query.trim()){notify('Введите слова для поиска');return}
      serverQuery=query.trim();$('#scope').textContent='Результаты для «'+serverQuery+'»';
      $('#query').blur();load();
    });
    $('#query').onkeydown=e=>{if(e.key==='Enter')$('#remote').click()};
  }
  document.querySelectorAll('.tabs button').forEach((b,i)=>b.onclick=()=>{filter=i;drawTop();draw()});
}
async function load(more=false,silent=false){
  const n=++request;
  if(tab===2&&!silent){stopPageIcons();$('#newDocument').disabled=true}
  if(!more&&!silent){rows=[];next=null;$('#list').innerHTML=loading()}
  else if(more&&$('#more'))$('#more').disabled=true;
  warning='';
  try{
    let result;
    if(tab===2){
      result=await documentTree(serverQuery,()=>n!==request);
    }else if(tab===3){
      const combined=await Promise.allSettled([tasks(null,true),pages(false)]);
      result={rows:[]};
      for(const r of combined) if(r.status==='fulfilled')result.rows.push(...r.value.rows);
      if(n!==request)return;
      warning=combined.filter(r=>r.status==='rejected').map(r=>r.reason.message).join(' ');
    } else result=await (tab===1?tasks(next):pages(tab===0,next,serverQuery));
    if(n!==request)return;
    if(silent&&(!$('#panel').hidden||query||$('main').scrollTop>60))return;
    const all=more?[...rows,...result.rows]:result.rows;
    rows=Array.from(new Map(all.map(r=>[r.kind+r.id,r])).values()).sort((a,b)=>Date.parse(b.time)-Date.parse(a.time));
    next=result.next;
  }catch(e){if(n!==request)return;warning=e.message}
  draw();
}
function draw(){
  if(tab===2){drawTree();return}
  const visible=rows.filter(p=>{
    if(tab===1&&(filter===1&&!p.mine||filter===2&&p.group!==1||filter===3&&p.group!==2))return false;
    if(tab===3&&filter===3&&(!p.author||p.authorId===profile.me||p.author===profile.name))return false;
    if(tab===3&&(filter===1&&p.kind!=='task'||filter===2&&p.kind!=='page'))return false;
    if(serverQuery&&query.trim()===serverQuery)return true;
    return [p.title,p.id,p.author,p.assignee,...(p.labels||[])].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  });
  const mine=drafts.filter(d=>d.demo===demo&&d.kind!=='document');
  const local=tab===0&&mine.length?'<div class="kicker">На телефоне</div>'+mine.map((d,i)=>`<button class="card draft">${tile('edit',3)}<span class="info"><strong>${esc(d.title||d.text.slice(0,55)||'Без названия')}</strong><small>${d.published?'Страница создана · добавить метки':'Черновик · '+relative(d.time)}</small></span>${icon('arrow','arrow')}</button>`).join(''):'';
  $('#list').innerHTML=local+(tab===0?'<div class="kicker">Последние идеи</div>':'')+
    (warning?`<div class="surface">${esc(warning)}<br><button class="link" id="retry">Повторить</button></div>`:'')+
    visible.map((p,i)=>{
      const task=p.kind==='task',tag=p.labels?.find(l=>l!=='idea');
      const info=tab===3?[p.author,task?p.id:'Confluence',p.change,relative(p.time)]:
        task?[p.id,p.assignee]:[tab===0?tag:p.author,relative(p.time)];
      const sym=tab===0&&demo?['people','rank','flag','spark'][i%4]:task?'task':'doc';
      return `<button class="card entry">${tile(sym,tab===0?i%4:task?0:1)}<span class="info">
      <small>${esc(info.filter(Boolean).join(' · '))}</small><strong>${esc(p.title)}</strong>
      ${task?`<span><span class="badge g${p.group}">${esc(p.status)}</span></span>`:''}</span>${icon('arrow','arrow')}</button>`;
    }).join('')+
    (!visible.length&&!warning?empty(query||filter?'Ничего не найдено':['Здесь появятся страницы с меткой idea','Пока нет задач','В пространстве нет страниц','Пока нет изменений'][tab],'',icons[tab]):'')+
    (next?'<button class="soft full" id="more">Загрузить ещё</button>':'');
  document.querySelectorAll('.entry').forEach((b,i)=>b.onclick=()=>openItem(visible[i]));
  document.querySelectorAll('.draft').forEach((b,i)=>b.onclick=()=>compose(mine[i]));
  click('more',()=>load(true));click('retry',()=>load());
}
function capture(text){
  if(!profile||!$('#panel').hidden){pendingShare=text;if(profile)notify('Завершите текущее действие, чтобы открыть идею');return}
  if(tab!==0)switchTab(0);
  compose({demo,title:'',tags:'',text,time:stamp()});
}
function compose(d){
  const leave=async()=>{closePanel();draw();if(d.inbox&&$('#panel').hidden)await openInbox()};

  const keep=()=>{
    if(!d.published){
      d.title=$('#title').value;d.text=$('#text').value;d.tags=$('#tags').value;d.time=stamp();
    }
    if($('#removeSource'))d.removeSource=$('#removeSource').checked;
    const showDraft=d.published||d.title.trim()||d.tags.trim()||d.text.trim();
    drafts=drafts.filter(x=>x!==d);
    if(showDraft)drafts.unshift(d);
    return save('drafts',drafts);
  };
  const remove=async()=>{
    drafts=drafts.filter(x=>x!==d);await save('drafts',drafts);
    await leave();
  };
  const tags=field('tags','Метки через запятую','турниры, рейтинг',d.tags,'maxlength="300"');
  const source=d.inbox?.supported?`<label class="row autoRow"><input id="removeSource" type="checkbox" ${d.removeSource?'checked':''}>Убрать строку из Inbox после публикации</label>`:'';
  const location=`<p class="muted">${demo?'Демо':esc(profile.spaceName)} / ${esc(profile.bank||'Главная страница')}</p>`;
  const discard=`<button type="button" class="white full" id="discard">${d.published?'Убрать напоминание':'Удалить черновик'}</button>`;
  const exit=()=>{keep().catch(()=>{});leave()};
  if(d.published){
    show('Метки идеи',`${location}<form>${field('title','Заголовок','',d.title,'readonly')}
      ${area('Идея',d.text)}${source}${tags}
      <p class="surface">Страница уже создана. Осталось добавить метки.</p>
      ${primary('Повторить добавление меток','send')}</form>${discard}`,exit);
    $('#text').readOnly=true;
  }else{
    showWriter({
      id:'ideaForm',name:'Новая идея',titleId:'title',title:d.title,maxTitle:230,optional:true,
      textId:'text',text:d.text,placeholder:'Что пришло в голову?',
      action:demo?'Сохранить в демо':'Опубликовать в Confluence',
      details:`${location}${source}${tags}
        <p class="sub">Метка idea добавится автоматически. Пробелы в метках заменяются дефисом.</p>
        <p class="muted" id="saved">Черновик сохраняется на телефоне</p>${discard}`
    },exit);
    if(!d.text)$('#text').focus();
  }
  if(d.text&&!drafts.includes(d))keep().catch(()=>{});
  $('form').oninput=()=>{
    if(d.published)d.tags=val('tags');
    keep().then(()=>{if($('#saved'))$('#saved').textContent='Черновик сохранён на телефоне'}).catch(()=>{});
  };
  click('discard',()=>{
    if(locked)return;
    show('Подтверждение',`<h2>${d.published?'Убрать напоминание?':'Удалить черновик?'}</h2><p class="sub">Данные на сайте не изменятся.</p><button id="yes" class="danger">Удалить с телефона</button><button id="no" class="white">Отмена</button>`,()=>compose(d));
    bind('yes',remove);click('no',()=>compose(d));
  });
  submit(async()=>{
    const title=val('title')||plain(Markdown.parse(val('text'))).trim().split('\n')[0].slice(0,90).trim();
    if(!title)throw Error('Напишите идею или заголовок.');
    const labels=[...new Set(['idea',...val('tags').toLowerCase().split(/[,;]+/).map(x=>x.trim().replace(/\s+/g,'-')).filter(Boolean)])];
    if(labels.some(l=>!/^[\p{L}\p{N}_-]{1,80}$/u.test(l)))throw Error('В метках допустимы буквы, цифры, дефис и подчёркивание.');
    for(const f of $('form').elements)f.disabled=true;
    try{
      await keep();
      if(!d.published){
        const page=await publish({title,text:$('#text').value,labels});
        d.published=page.id;d.title=title;await keep();
      }
      await label({id:d.published,labels});
      let message=demo?'Идея сохранена':'Страница опубликована';
      if(d.inbox&&d.removeSource){
        try{await removeInboxSource(d.inbox);message='Заметка создана, строка убрана из Inbox'}
        catch(e){message='Заметка создана. Проверьте строку в Inbox — '+e.message}
      }
      await remove();load();notify(message);
    }catch(e){
      if(d.published){compose(d);$('#notice').textContent=e.message}
      else {for(const f of $('form').elements)f.disabled=false;throw e}
    }
  });
}
function external(p){
  if(!demo)click('external',()=>Device.open(p.kind==='task'?'/browse/'+p.id:'/wiki/pages/viewpage.action?pageId='+p.id));
}
const openButton=()=>demo?'':`<button class="white" id="external">Открыть в браузере ${icon('external')}</button>`;
async function openItem(p,returnTo=closePanel){
  const task=p.kind==='task', title=task?p.id:'Confluence';
  const n=show(title,loading(),returnTo);
  try{
    const full=await (task?taskData(p):pageData(p));
    if(n!==modal)return;
    if(task){taskView(full,returnTo);return}
    const revisit=()=>openItem(full,returnTo);
    show(title,`<div class="spread row"><h2 class="grow">${esc(full.title)}</h2><button class="soft revise" id="revise">${icon('edit')}Править</button></div><p class="sub">${esc([p.author,relative(p.time)].filter(Boolean).join(' · '))}</p>
      <div class="flex">${(p.labels||[]).map(t=>`<span class="tag">${esc(t)}</span>`).join('')}</div>
      <article>${full.html||'Нет текста для просмотра'}</article>
      <div class="kicker">Вложения</div><div id="attachments"><p class="sub">Загрузка…</p></div>${openButton()}`,returnTo);
    click('revise',()=>editPage(full,revisit));
    attachments(full,revisit);
    external(full);deleteControl(full,revisit,returnTo);
    document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>openItem({id:b.dataset.page,kind:'page'},()=>openItem(p,returnTo)));
  }catch(e){
    if(n===modal){show(title,empty(e.message,'<button class="soft" id="again">Обновить</button>')+openButton(),returnTo);click('again',()=>openItem(p,returnTo));external(p)}
  }
}
function taskView(p,returnTo){
  const revisit=()=>openItem(p,returnTo);
  show(p.id,`<span class="badge g${p.group}">${esc(p.status)}</span>
    <div class="spread"><h2>${esc(p.title)}</h2><button id="edit" aria-label="Изменить" class="icon">${icon('edit')}</button></div>
    <div class="sub">${esc(p.assignee)} · ${relative(p.time)}</div>
    ${p.text?`<div class="surface pre">${esc(p.text)}</div>`:''}
    ${p.steps?.length?`<label for="step">Сменить статус</label><div class="row"><select id="step" class="grow">${p.steps.map(s=>`<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select><button id="move" class="soft">Применить</button></div>`:'<p class="sub">Нет доступных переходов</p>'}
    ${openButton()}<div class="kicker">Комментарии</div>
    <form>${area('Новый комментарий','','Напишите сообщение…')}${primary('Отправить','send')}</form>
    ${p.comments?.map(c=>`<div class="surface"><div class="sub">${esc(c.author)} · ${relative(c.time)}</div><div class="pre">${esc(c.text)}</div></div>`).join('')??'<p class="sub">Комментарии недоступны</p>'}`,returnTo);
  external(p);deleteControl(p,revisit,returnTo);
  click('edit',()=>editTask(p,revisit));
  bind('move',async()=>{await changeTask(p,'transition',val('step'));load();revisit()});
  submit(async()=>{if(!val('text'))throw Error('Введите текст');await changeTask(p,'comment',val('text'));load();revisit()});
}
async function editTask(p=null,returnTo=closePanel){
  let options=[];
  if(!p){
    const n=show('Новая задача',loading(),returnTo);
    try{
      options=await types();
      if(!options.length)throw Error('Нет доступных типов задач. Проверьте права на создание.');
    }catch(e){if(n===modal)show('Новая задача',empty(e.message),returnTo);return}
    if(n!==modal)return;
  }
  show(p?'Изменить '+p.id:'Новая задача',`<form>
    ${p?'':`<label for="type">Тип задачи · ${esc(profile.project)}</label><select id="type">${options.map(t=>`<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select>`}
    ${field('title','Заголовок','Что нужно сделать?',p?.title||'','required maxlength="255"')}
    ${!p||p.simple?area('Описание',p?.text||'','Подробности и критерии готовности'):'<p class="sub">В описании есть форматирование. Чтобы его сохранить, изменяйте описание в Jira.</p>'}
    ${primary(p?'Сохранить':'Создать задачу')}</form>`,returnTo);
  submit(async()=>{
    if(!val('title'))throw Error('Введите заголовок');
    const id=await changeTask(p,'save',{title:val('title'),text:$('#text')?val('text'):p.text,type:p?null:val('type')});
    load();openItem({kind:'task',id});notify(p?'Изменения сохранены':'Создана задача '+id);
  });
}
async function start(){
  $('#refresh').innerHTML=icon('refresh');$('#settings').innerHTML=icon('settings');
  click('settings',settings);click('account',settings);click('refresh',()=>{if(tab===2)resetPageIcons();load()});
  try{
    const cfg=await call('init');
    prefs.auto=cfg.automatic??true;installed=cfg.installed||installed;lastChecked=cfg.checked||0;
    if(cfg.host)await begin(false,cfg);
    else if(await read('mode')==='"demo"')await begin(true);
    else welcome();
  }catch(e){
    show('Хранилище',empty(e.message,'<button class="soft" id="restart">Повторить</button>')+'<button id="reset" class="danger">Сбросить локальные данные</button>',null);
    click('restart',start);click('reset',()=>{show('Сброс','<p>Токены и черновики будут удалены с телефона.</p><button class="danger" id="wipe">Подтвердить удаление</button>',start);bind('wipe',async()=>{await call('clear');welcome()})});
  }
  Device.ready();checkUpdate(false);
}
start();

function deleteControl(p,revisit,returnTo){
  const task=p.kind==='task',label=task?'Удалить задачу':'Удалить заметку';
  $('#notice').insertAdjacentHTML('beforebegin',`<button id="deleteItem" class="danger">${icon('trash')}${label}</button>`);
  click('deleteItem',()=>{
    const draft=!task&&editDrafts[docKey(p.id)];
    const effect=demo?'Запись исчезнет из демо.':task?'Задача будет удалена из Jira. Отменить удаление в приложении нельзя. Задачи с подзадачами не удаляются.':'Страница переместится в корзину Confluence.';
    show('Подтверждение',`<h2>${label}?</h2><div class="surface">${task?esc(p.id)+' · ':''}${esc(p.title)}</div>
      <p class="sub">${effect}${draft?' Локальный черновик этой страницы тоже будет удалён.':''}</p>
      <button class="white" id="cancelDelete">Отмена</button>
      <button class="danger" id="confirmDelete">${icon('trash')}${label}</button>`,revisit);
    click('cancelDelete',revisit);
    bind('confirmDelete',async()=>{
      if(demo){
        const group=task?'tasks':'pages';
        const updated={...fixture,[group]:fixture[group].filter(x=>x.id!==p.id)};
        await save('demo',updated);fixture=updated;
      }else await api((task?'/rest/api/3/issue/':'/wiki/api/v2/pages/')+p.id,undefined,'DELETE');
      if(draft){delete editDrafts[docKey(p.id)];await save('pageDraft',editDrafts)}
      returnTo();load();notify(task?'Задача удалена':'Заметка удалена');
    });
  });
}
