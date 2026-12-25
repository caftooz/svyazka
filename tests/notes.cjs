const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const src=path.resolve(__dirname,'../app/src/main/assets');
const context=vm.createContext({URL});
for(const f of ['markdown-it.min.js','markdown.js','data.js','editor.js','documents.js','inbox.js']){
  vm.runInContext(fs.readFileSync(path.join(src,f),'utf8'),context,{filename:f});
}
const run=code=>vm.runInContext(code,context);
for(const [raw,want] of [['1f4da','📚'],['1f468-200d-1f4bb','👨‍💻'],['"1f4dd"','📝'],[{unicode:'1f4ca'},'📊'],['🔐','🔐'],['<img src=x>',''],['abc-def-custom',''],['00000000-eeee-bbbb',''],['ffffff','']]){
  assert.equal(run('decodePageIcon('+JSON.stringify(raw)+')'),want);
}
const result=code=>JSON.parse(JSON.stringify(run(code)));
run(`const rich=Markdown.parse('# Тема\\n\\n**Привет**, *мир* и ~~старое~~. [сайт](https://example.org)\\n\\n1. Первый\\n2. Второй\\n\\n> Цитата\\n\\n---')`);
assert.deepEqual(result('rich.content.map(n=>n.type)'),['heading','paragraph','orderedList','blockquote','rule']);
assert.deepEqual(result('rich.content[1].content.flatMap(n=>n.marks?.map(m=>m.type)||[])'),['strong','em','strike','link']);
assert.equal(run('Markdown.parse(Markdown.editor(rich).source).content[1].content.find(n=>n.marks?.[0].type==="link").marks[0].attrs.href'),'https://example.org');
assert.equal(run('Markdown.parse("Для `API`").content[0].content[1].marks[0].type'),'code');
assert.ok(!run('Markdown.render(Markdown.parse("<script>bad</script> ![x](javascript:bad)"))').includes('<script>'));
run(`const mixed=Markdown.parse("Раз\\nДва\\nТри\\n\\n- **Пункт**\\n- Ещё");
mixed.content.push({type:'extension',attrs:{extensionKey:'untouched'}});
const preserved=Markdown.editor(mixed);`);
assert.throws(()=>run('preserved.parse("Заметка")'),/вставки/);
assert.throws(()=>run('preserved.parse(preserved.source+"\\n\\n"+preserved.source)'),/вставки/);
assert.equal(run('preserved.parse(preserved.source+"\\n\\nКонец").content[2].attrs.extensionKey'),'untouched');
assert.deepEqual(result('inboxRows(mixed).map(x=>x.text)'),['Раз','Два','Три','Пункт','Ещё']);
assert.deepEqual(result('inboxRows(changeInbox(mixed,1,"remove")).map(x=>x.text)'),['Раз','Три','Пункт','Ещё']);
assert.equal(run('changeInbox(mixed,3,"edit","Другой").content[1].content[0].content[0].content[0].marks[0].type'),'strong');
assert.equal(run('changeInbox(mixed,4,"remove").content[1].content.length'),1);
assert.equal(run('changeInbox(mixed,1,"edit","Новое").content[2].attrs.extensionKey'),'untouched');
assert.equal(run('changeInbox(mixed,0,"add","Идея").content[3].content[0].text'),'Идея');
assert.equal(run('changeInbox(Markdown.parse("- Один"),0,"remove").content[0].type'),'paragraph');
assert.equal(run('inboxRows(changeInbox(Markdown.parse("- Один"),0,"add","Два")).length'),2);
assert.equal(run('inboxRows(mixed)[1].text'),'Два');
(async()=>{
 run(`demo=true;profile=demoProfile;fixture=samples();fixture.pages.push({id:'126',kind:'page',title:'INBOX',parentId:'999'});`);
 assert.equal((await run('findInbox()')).id,'106');
 await assert.rejects(run('removeInboxSource({id:"106",version:2,index:0,text:"Раз"})'),/изменился/);
 assert.equal(run('fixture.pages.find(p=>p.id==="106").text.split("\\n").length'),3);
 console.log('PASS Markdown, preview, protected objects, Inbox scope, multiline paragraphs, formatted list items and promotion conflict');
})().catch(err=>{console.error(err);process.exitCode=1});
