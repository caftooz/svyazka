'use strict';
// The same restricted Markdown dialect drives the preview and the Confluence request.
const Markdown=(()=>{
  const md=markdownit({html:false,linkify:false,typographer:false,maxNesting:30})
    .disable(['image','reference','table','lheading','code','autolink']);
  const names={table:'Таблица',extension:'Макрос',inlineExtension:'Макрос',bodiedExtension:'Макрос',
    mediaSingle:'Изображение',mediaGroup:'Вложения',mediaInline:'Вложение',mention:'Упоминание',
    taskList:'Задачи',panel:'Панель',expand:'Раскрывающийся текст',layoutSection:'Колонки',
    inlineCard:'Ссылка',blockCard:'Карточка',emoji:'Эмодзи',text:'Форматированный текст'};
  const ticks=txt=>'`'.repeat((txt.match(/`+/g)||[]).reduce((max,t)=>Math.max(max,t.length),0)+1);
  function escapeText(text){
    return text.replace(/([\\`*_[\]~<>])/g,'\\$1').replace(/&(?=#?\w+;)/g,'&amp;')
      .replace(/^(\s*)(#{1,6}|[-+]|\d+[.)])(?=\s|$)/,(_,sp,p)=>sp+p.slice(0,-1)+'\\'+p.slice(-1))
      .replace(/^(\s*)-(?=--)/,'$1\\-');
  }
  function editor(doc){
    const protectedNodes=new Map(),originals=new Map();
    const raw=JSON.stringify(doc);
    let next=0;
    function protect(node,block){
      const label=names[node.type]||'Элемент Confluence';
      let token;
      do{token='⟦'+label+' · '+(++next)+'⟧'}while(raw.includes(token));
      protectedNodes.set(token,{node,block});
      return token;
    }
    function inline(n){
      if(n.type==='hardBreak')return '  \n';
      if(n.type!=='text')return protect(n,false);
      const marks=n.marks||[];
      if(marks.some(m=>!['strong','em','strike','link','code'].includes(m.type)))return protect(n,false);
      const link=marks.find(m=>m.type==='link');
      if(link&&(!link.attrs?.href||!md.validateLink(link.attrs.href)||Object.keys(link.attrs).some(k=>!['href','title'].includes(k)&&link.attrs[k]!=null)))return protect(n,false);
      if(marks.some(m=>m.type==='code')){
        if(marks.length>1)return protect(n,false);
        const t=ticks(n.text),pad=/^`|`$|^ .* $/.test(n.text)?' ':'';
        return t+pad+n.text+pad+t;
      }
      const text=n.text.trim();
      if(!text)return n.text;
      let s=escapeText(text);
      for(const [kind,mark] of [['em','*'],['strong','**'],['strike','~~']]){
        if(marks.some(m=>m.type===kind))s=mark+s+mark;
      }
      if(link){
        const {href,title}=link.attrs;
        s='['+s+'](<'+href.replace(/([\\<>])/g,'\\$1')+'>'+(title?' "'+title.replace(/(["\\])/g,'\\$1')+'"':'')+')';
      }
      return n.text.match(/^\s*/)[0]+s+n.text.match(/\s*$/)[0];
    }
    function block(n){
      const children=n.content||[];
      switch(n.type){
        case 'paragraph':case 'heading':
          if(n.marks?.length)return protect(n,true);
          return (n.type==='heading'?'#'.repeat(n.attrs.level)+' ':'')+children.map(inline).join('');
        case 'rule':return '---';
        case 'codeBlock':{
          const body=children.map(c=>c.text).join('');
          const fence=ticks(body).padEnd(3,'`');
          return fence+(n.attrs?.language||'')+'\n'+body+'\n'+fence;
        }
        case 'blockquote':return children.map(block).join('\n\n').replace(/^/gm,'> ');
        case 'bulletList':case 'orderedList':
          return children.map((item,i)=>{
            const prefix=n.type==='bulletList'?'- ':((n.attrs?.order||1)+i)+'. ';
            return prefix+item.content.map(block).join('\n\n').replace(/\n/g,'\n'+' '.repeat(prefix.length));
          }).join('\n');
        default:return protect(n,true);
      }
    }
    const source=doc.content.map(node=>{
      const text=block(node);
      if(!originals.has(text))originals.set(text,[]);
      originals.get(text).push(node);
      return text;
    }).join('\n\n');
    return {source,protectedCount:protectedNodes.size,parse:text=>text===source?doc:
      {...doc,content:parse(text,protectedNodes,originals).content}};
  }

  function parse(text,protectedNodes=new Map(),originals=new Map()){
    const doc={type:'doc',version:1,content:[]};
    const stack=[doc],used=new Set(),offset=new Map();
    const parent=()=>stack[stack.length-1];
    const append=node=>parent().content.push(node);
    const lines=text.split('\n');
    const invalid=()=>{throw Error('Сохраните все вставки ⟦…⟧ в исходном виде. Таблицы и макросы должны быть на отдельных строках.')};
    function restore(key,block){
      const entry=protectedNodes.get(key);
      if(entry.block!==block||used.has(key))invalid();
      used.add(key);
      return entry.node;
    }
    function inline(tokens){
      const marks=[];
      for(const t of tokens){
        if(t.nesting===1){
          const type={strong_open:'strong',em_open:'em',s_open:'strike',link_open:'link'}[t.type];
          if(!type)throw Error('Неизвестный формат текста');
          const mark={type};
          if(type==='link'){
            mark.attrs={href:t.attrGet('href')};
            if(t.attrGet('title'))mark.attrs.title=t.attrGet('title');
          }
          marks.push(mark);
        }else if(t.nesting===-1)marks.pop();
        else if(t.type==='hardbreak'||t.type==='softbreak')append({type:'hardBreak'});
        else if(t.type==='code_inline'){
          if(t.content)append({type:'text',text:t.content,marks:[{type:'code'}]});
        }else if(t.content){
          const active=marks.filter((m,i)=>marks.findIndex(x=>x.type===m.type)===i);
          for(const part of t.content.split(/(⟦[^⟦⟧\n]+ · \d+⟧)/u)){
            if(!part)continue;
            if(protectedNodes.has(part))append(restore(part,false));
            else append({type:'text',text:part,...(active.length?{marks:active}:{})});
          }
        }
      }
    }
    const types={heading_open:'heading',paragraph_open:'paragraph',blockquote_open:'blockquote',
      bullet_list_open:'bulletList',ordered_list_open:'orderedList',list_item_open:'listItem'};
    const tokens=md.parse(text,{});
    let original;
    for(let i=0;i<tokens.length;i++){
      const t=tokens[i];
      if(t.type==='paragraph_open'&&protectedNodes.get(tokens[i+1].content)?.block){
        append(restore(tokens[i+1].content,true));i+=2;continue;
      }
      if(t.level===0&&t.map){
        const key=lines.slice(...t.map).join('\n').replace(/\n+$/,'');
        const index=offset.get(key)||0;
        original=originals.get(key)?.[index];
        if(original)offset.set(key,index+1);
      }
      if(t.nesting===1){
        const node={type:types[t.type],content:[]};
        if(!node.type)throw Error('Неизвестная конструкция Markdown');
        if(node.type==='heading')node.attrs={level:Number(t.tag[1])};
        if(node.type==='orderedList')node.attrs={order:Math.max(1,Number(t.attrGet('start'))||1)};
        append(node);stack.push(node);
      }else if(t.nesting===-1){
        const node=stack.pop();
        if(['listItem','blockquote'].includes(node.type)&&node.content[0]?.type!=='paragraph')
          node.content.unshift({type:'paragraph',content:[]});
      }else if(t.type==='inline')inline(t.children);
      else if(t.type==='hr')append({type:'rule'});
      else if(t.type==='fence'){
        const body=t.content.replace(/\n$/,'');
        const node={type:'codeBlock',content:body?[{type:'text',text:body}]:[]};
        if(t.info.trim())node.attrs={language:t.info.trim().split(/\s/)[0]};
        append(node);
      }else throw Error('Неизвестная конструкция Markdown');
      // Keep local IDs, marks and other attributes on unchanged top-level nodes.
      if(t.level===0&&t.nesting!==1&&original&&original.type===doc.content[doc.content.length-1]?.type)
        doc.content[doc.content.length-1]=original;
    }
    if(used.size!==protectedNodes.size)invalid();
    if(!doc.content.length)append({type:'paragraph',content:[]});
    return doc;
  }
  // No HTML or active links from the note enter the WebView.
  function render(node){
    if(node.type==='text'){
      let s=esc(node.text);
      for(const mark of node.marks||[]){
        const tag={strong:'strong',em:'em',strike:'del',code:'code',link:'u',underline:'u'}[mark.type];
        if(tag)s='<'+tag+'>'+s+'</'+tag+'>';
      }
      return s;
    }
    if(node.type==='hardBreak')return '<br>';
    if(node.type==='rule')return '<hr>';
    const heading=node.type==='heading'?'h'+Math.min(6,Math.max(1,Number(node.attrs?.level)||1)):'';
    const tag=heading||{paragraph:'p',bulletList:'ul',orderedList:'ol',listItem:'li',blockquote:'blockquote',
      codeBlock:'pre',table:'table',tableRow:'tr',tableHeader:'th',tableCell:'td',doc:'div'}[node.type];
    if(!tag)return '<span class="tag">'+esc(node.attrs?.text||names[node.type]||'Элемент Confluence')+'</span>';
    const start=tag==='ol'?' start="'+(Number(node.attrs?.order)||1)+'"':'';
    return '<'+tag+start+'>'+(node.content||[]).map(render).join('')+'</'+tag+'>';
  }
  return {editor,parse,render};
})();

// A single flex column follows the WebView height as Android resizes it for the IME.
// Keep the original inputs mounted so preview and settings do not reset selection or undo.
let toolsVisible=true;
function showWriter({id,name,titleId,title,maxTitle=255,optional=false,textId,text,placeholder,
  action='Сохранить',details,parse=Markdown.parse,plainText=false},returnTo){
  const titleControl=titleId?
    `<input id="${titleId}" class="writerTitle" value="${esc(title)}" placeholder="${esc(name)}" aria-label="Название" maxlength="${maxTitle}" ${optional?'':'required'} enterkeyhint="next">`:
    `<strong class="writerTitle">${esc(title)}</strong>`;
  const controls=plainText?'':`
    <button type="button" id="formatToggle" aria-label="Форматирование" aria-pressed="${toolsVisible}">Aa</button>
    <button type="button" class="mdToggle" aria-label="Предпросмотр" aria-pressed="false">${icon('eye')}</button>`;
  const body=plainText?`<div class="mdBox"><textarea id="${textId}" class="mono" aria-label="Содержимое" spellcheck="false"></textarea></div>`:
    markdownField(textId,placeholder);
  show(name,`<form id="${id}" aria-label="${esc(name)}" class="writer">
    <div class="writerBar">
      <button id="dismiss" type="button" aria-label="Назад">${icon('back')}</button>
      ${titleControl}${controls}
      <button id="writerOptions" type="button" aria-label="Параметры" aria-controls="writerDetails" aria-expanded="false">${icon('settings')}</button>
      <button id="submit" class="writerSave" type="submit" aria-label="${esc(action)}" title="${esc(action)}">${icon('done')}</button>
    </div>
    <div id="writerDetails" hidden>${details}<button id="resumeWriting" type="button" class="soft full">К тексту</button></div>
    ${body}</form>`,()=>{
      if(!options.hidden){setOptions(false);return}
      if(!plainText&&!$('.mdPreview').hidden){$('.mdToggle').click();return}
      returnTo();
    },true);
  const options=$('#writerDetails'),box=$('.mdBox'),field=$('#'+textId);
  let scroll=0;
  function setOptions(open){
    if(open)scroll=field.scrollTop;
    options.hidden=!open;box.hidden=open;
    $('#writerOptions').setAttribute('aria-expanded',String(open));
    if(!open)field.scrollTop=scroll;
  }
  click('writerOptions',()=>setOptions(options.hidden));
  click('resumeWriting',()=>setOptions(false));
  if(titleId)$('#'+titleId).onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing){
      e.preventDefault();
      if(!options.hidden)setOptions(false);
      if(!plainText&&!$('.mdPreview').hidden)$('.mdToggle').click();
      field.focus();
    }
  };
  if(plainText)field.value=text;
  else{
    attachMarkdown(textId,text,parse);
    click('formatToggle',()=>{
      if(!options.hidden)setOptions(false);
      toolsVisible=!toolsVisible;
      $('#formatToggle').setAttribute('aria-pressed',String(toolsVisible));
      $('.mdTools').hidden=!toolsVisible;
      if(!toolsVisible)closeMenus();
    });
    $('#formatToggle').onmousedown=e=>e.preventDefault();
    $('.mdTools').hidden=!toolsVisible;
  }
}
function closeMenus(){
  document.querySelectorAll('.mdTools [data-menu]').forEach(m=>m.hidden=true);
  document.querySelectorAll('.mdTools [aria-expanded]').forEach(b=>b.setAttribute('aria-expanded','false'));
}
function markdownField(id,placeholder='Текст заметки…'){
  const paths={
    bullet:'M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1',
    numbered:'M10 6h11M10 12h11M10 18h11M3 4l2-1v6M3 14c0-3 5-2 3 1l-3 4h4',
    link:'M10 14l4-4M13 6l2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0M11 18l-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0',
    more:'M5 12h.2M12 12h.2M19 12h.2',quote:'M4 5v14M9 7h12M9 12h12M9 17h7',
    code:'M7 6l-5 6 5 6M17 6l5 6-5 6M14 4l-4 16',
    fence:'M3 4h18v16H3zM7 9l3 3-3 3M13 15h4',rule:'M3 12h18'
  };
  const button=([key,label,html])=>`<button type="button" data-md="${key}" aria-label="${label}" title="${label}">${html||`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="${key==='more'?3.5:2}"><path d="${paths[key]}"/></svg>`}</button>`;
  const tools=[['bold','Жирный','<b>B</b>'],['italic','Курсив','<i>I</i>'],['headers','Заголовок','H⌄'],['bullet','Маркированный список'],['numbered','Нумерованный список'],['link','Ссылка'],['more','Ещё']];
  const more=[['strike','Зачёркнутый','<s>S</s>'],['quote','Цитата'],['code','Код'],['fence','Блок кода'],['rule','Разделитель']];
  const levels=[1,2,3,4,5,6].map(i=>['h'+i,'Заголовок '+i,'H'+i]);
  return `<div class="mdBox"><div class="mdTools" role="toolbar" aria-label="Форматирование">
    <div>${tools.map(button).join('')}</div>
    <div hidden data-menu="headers">${levels.map(button).join('')}</div>
    <div hidden data-menu="more">${more.map(button).join('')}</div></div>
    <textarea id="${id}" aria-label="Текст Markdown" placeholder="${esc(placeholder)}" autocapitalize="sentences"></textarea>
    <article hidden class="mdPreview"></article></div>`;
}
function attachMarkdown(id,value,parse=Markdown.parse){
  const area=$('#'+id),box=area.parentElement,tools=box.querySelector('.mdTools');
  const toggle=$('.mdToggle'),preview=box.querySelector('article');
  area.value=value;
  let scroll=0;
  toggle.onclick=()=>{
    if(!$('#writerDetails').hidden)$('#resumeWriting').click();
    if(preview.hidden){
      try{preview.innerHTML=area.value.trim()?Markdown.render(parse(area.value)):'<small>Текст пока пуст</small>'}
      catch(e){notify(e.message);return}
      scroll=area.scrollTop;
      area.hidden=tools.hidden=true;preview.hidden=false;
      closeMenus();toggle.innerHTML=icon('edit');preview.scrollTop=0;
    }else{
      area.hidden=false;tools.hidden=!toolsVisible;preview.hidden=true;
      toggle.innerHTML=icon('eye');area.scrollTop=scroll;
    }
    $('#formatToggle').hidden=!preview.hidden;
    toggle.setAttribute('aria-label',preview.hidden?'Предпросмотр':'Редактировать');
    toggle.setAttribute('aria-pressed',String(!preview.hidden));
  };
  function format(key){
    for(const menu of tools.querySelectorAll('[data-menu]')){
      menu.hidden=key!==menu.dataset.menu||!menu.hidden;
      tools.querySelector('[data-md="'+menu.dataset.menu+'"]').setAttribute('aria-expanded',String(!menu.hidden));
    }
    if(['more','headers'].includes(key))return;
    const text=area.value;
    let a=area.selectionStart,b=area.selectionEnd;
    function replace(str,from=0,to=str.length){
      if(area.maxLength>=0&&text.length-(b-a)+str.length>area.maxLength){notify('Превышена длина заметки');return}
      area.focus({preventScroll:true});
      area.setSelectionRange(a,b);
      // Native insertion participates in the WebView undo history.
      if(!document.execCommand('insertText',false,str)){
        area.setRangeText(str,a,b,'end');
        area.dispatchEvent(new Event('input',{bubbles:true}));
      }
      area.setSelectionRange(a+from,a+to);
    }
    if(/^(h[1-6]|bullet|numbered|quote|fence|rule)$/.test(key)){
      const caret=a===b,offset=a;
      if(b>a&&text[b-1]==='\n')b--;
      a=a?text.lastIndexOf('\n',a-1)+1:0;
      b=text.indexOf('\n',b);if(b<0)b=text.length;
      const lines=text.slice(a,b).split('\n');
      if(key==='rule'){a=b;const rule=(lines[0]?'\n\n':'')+'---\n\n';return replace(rule,rule.length)}
      if(key==='fence'){
        const s=lines.join('\n')||'код';
        const mark='`'.repeat(Math.max(3,...(s.match(/`+/g)||[]).map(t=>t.length+1)));
        return replace(mark+'\n'+s+'\n'+mark,mark.length+1,mark.length+1+s.length);
      }
      const prefix=i=>key==='bullet'?'- ':key==='numbered'?i+'. ':key==='quote'?'> ':'#'.repeat(Number(key[1]))+' ';
      const pattern=/^(\s*)(#{1,6} |[-*+] |\d+[.)] |> )/;
      const active=lines.every(l=>!l.trim()||(key==='numbered'?/^\s*\d+[.)] /.test(l):l.trimStart().startsWith(prefix(1))));
      let count=0;
      const out=lines.map(l=>{
        if(lines.length>1&&!l.trim())return l;
        const clean=l.replace(pattern,'$1');
        return active?clean:clean.replace(/^(\s*)/,'$1'+prefix(++count));
      }).join('\n');
      const pos=caret?Math.max(0,offset-b+out.length):0;
      return replace(out,pos,caret?pos:out.length);
    }
    let s=text.slice(a,b);
    if(s.trim()){a+=s.length-s.trimStart().length;b-=s.length-s.trimEnd().length;s=s.trim()}
    if(!s.includes('\n')&&(a===0||text[a-1]==='\n')){
      const prefix=s.match(/^(?:#{1,6}|[-+*>]|\d+[.)]) /)?.[0];
      if(prefix){a+=prefix.length;s=s.slice(prefix.length)}
    }
    if(key==='link'){
      const label=s||'текст',url='https://';
      return replace('['+label+']('+url+')',label.length+3,label.length+3+url.length);
    }
    const mark={bold:'**',italic:'*',strike:'~~',code:'`'}[key],n=mark.length;
    const outside=a>=n&&text.slice(a-n,a)===mark&&text.slice(b,b+n)===mark;
    if(outside&&(key!=='italic'||text[a-2]!=='*'||text[a-3]==='*')){
      a-=n;b+=n;return replace(s);
    }
    if(s.length>2*n&&s.startsWith(mark)&&s.endsWith(mark)&&!(key==='italic'&&s.startsWith('**')))
      return replace(s.slice(n,-n));
    if(s.includes('\n')){
      const lines=s.split('\n').map(l=>l.match(/^(\s*(?:(?:#{1,6}|[-*+>]|\d+\.) )?)(.*?)(\s*)$/));
      const remove=lines.every(([,_,body])=>!body||body.length>2*n&&body.startsWith(mark)&&body.endsWith(mark));
      return replace(lines.map(([,before,body,after])=>before+(!body?'':remove?body.slice(n,-n):mark+body+mark)+after).join('\n'));
    }
    return replace(mark+s+mark,n,n+s.length);
  }
  area.addEventListener('pointerdown',closeMenus);
  tools.onmousedown=e=>e.preventDefault();
  tools.onclick=e=>{const btn=e.target.closest('button');if(btn)format(btn.dataset.md)};
  area.onkeydown=e=>{
    if((e.ctrlKey||e.metaKey)&&!e.altKey&&['KeyB','KeyI','KeyK'].includes(e.code)){
      e.preventDefault();format({KeyB:'bold',KeyI:'italic',KeyK:'link'}[e.code]);
    }
  };
}
