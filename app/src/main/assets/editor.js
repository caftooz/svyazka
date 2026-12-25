'use strict';
let prefs={auto:true,interval:60},syncTimer,lastSync=0,syncBusy=false,editDrafts={};
let checkBusy=false,updateVersion='',checkProblem='',installed='1.2',lastChecked=0,download=-1,downloadVersion='',lastRequest=0;
function resetSync(){
  clearInterval(syncTimer);
  prefs={interval:60,auto:prefs.auto}; editDrafts={}; lastSync=0;
}
async function startSync(){
  resetSync();
  const saved=JSON.parse(await read('preferences')||'{}');
  prefs.interval=saved.interval??60;
  editDrafts=JSON.parse(await read('pageDraft')||'{}');
  syncTimer=setInterval(()=>resumeSync(false),10000);
  lastSync=Date.now();
  updateBanner();
}
function resumeSync(resumed=true){
  if(document.hidden)return;
  if(resumed||Date.now()-lastRequest>=900000)checkUpdate(false);
  if(!profile||demo||locked||!$('#panel').hidden)return;
  if(!prefs.interval||syncBusy||Date.now()-lastSync<(resumed?12000:prefs.interval*1000))return;
  if($('main').scrollTop>60||query||rows.length>(tab===1?50:tab===3?60:40))return;
  lastSync=Date.now();syncBusy=true;
  load(false,true).finally(()=>syncBusy=false);
}
function releaseProgress(version,percent){
  downloadVersion=version;download=percent;
  if(percent<0)updateVersion=version;
  updateBanner();
}
function updateBanner(){
  const downloading=download>=0;
  const message=downloading?(download===100?'Проверяем подпись APK…':'Загружаем версию '+downloadVersion+' · '+download+'%'):'Версия '+updateVersion+' загружена';
  const visible=downloading||!!updateVersion;
  const b=$('#upgrade');
  b.hidden=!visible;
  b.innerHTML=visible?`<span class="row">${icon(downloading?'refresh':'spark')}${esc(message)}</span>${downloading?'':`<span>Установить ${icon('arrow')}</span>`}`:'';
  b.onclick=()=>syncSettings(closePanel);
  const w=$('#welcomeCheck');
  if(w)w.textContent=visible?message:'Проверить обновления';
  const block=$('#available');
  if(!block)return;
  let ui='';
  if(downloading)ui=`<div class="download">${esc(message)}<progress max="100" value="${download}"></progress></div>`;
  else if(updateVersion)ui=`<div class="download">${icon('spark')} Обновление загружено и проверено</div>
      <button class="primary full" id="install">Установить версию ${esc(updateVersion)}</button>`;
  if(checkProblem)ui+=`<p class="sub red">${esc(checkProblem)}</p>`;
  block.innerHTML=ui;
  bind('install',()=>call('install'));
  $('#lastCheck').textContent=lastChecked?'Проверено '+new Date(lastChecked).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'Проверок пока не было';
  const btn=$('#checkNow');
  btn.disabled=checkBusy||downloading;
  btn.innerHTML=icon('refresh')+(checkBusy?'Проверяем…':'Проверить обновления');
}
async function checkUpdate(manual){
  if(checkBusy||download>=0)return;
  lastRequest=Date.now();checkBusy=true;
  if(manual)checkProblem='';
  updateBanner();
  try{
    const r=await call('check',{manual});
    if(!r)return;
    updateVersion=r.version||'';
    if(r.installed)installed=r.installed;
    if(r.checked)lastChecked=r.checked;
    if(!r.skipped)checkProblem='';
    if(manual&&!updateVersion)notify('Установлена последняя версия');
  }catch(e){checkProblem=e.message}
  finally{checkBusy=false;download=-1;updateBanner()}
}
function syncSettings(returnTo=settings){
  show('Обновления',`<div class="releaseBox"><div class="row">${logo}<div class="grow"><h2>Связка ${esc(installed)}</h2><small>GitHub Releases · caftooz/svyazka</small></div></div>
    <div id="available"></div><button class="soft full" id="checkNow"></button>
    <small id="lastCheck"></small></div>
    <label class="row autoRow"><input type="checkbox" id="auto" ${prefs.auto?'checked':''}>Загружать обновления автоматически</label>
    <p class="sub">Раз в день приложение проверяет стабильные релизы на GitHub. Оно скачает новую версию в фоне и проверит подпись. Установку нужно подтвердить в Android.</p>
    ${profile?`<h3>Данные проекта</h3>
    <label for="interval">Обновлять списки в приложении</label>
    <select id="interval">${[[0,'Только вручную'],[30,'Каждые 30 секунд'],[60,'Раз в минуту'],[300,'Раз в 5 минут']].map(([n,t])=>`<option value="${n}" ${prefs.interval===n?'selected':''}>${t}</option>`).join('')}</select>`:''}
    <button id="apply" class="primary">Сохранить настройки</button>`,returnTo);
  updateBanner();
  click('checkNow',()=>checkUpdate(true));
  bind('apply',async()=>{
    const updated={interval:$('#interval')?Number(val('interval')):prefs.interval,auto:$('#auto').checked};
    await call('automatic',{enabled:updated.auto});
    await save('preferences',updated);prefs=updated;
    returnTo();notify('Настройки сохранены');
    if(prefs.auto)checkUpdate(false);
  });
}

