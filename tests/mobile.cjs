const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:Number(process.env.WIDTH)||390,height:780},isMobile:true,hasTouch:true});
 page.setDefaultTimeout(4500);
 const errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.error(e)});
 page.on('console',m=>{if(m.type()==='error')console.error(m.text())});
 await page.addInitScript(()=>{
   window.apiCalls=[];window.rev=3;window.realDoc={type:'doc',version:1,content:[
     {type:'paragraph',content:[{type:'text',text:'Исходный',marks:[{type:'strong'}]}]},
     {type:'extension',attrs:{extensionKey:'macro',parameters:{id:99}}}]};window.shouldFail=true;
   window.Device={ready(){},open(){},send(id,raw){
     const x=JSON.parse(raw);
     let v=null,err='';
     if(x.op==='init')v={};
     if(x.op==='read')v=localStorage.getItem(x.key)||'';
     if(x.op==='write')localStorage.setItem(x.key,x.value);
     if(x.op==='clear')localStorage.clear();
     if(x.op==='connect')v={host:'test.atlassian.net',space:'DEMO',project:'VOL',spaceId:'222',parent:'123',bank:'Идеи',name:'test',projectName:'Тест',spaceName:'Тест'};
     if(x.op==='check'){
       if(x.manual){releaseProgress('1.5',42);window.banner=document.querySelector('#upgrade').textContent}
       v={installed:'1.4',version:x.manual?'1.5':'',checked:Date.now()};
     }
     if(x.op==='automatic')window.auto=x.enabled;
     if(x.op==='install')window.requestInstall=true;
     if(x.op==='api'){
       apiCalls.push(x);
       if(x.method==='DELETE')v={};
       else if(x.path.startsWith('/wiki/api/v2/spaces/222/pages'))v=x.path.includes('cursor=next')?
          {results:[{id:'333',title:'inbox',parentId:'123'},{id:'334',title:'Страница в папке',parentType:'folder',parentId:'456'}]}:
          {results:[{id:'123',title:'Пример'}],_links:{next:'/wiki/api/v2/spaces/222/pages?cursor=next'}};
       else if(x.path==='/wiki/api/v2/folders/456')v={title:'Архив',parentId:'123'};
       else if(x.path.startsWith('/wiki/rest/api/content/search'))v={results:[{id:'123',title:'Пример',version:{by:{displayName:'Лена'},when:new Date().toISOString()}}]};
       else if(x.path.endsWith('/properties?key=emoji-title-published'))v={results:[{key:'emoji-title-published',value:x.path.includes('/123/')?'1f4da':'custom-id'}]};
       else if(x.path==='/wiki/api/v2/pages?root-level=true')v={id:'999'};
       else if(x.path==='/wiki/api/v2/pages/999/properties')err='Иконка недоступна';
       else if(x.path.includes('/attachments?'))v={results:[]};
       else if(x.path.includes('body-format=atlas_doc_format'))v={title:'Пример',version:{number:window.rev},status:'current',body:{atlas_doc_format:{value:JSON.stringify(window.realDoc)}}};
       else if(x.path==='/wiki/api/v2/pages/123'&&x.method==='GET')v={version:{number:window.rev}};
       else if(x.path==='/wiki/api/v2/pages/123'&&x.method==='PUT'){v={};window.rev++}
       else if(x.path.includes('body-format'))v={title:'Пример',body:{view:{value:'<b>Документ</b><script>window.pwn=true</script><img src=x onerror="window.pwn=true">'}}};
       else if(x.path==='/wiki/api/v2/pages')v={id:'111'};
       else if(x.path.endsWith('/label')){if(shouldFail){err='Нет прав';window.shouldFail=false}else v={}}
       else if(x.path.includes('search/jql'))v={issues:[{key:'VOL-10',fields:{summary:'Проверить API',status:{name:'Done',statusCategory:{key:'done'}}}}]};
       else if(x.path.includes('createmeta'))v={issueTypes:[{id:'19',name:'Задача'}]};
       else if(x.path.endsWith('/issue'))v={key:'VOL-10'};
       else if(x.path.endsWith('/transitions'))v={transitions:[]};
       else if(x.path.includes('/comment'))v={comments:[]};
       else if(x.path.includes('VOL-10'))v={key:'VOL-10',fields:{summary:'Проверить API',description:{type:'doc',content:[{type:'table'}]}}};
       else err='Unknown '+x.path;
     }
     setTimeout(()=>answer(id,err,JSON.stringify(v)),5);
   }};
 });
 await page.route('https://local.svyazka.invalid/**',r=>r.fulfill({path:path.resolve(__dirname,'../app/src/main/assets',new URL(r.request().url()).pathname.slice(1))}));
 const click=sel=>page.locator(sel).first().click();
 const fill=(sel,t)=>page.locator(sel).fill(t);
 const wait=t=>page.getByText(t,{exact:false}).filter({visible:true}).first().waitFor();
 const shot=async n=>{
   assert.equal(await page.evaluate(()=>[...document.querySelectorAll('main,.content,header,nav')].every(e=>e.scrollWidth<=e.clientWidth+1)),true,'layout overflow '+n);
   if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+n+'.png'})};
 const viewport=page.viewportSize();
 const checkWriter=async(sel,name)=>{
   await page.locator(sel).focus();
   const metrics=()=>page.locator(sel).evaluate(el=>{
     const r=el.getBoundingClientRect(),bar=document.querySelector('.writerBar'),tools=document.querySelector('.mdTools');
     return {height:r.height,top:r.top,bottom:r.bottom,viewport:innerHeight,
       overflow:bar.scrollWidth>bar.clientWidth||document.querySelector('.writing').scrollHeight>innerHeight+1,
       tools:tools?.getBoundingClientRect().height||0};
   });
   const full=await metrics();
   assert.ok(full.height>=full.viewport-94 && full.top<=48 && !full.overflow,JSON.stringify(full));
   await page.setViewportSize({...viewport,height:380});
   const small=await metrics();
   assert.ok(small.height>=285&&small.top<=48&&!small.overflow&&small.bottom+small.tools===380,JSON.stringify(small));
   await shot(name+'-keyboard');
   if(small.tools){
     await page.locator('#formatToggle').tap();
     const expanded=await metrics();
     assert.ok(await page.locator(sel).evaluate(el=>document.activeElement===el),'format toggle keeps keyboard focus');
     assert.ok(expanded.height>=330&&expanded.tools===0&&!expanded.overflow,JSON.stringify(expanded));
     if(name==='edit')await shot('edit-focused');
     await page.locator('#formatToggle').tap();
   }
   await page.setViewportSize(viewport);
   console.log(name,full.height,small.height);
 };
 await page.goto('https://local.svyazka.invalid/index.html');
 await wait('Попробовать демо');await shot('start');
 await click('#welcomeCheck');await wait('Проверить обновления');await click('#dismiss');
 await click('#demo');await wait('Подбор команды');await shot('home');
 await page.evaluate(()=>openFile({title:'Файл.txt',text:'Пример',version:{number:1}},closePanel));
 await checkWriter('#fileText','plain');assert.equal(await page.locator('.mdTools').count(),0);
 assert.equal(await page.inputValue('#fileText'),'Пример');await click('#dismiss');
 await click('#inbox');await wait('Короткие мысли');
 await fill('#quickText','Новая строка');await click('#submit');await wait('Новая строка');await shot('inbox');
 await page.getByText('Новая строка',{exact:true}).click();
 await fill('#thoughtText','Своя мысль');await click('#submit');await wait('Своя мысль');
 await page.getByText('Своя мысль',{exact:true}).click();await click('#deleteThought');await click('#cancelThought');
 await click('#promote');await click('#writerOptions');await page.locator('#removeSource').check();await click('#resumeWriting');
 await fill('#text','Команда\n\nИгроки\nСудьи');
 const select=async(a,b)=>page.locator('#text').evaluate((el,[a,b])=>{el.focus();el.setSelectionRange(a,b)},[a,b]);
 const tool=key=>page.locator('[data-md="'+key+'"]').tap();
 await select(0,7);await tool('bold');assert.equal(await page.inputValue('#text'),'**Команда**\n\nИгроки\nСудьи');
 await tool('bold');await tool('headers');await tool('h2');await select(12,24);await tool('bullet');
 assert.equal(await page.inputValue('#text'),'## Команда\n\n- Игроки\n- Судьи');
 await click('.mdToggle');await page.locator('.mdPreview h2').waitFor();assert.equal(await page.locator('.mdPreview li').count(),2);
 await shot('preview');await click('.mdToggle');await click('#submit');await wait('Короткие мысли');
 assert.equal(await page.locator('.thought').filter({hasText:'Своя мысль'}).count(),0);
 await click('.thought');await click('#deleteThought');await click('#confirmThought');await wait('Идей · 2');
 await click('#dismiss');await wait('Своя мысль');await click('.entry');await wait('Игроки');
 await click('#deleteItem');await click('#cancelDelete');await wait('Игроки');await click('#deleteItem');await click('#confirmDelete');await wait('Подбор команды');
 await click('nav button:nth-child(3)');await page.locator('.tree').waitFor();
 assert.equal(await page.locator('.nested').count(),0);
 await wait('Развернуть всё');await shot('tree');
 await fill('#query','Рейтинг');await wait('Рейтинг после матча');
 assert.equal(await page.locator('.treeRow').count(),2);
 await fill('#query','');assert.equal(await page.locator('.nested').count(),0);
 await click('#foldAll');await page.locator('.nested').first().waitFor();await click('#foldAll');
 assert.equal(await page.locator('.nested').count(),0);
 await click('[data-document-id="107"] .addChild');await page.locator('#documentForm').waitFor();
 assert.equal(await page.inputValue('#docParent'),'107');
 await fill('#docTitle','Расписание зала');await fill('#docBody','## Суббота\n\n**Первый тур**');
 await click('#writerOptions');await click('#chooseEmoji');await shot('emoji');
 await click('[data-symbol="9"]');await click('#resumeWriting');await click('#dismiss');await wait('Черновик ·');
 await click('.documentDraft');assert.equal(await page.inputValue('#docTitle'),'Расписание зала');
 assert.equal(await page.inputValue('#docParent'),'107');assert.equal(await page.textContent('#chooseEmoji'),'📅');
 await checkWriter('#docBody','create');await shot('create-document');await click('#submit');await wait('Расписание зала');
 assert.equal(await page.locator('.documentDraft').count(),0);
 assert.equal(await page.locator('.treeRow.created .pageIcon').textContent(),'📅');
 assert.equal(await page.locator('.treeRow.created').getAttribute('data-level'),'1');
 await click('.treeRow.created .entry');await page.locator('article strong').waitFor();await click('#dismiss');
 await click('#newDocument');assert.equal(await page.inputValue('#docParent'),'');
 await fill('#docTitle','Удаляемый черновик');await click('#writerOptions');await click('#discardDocument');await click('#dropDoc');
 assert.equal(await page.locator('.documentDraft').count(),0);
 await click('#newDocument');
 await fill('#docTitle','Заметка в корне');await click('#submit');await wait('Заметка в корне');
 assert.equal(await page.locator('.treeRow.created').getAttribute('data-level'),'0');
 await click('nav button:nth-child(1)');await wait('Подбор команды');
 assert.equal(await page.locator('.entry').filter({hasText:'Расписание зала'}).count(),0);
 await click('nav button:nth-child(3)');await wait('Развернуть всё');
 assert.equal(await page.locator('.nested').count(),0);
 await click('nav button:nth-child(1)');
 await page.evaluate(()=>capture(''));await page.locator('#ideaForm').waitFor();await fill('#text','Пробный черновик');
 await click('#writerOptions');await click('#discard');await click('#yes');await wait('Подбор команды');
 assert.equal(await page.locator('.draft').count(),0);
 await page.evaluate(()=>capture('Из другого приложения'));await click('#dismiss');await wait('Черновик ·');
 await page.reload();await wait('Черновик ·');await click('.draft');
 await fill('#title','Вечерняя лига');await click('#writerOptions');await fill('#tags','сезон, моя идея');await click('#resumeWriting');await checkWriter('#text','idea');await shot('compose');await click('#submit');
 await wait('Вечерняя лига');await click('.entry');await wait('моя-идея');await shot('reader');
 await click('#revise');await fill('#bodyText','Редакция без потери черновика');await click('#dismiss');await click('#revise');
 assert.equal(await page.inputValue('#bodyText'),'Редакция без потери черновика');await shot('page-edit');
 await fill('#bodyText','## Расписание матчей\n\n- 10:00 Разминка\n- 10:30 Групповой этап\n- 15:00 Полуфиналы\n- 17:00 Финал турнира\n\n**После финала** — награждение и общая фотография.');
 await checkWriter('#bodyText','edit');
 await fill('#bodyText','Строка текста для теста\n'.repeat(90));
 await page.locator('#bodyText').evaluate(el=>{el.setSelectionRange(760,771);el.scrollTop=660});
 const caret=()=>page.locator('#bodyText').evaluate(el=>[el.selectionStart,el.selectionEnd,el.scrollTop]);
 const before=await caret();
 await click('#writerOptions');await click('#dismiss');assert.deepEqual(await caret(),before);
 await click('.mdToggle');await click('.mdToggle');assert.deepEqual(await caret(),before);
 await fill('#bodyText','Редакция без потери черновика');
 await click('#submit');await wait('Редакция без потери черновика');
 await click('.attachment');await fill('#fileText','Сохранённое вложение');await checkWriter('#fileText','attachment');await click('#submit');await wait('Версия 2');await click('.attachment');
 assert.equal(await page.inputValue('#fileText'),'Сохранённое вложение');await click('#dismiss');
 await click('.attachment:nth-child(2)');await fill('#f3','oops');await click('#submit');await wait('Введите число');await fill('#f3','21');await shot('cell-edit');await click('#submit');await wait('Команды.xlsx');
 await click('.attachment:nth-child(2)');assert.equal(await page.inputValue('#f3'),'21');await click('#dismiss');await click('#dismiss');
 await click('nav button:nth-child(2)');await wait('VOL-18');await shot('tasks');
 await click('#createTask');await fill('#title','Новая проверка');await fill('#text','test');await click('#submit');await wait('Сменить статус');
 await click('#edit');await fill('#title','Другая проверка');await click('#submit');await wait('Другая проверка');
 await page.selectOption('#step','2');await click('#move');await wait('Новый комментарий');await fill('#text','Привет');await click('#submit');await wait('Привет');
 await click('#dismiss');await click('.tabs button:nth-child(4)');await wait('Другая проверка');
 await click('.entry');await click('#deleteItem');await click('#confirmDelete');await wait('Создать пространство проекта');
 await click('nav button:nth-child(3)');await fill('#query','жеребьёвка');await click('#remote');await wait('Регламент');await click('.entry');await wait('За сутки');await click('#dismiss');
 await click('nav button:nth-child(4)');await wait('Миша');await click('.tabs button:nth-child(4)');await wait('Миша');await shot('feed');
 await click('#settings');await click('#clear');await click('#confirm');await click('#connect');await shot('setup');
 for(const k of ['host','project','space','jiraToken','wikiToken','email'])await fill('#'+k,k==='email'?'test@example.org':'TEST');
 await click('#submit');await wait('Пример');await click('.entry');await wait('Документ');
 assert.equal(await page.evaluate(()=>window.pwn),undefined);
 assert.equal(await page.locator('article img, article script').count(),0);
 await click('#revise');await page.locator('#bodyText').waitFor();
 const original=await page.inputValue('#bodyText');
 assert.match(original,/\*\*Исходный\*\*.*|⟦Макрос/);
 await fill('#bodyText','Убран макрос');await click('#submit');await wait('Сохраните все вставки');
 await fill('#bodyText',original.replace('Исходный','Сохранить форматирование')+'\n\nПримечание');await click('#submit');await wait('Документ');
 await click('#revise');await fill('#bodyText',original+'\n\nКонфликт');await page.evaluate(()=>window.rev++);await click('#submit');await wait('Есть более новая версия');await click('#dismiss');
 await click('#revise');await wait('Страница уже изменилась');await click('#latest');await page.locator('#pageForm').waitFor();await click('#dismiss');await click('#dismiss');
 await page.evaluate(()=>{lastSync=0; resumeSync()});await page.waitForFunction(()=>!syncBusy);
 await click('#settings');await click('#syncSettings');await wait('Проверить обновления');await click('#checkNow');await wait('Установить версию 1.5');
 assert.match(await page.evaluate(()=>window.banner),/42%/);
 await shot('updates');await click('#auto');await click('#apply');await click('#dismiss');
 assert.equal(await page.evaluate(()=>window.auto),false);
 await wait('Версия 1.5 загружена');await shot('banner');await click('#upgrade');await click('#install');
 await page.waitForFunction(()=>window.requestInstall);await click('#dismiss');
 await click('#newIdea');await fill('#text','<b>Отправка</b>');await click('#submit');await wait('Страница уже создана');
 await click('#submit');await wait('Страница опубликована');
 await click('nav button:nth-child(2)');await click('#createTask');await fill('#title','Проверить API');await fill('#text','А\nБ');await click('#submit');await wait('Новый комментарий');await click('#edit');await wait('форматирование');
 await click('#dismiss');await click('#deleteItem');await click('#confirmDelete');await wait('Проверить API');
 await click('nav button:nth-child(3)');await wait('Развернуть всё');
 await page.locator('.treeRow .pageIcon').filter({hasText:'📚'}).waitFor();
 assert.equal(await page.evaluate(()=>apiCalls.filter(c=>c.path.endsWith('/properties?key=emoji-title-published')).length),1);
 await click('#newDocument');await fill('#docTitle','Страница без родителя');await click('#writerOptions');await click('#chooseEmoji');
 await click('[data-symbol="2"]');await click('#submit');await wait('Не удалось сохранить иконку');
 await page.locator('#foldAll').waitFor();
 await click('[data-document-id="123"] .addChild');await fill('#docTitle','Вложенная страница');await fill('#docBody','**Тест**');
 await click('#submit');await wait('Архив');assert.equal(await page.locator('.treeRow[data-level="2"]').count(),0);await click('.treeTitle.folder');await wait('Страница в папке');
 assert.equal(await page.locator('[data-document-id="334"] .pageIcon svg').count(),1);

 assert.equal(await page.locator('.treeRow[data-level="2"]').count(),1);
 await click('.treeTitle.entry');await wait('Документ');await click('#deleteItem');await click('#confirmDelete');await wait('Страница в папке');
 const log=await page.evaluate(()=>apiCalls);
 assert.deepEqual(log.filter(x=>x.method==='DELETE').map(x=>x.path),['/rest/api/3/issue/VOL-10','/wiki/api/v2/pages/123']);
 const rootPosts=log.filter(x=>x.path==='/wiki/api/v2/pages?root-level=true');
 assert.equal(rootPosts.length,1);assert.equal(JSON.parse(rootPosts[0].data).parentId,undefined);
 assert.deepEqual(JSON.parse(log.find(x=>x.path==='/wiki/api/v2/pages/999/properties').data),{key:'emoji-title-published',value:'1f4dd'});
 console.log('PASS default collapse, search, hierarchy, nested and root notes, drafts, icon loading, icon failure without duplicate');
 const edits=log.filter(x=>x.method==='PUT'&&x.path.includes('/pages/'));
 assert.equal(edits.length,1);const patch=JSON.parse(edits[0].data);
 const nodes=JSON.parse(patch.body.value).content;
 assert.equal(patch.version.number,4);
 assert.equal(nodes[0].content[0].marks[0].type,'strong');
 assert.equal(nodes[1].attrs.parameters.id,99);assert.equal(nodes[2].content[0].text,'Примечание');
 console.log('PASS page draft, file and cell editing, conflict, preservation of ADF marks and extension, refresh and updates');
 const creates=log.filter(x=>x.path==='/wiki/api/v2/pages');
 assert.ok(!log.some(x=>x.path.includes('search?')&&decodeURIComponent(x.path).includes('${condition}')));
 assert.equal(creates.length,2);
 const child=JSON.parse(creates[1].data);
 assert.equal(child.parentId,'123');assert.equal(child.title,'Вложенная страница');
 assert.equal(JSON.parse(child.body.value).content[0].content[0].marks[0].type,'strong');
 assert.equal(JSON.parse(creates[0].data).parentId,'123');
 assert.equal(JSON.parse(JSON.parse(creates[0].data).body.value).content[0].content[0].text,'<b>Отправка</b>');
 assert.equal(log.filter(x=>x.path.endsWith('/label')).length,2);
 assert.equal(JSON.parse(log.find(x=>x.path.endsWith('/issue')).data).fields.description.content.length,2);
 assert.deepEqual(errors,[]); console.log('PASS demo, drafts, shared text, create and update tasks, transitions, comments, search, activity, setup, sanitized reader, label retry, ADF');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