const docKey=id=>[demo?'demo':profile.host,profile.me,id].join('/');
const clone=v=>JSON.parse(JSON.stringify(v));
const versionConflict='Есть более новая версия. Ваш черновик сохранён. Откройте страницу заново и перенесите изменения вручную.';
async function pageModel(p){
  if(demo){
    const row=fixture.pages.find(x=>x.id===p.id);
    return {title:row.title,version:row.version||1,doc:clone(row.doc||adf(row.text))};
  }
  const r=await api('/wiki/api/v2/pages/'+p.id+'?body-format=atlas_doc_format');
  const raw=r.body?.atlas_doc_format?.value;
  if(!raw||r.status!=='current'||!r.version?.number)throw Error('Страница не поддерживает редактирование через API');
  const doc=typeof raw==='string'?JSON.parse(raw):raw;
  if(doc.type!=='doc'||!Array.isArray(doc.content))throw Error('Неизвестный формат страницы');
  return {title:r.title,version:r.version.number,doc};
}
async function commitPage(p,s){
  if(demo){
    const row=fixture.pages.find(x=>x.id===p.id);
    if((row.version||1)!==s.version)throw Error(versionConflict);
    Object.assign(row,{title:s.title,text:plain(s.doc).replace(/\n$/,''),doc:clone(s.doc),version:s.version+1,time:stamp(),author:'Вы'});
    await save('demo',fixture);return;
  }
  const path='/wiki/api/v2/pages/'+p.id;
  const latest=await api(path);
  if(latest.version?.number!==s.version)throw Error(versionConflict);
  await api(path,{id:String(p.id),status:'current',title:s.title,
    body:{representation:'atlas_doc_format',value:JSON.stringify(s.doc)},
    version:{number:s.version+1,message:'Изменено в приложении «Связка»'}},'PUT');
}
function docFields(doc){
  const fields=[];
  // Visit only known text containers. Extension nodes and unsupported elements stay intact.
  const allowed=['doc','paragraph','heading','blockquote','codeBlock','table','tableRow','tableCell','tableHeader','bulletList','orderedList','listItem','taskList','taskItem','panel','layoutSection','layoutColumn','expand','nestedExpand','decisionList','decisionItem'];
  function visit(n,ctx){
    if(!allowed.includes(n.type))return;
    const label=({heading:'Заголовок',codeBlock:'Код',tableCell:'Ячейка',tableHeader:'Шапка таблицы',listItem:'Пункт списка',taskItem:'Задача',blockquote:'Цитата'})[n.type]||ctx;
    if(['paragraph','heading','codeBlock'].includes(n.type)&&!n.content?.length)
      fields.push({label,value:'',put:v=>{if(v)n.content=[{type:'text',text:v}]}});
    for(const child of n.content||[]){
      if(child.type==='text'){
        const marks=(child.marks||[]).map(m=>({strong:'жирный',em:'курсив',link:'ссылка',code:'код'})[m.type]).filter(Boolean);
        fields.push({label:[label,...marks].join(' · '),value:child.text,put:v=>{
          if(v)child.text=v;
          else n.content=n.content.filter(x=>x!==child);
        }});
      }else visit(child,label);
    }
  }
  visit(doc,'Абзац');
  return fields;
}
function confirmLeave(resume,discard,text='Несохранённые изменения пропадут.'){
  show('Закрыть редактор?',`<h2>Выйти без сохранения?</h2><p class="sub">${esc(text)}</p>
    <button class="primary" id="continueEditing">Продолжить редактирование</button><button class="danger" id="dropChanges">Выйти без сохранения</button>`,resume);
  click('continueEditing',resume);click('dropChanges',discard);
}
async function editPage(p,revisit){
  const n=show('Редактор',loading(),revisit);
  const key=docKey(p.id);
  try{
    const original=await pageModel(p);
    if(modal!==n)return;
    const previous=editDrafts[key];
    if(previous&&previous.version!==original.version){
      show('Конфликт версий',`<h2>Страница уже изменилась</h2>
       <p class="sub">Скопируйте нужные фрагменты черновика перед переходом к актуальной версии.</p>
       <div class="surface pre">${esc(previous.title+'\n\n'+plain(previous.doc))}</div>
       <button class="danger" id="latest">Удалить черновик и открыть свежую версию</button>`,revisit);
      bind('latest',async()=>{delete editDrafts[key];await save('pageDraft',editDrafts);editPage(p,revisit)});
      return;
    }
    const model=previous||original;
    const easy=simple(model.doc)&&model.doc.content.every(x=>!Object.keys(x.attrs||{}).length);
    const fields=easy?[]:docFields(model.doc);
    const heading=previous?'Локальный черновик':'Версия '+model.version;
    show('Редактор страницы',`<form id="pageForm"><div class="spread"><small id="state">${heading}</small><button class="primary" id="submit" type="submit">Сохранить</button></div>
      ${field('pageTitle','Название','Название страницы',model.title,'maxlength="255" required')}
      ${easy?`<label for="bodyText">Текст</label><textarea class="large" id="bodyText">${esc(plain(model.doc).replace(/\n$/,''))}</textarea>`:
        `<p class="sub">Текст разбит по форматированию. Ссылки, таблицы и макросы остаются на своих местах.</p>
        ${fields.map((f,i)=>`<label for="part${i}">${esc(f.label)} · ${i+1}</label><textarea id="part${i}" class="part">${esc(f.value)}</textarea>`).join('')}
        <label for="extra">Добавить в конец</label><textarea id="extra" placeholder="Новые абзацы"></textarea>`}
      </form><p class="sub">Изменения будут видны в Confluence после сохранения.</p>
      <button id="discardPage" class="white full">Удалить черновик</button>`,
      ()=>{persist();revisit()});
    let dirty=!!previous, timer;
    function build(){
      const doc=easy?{...model.doc,content:adf($('#bodyText').value).content}:clone(model.doc);
      if(!easy){
        docFields(doc).forEach((f,i)=>{const v=$('#part'+i).value;if(v!==f.value)f.put(v)});
        if(val('extra'))doc.content.push(...adf($('#extra').value).content);
      }
      return {title:val('pageTitle'),doc,version:model.version};
    }
    function persist(){
      clearTimeout(timer);
      if(!dirty||!$('#pageForm'))return;
      editDrafts[key]=build();
      save('pageDraft',editDrafts).then(()=>{if($('#state')&&$('#pageForm'))$('#state').textContent='Черновик на телефоне'}).catch(()=>{});
    }
    $('#pageForm').oninput=()=>{dirty=true;$('#state').textContent='Есть правки';clearTimeout(timer);timer=setTimeout(persist,350)};
    click('discardPage',()=>{
      persist();
      confirmLeave(()=>editPage(p,revisit),async()=>{delete editDrafts[key];await save('pageDraft',editDrafts);revisit()});
    });
    submit(async()=>{
      if(!val('pageTitle'))throw Error('Введите название');
      if(!dirty){revisit();return}
      clearTimeout(timer);
      const next=build();editDrafts[key]=next;
      const fields=[...$('#pageForm').elements];fields.forEach(el=>el.disabled=true);
      try{
        await save('pageDraft',editDrafts);await commitPage(p,next);
        delete editDrafts[key];await save('pageDraft',editDrafts);
        load();revisit();notify(demo?'Демо обновлено':'Страница сохранена');
      }finally{fields.forEach(el=>el.disabled=false)}
    });
  }catch(e){if(n===modal)show('Редактор',empty(e.message),revisit)}
}
function listDemoFiles(p){
  if(!fixture.files)fixture.files={};
  if(!fixture.files[p.id])fixture.files[p.id]=[{id:'demo1',title:'Заметки.md',text:'# План турнира\n\nОткрыть регистрацию команд.',version:{number:1}},
    {id:'demo2',title:'Команды.xlsx',entries:[{label:'Лист 1 · A1',value:'Команда'},{label:'Лист 1 · B1',value:'Очки'},{label:'Лист 1 · A2',value:'Север'},{label:'Лист 1 · B2',value:'15',numeric:true}],version:{number:1}}];
  return fixture.files[p.id];
}
async function attachments(p,revisit,cursor=''){
  const dest=$('#attachments');if(!dest)return;
  try{
    const r=demo?{results:listDemoFiles(p)}:await api('/wiki/api/v2/pages/'+p.id+'/attachments?limit=50'+(cursor?'&cursor='+enc(cursor):''));
    if(!dest.isConnected)return;
    if(!r.results?.length){dest.innerHTML='<p class="sub">Вложений нет</p>';return}
    const next=r._links?.next?new URL(r._links.next,'https://local.invalid').searchParams.get('cursor'):null;
    dest.innerHTML=r.results.map((a,i)=>`<button class="card attachment" data-i="${i}">${tile('doc',1)}<span class="info"><strong>${esc(a.title)}</strong><small>Версия ${esc(a.version?.number||1)}</small></span>${icon('edit','arrow')}</button>`).join('')+(next?'<button id="moreFiles" class="soft full">Следующие вложения</button>':'');
    dest.querySelectorAll('.attachment').forEach(b=>b.onclick=()=>openFile(r.results[Number(b.dataset.i)],revisit));
    click('moreFiles',()=>attachments(p,revisit,next));
  }catch(e){if(dest.isConnected)dest.innerHTML=`<p class="sub">${esc(e.message)}. Для вложений нужен доступ read:attachment:confluence.</p>`}
}
async function openFile(a,revisit){
  const n=show('Вложение',loading(),revisit);
  try{
    const data=demo?{...clone(a),name:a.title,version:a.version.number}:await call('fileRead',{id:String(a.id)});
    if(modal!==n)return;
    const edited={};
    function render(){
      const items=data.entries;
      show('Редактор файла',`<form id="fileForm">
        <div class="spread"><small>Версия ${esc(data.version)}</small><button class="primary" id="submit">Сохранить</button></div>
        <h2>${esc(data.name)}</h2>
        ${items?`<p class="sub">Можно править текстовые фрагменты и значения. Формулы не редактируются.</p><input type="search" id="findField" placeholder="Найти фрагмент или ячейку">
          ${items.map((e,i)=>`<div class="office"><label for="f${i}">${esc(e.label)}</label><textarea class="part" id="f${i}" data-idx="${i}">${esc(edited[i]??e.value)}</textarea></div>`).join('')}`:
          `<label for="fileText">Содержимое</label><textarea class="large mono" id="fileText" spellcheck="false">${esc(edited.text??data.text)}</textarea>`}
        <p class="sub">Сохранение создаст новую версию вложения. При выходе без сохранения правки файла пропадут.</p>
      </form>`,()=>Object.keys(edited).length?confirmLeave(render,revisit):revisit());
      if(items)$('#findField').oninput=()=>{
        const q=val('findField').toLowerCase();
        document.querySelectorAll('.office').forEach(el=>el.hidden=!(el.textContent+' '+el.querySelector('textarea').value).toLowerCase().includes(q));
      };
      $('#fileForm').oninput=e=>{
        const el=e.target;if($('#notice'))$('#notice').textContent='';
        if(el.tagName!=='TEXTAREA')return;
        const key=el.dataset.idx??'text';
        if(el.value===(items?items[key].value:data.text))delete edited[key];else edited[key]=el.value;
      };
      submit(async()=>{
        if(!Object.keys(edited).length){revisit();return}
        if(items)for(const k of Object.keys(edited)){
          if(items[k].numeric&&!/^-?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[Ee][+-]?\d+)?$/.test(edited[k]))throw Error('Введите число в '+items[k].label);
        }
        const controls=[...$('#fileForm').elements];controls.forEach(e=>e.disabled=true);
        try{
          if(demo){
            if(items)Object.keys(edited).forEach(k=>a.entries[k].value=edited[k]);else a.text=edited.text;
            a.version.number++;await save('demo',fixture);
          }else await call('fileSave',{ticket:data.ticket,...(items?{changes:edited}:{text:edited.text})});
          revisit();notify('Новая версия файла сохранена');
        }finally{controls.forEach(e=>e.disabled=false)}
      });
    }
    render();
  }catch(e){if(n===modal)show('Вложение',empty(e.message),revisit)}
}
