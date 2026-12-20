(() => {
  'use strict';
  const data=window.probabilityNotes, $=s=>document.querySelector(s);
  if(!data){$('#content').textContent='笔记数据未加载，请刷新此页。';return;}
  const entries=data.entries,byId=new Map(entries.map(e=>[e.id,e]));
  const safe=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const read=(k,fallback)=>{try{return JSON.parse(localStorage.getItem('probability-notebook:'+k))??fallback;}catch{return fallback;}};
  const save=(k,v)=>{try{localStorage.setItem('probability-notebook:'+k,JSON.stringify(v));}catch{}};
  const systemTheme=matchMedia('(prefers-color-scheme: dark)');
  function applyTheme(theme){
    document.documentElement.dataset.theme=theme;
    const dark=theme==='dark';
    $('#theme').textContent=dark?'浅色':'深色';
    $('#theme').setAttribute('aria-pressed',String(dark));
    $('#theme').setAttribute('aria-label',dark?'切换为浅色模式':'切换为深色模式');
  }
  applyTheme(document.documentElement.dataset.theme);
  $('#theme').onclick=()=>{const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';save('theme',theme);applyTheme(theme);};
  systemTheme.addEventListener('change',e=>{if(!['light','dark'].includes(read('theme',null)))applyTheme(e.matches?'dark':'light');});
  let saved=new Set(read('saved',[])),opened=new Set(),savedOnly=false,active=null,observer,scrollTimer,restoring=false;
  let size=read('size',17);document.documentElement.style.setProperty('--body-size',size+'px');
  $('#updated').textContent='更新 '+data.updated;
  function closeNav(){document.body.classList.remove('nav-open');$('#menu').setAttribute('aria-expanded','false');}
  function link(e){return `<a class="nav-link ${active?.id===e.id?'active':''}" href="#${e.id}" ${active?.id===e.id?'aria-current="page"':''}>${safe(e.title)}</a>`;}
  function navigation(){
    const term=$('#search').value.trim().toLowerCase(),nav=$('#navigation');
    if(term){
      const found=entries.filter(e=>(!savedOnly||saved.has(e.id))&&e.searchText.toLowerCase().includes(term));
      nav.innerHTML=found.length?found.map(e=>{const text=e.searchText;const i=text.toLowerCase().indexOf(term);const snippet=text.slice(Math.max(0,i-22),i+90);return `<a class="search-result" href="#${e.id}"><strong>${safe(e.title)}</strong><p>${safe(snippet)}</p></a>`;}).join(''):'<p class="empty">没有找到相关内容。试试更短的关键词。</p>';
      return;
    }
    if(savedOnly){nav.innerHTML=entries.filter(e=>saved.has(e.id)).map(link).join('')||'<p class="empty">还没有收藏。阅读时点击“收藏本节”即可加入。</p>';return;}
    nav.innerHTML=link(entries[0])+entries.filter(e=>e.level===2&&e.chapter).map(ch=>{
      const children=entries.filter(e=>e.chapter===ch.id&&e.id!==ch.id),expand=opened.has(ch.id);
      return `<div class="nav-group"><button class="chapter-button" data-chapter="${ch.id}" aria-expanded="${expand}"><span class="chevron" aria-hidden="true">›</span><span>${safe(ch.title)}</span></button>${expand?`<div class="chapter-items">${link(ch)}${children.map(link).join('')}</div>`:''}</div>`;
    }).join('');
  }
  function bookmark(){const yes=saved.has(active.id);$('#bookmark').textContent=yes?'已收藏':'收藏本节';$('#bookmark').setAttribute('aria-pressed',String(yes));}
  function scrollTop(){window.scrollTo({top:0,behavior:'instant'});}
  function show(id,restore=false){
    const [entryId,sub]=id.split('--');const e=byId.get(entryId)||entries[0];
    if(active&&active.id!==e.id) save('scroll:'+active.id,window.scrollY);
    if(active?.chapter!==e.chapter)opened=new Set();
    active=e;restoring=true;opened.add(e.chapter);
    $('#entry-title').textContent=e.title;
    $('#content').innerHTML=e.html;
    for (const formula of $('#content').querySelectorAll('.math-tex')) {
      katex.render(formula.dataset.tex, formula, {displayMode: formula.dataset.display==='true',throwOnError:true,strict:'error'});
    }
    $('#breadcrumb').textContent=e.chapter?byId.get(e.chapter).title:'课程进度';
    $('#reading-meta').textContent=e.id==='overview'?'整理至第 '+data.week+' 周':e.chapter==='stats'?'常用分布 · 统计准备':e.level===2?'章节导读':'课程笔记';
    document.title=e.title+' · 概率统计笔记本';
    $('#outline').innerHTML=e.outline.map(h=>`<a href="#${h.id}">${safe(h.title)}</a>`).join('')||'<span>本节暂无子标题</span>';
    const i=entries.indexOf(e);$('#previous').disabled=i===0;$('#next').disabled=i===entries.length-1;
    $('#previous').innerHTML=i?'<small>上一节</small>'+safe(entries[i-1].title):'已到开头';
    $('#next').innerHTML=i<entries.length-1?'<small>下一节</small>'+safe(entries[i+1].title):'已到末尾';
    bookmark();navigation();closeNav();save('last',e.id);
    $('#navigation .nav-link.active')?.scrollIntoView({block:'nearest'});
    if(observer)observer.disconnect();
    observer=new IntersectionObserver(changes=>{for(const change of changes)if(change.isIntersecting){$('#outline').querySelectorAll('a').forEach(a=>a.classList.toggle('current',a.hash==='#'+change.target.id));}},{rootMargin:'-80px 0px -65% 0px'});
    e.outline.forEach(h=>{const target=document.getElementById(h.id);if(target)observer.observe(target);});
    requestAnimationFrame(()=>{
      if(sub!==undefined)document.getElementById(id)?.scrollIntoView();else if(restore)window.scrollTo({top:read('scroll:'+e.id,0),behavior:'instant'});else scrollTop();
      setTimeout(()=>{restoring=false;progress();},50);
    });
  }
  function go(id){if(location.hash==='#'+id)show(id);else location.hash=id;}
  function progress(){const span=Math.max(1,document.documentElement.scrollHeight-innerHeight);$('#progress').style.width=Math.min(100,scrollY/span*100)+'%';}
  window.addEventListener('hashchange',()=>{const id=decodeURIComponent(location.hash.slice(1));if(id.split('--')[0]!==active?.id)show(id);else if(id.includes('--'))document.getElementById(id)?.scrollIntoView();else scrollTop();});
  $('#navigation').addEventListener('click',ev=>{const b=ev.target.closest('[data-chapter]');if(b){const id=b.dataset.chapter;opened.has(id)?opened.delete(id):opened.add(id);navigation();}});
  document.addEventListener('click',ev=>{const a=ev.target.closest('a[href^="#"]');if(!a||a.id==='back-top')return;const id=a.getAttribute('href').slice(1);if(byId.has(id.split('--')[0])){ev.preventDefault();go(id);closeNav();}});
  $('#search').addEventListener('input',navigation);
  $('#all-tab').onclick=()=>{savedOnly=false;$('#all-tab').setAttribute('aria-pressed','true');$('#saved-tab').setAttribute('aria-pressed','false');navigation();};
  $('#saved-tab').onclick=()=>{savedOnly=true;$('#all-tab').setAttribute('aria-pressed','false');$('#saved-tab').setAttribute('aria-pressed','true');navigation();};
  $('#bookmark').onclick=()=>{saved.has(active.id)?saved.delete(active.id):saved.add(active.id);save('saved',[...saved]);bookmark();navigation();};
  $('#smaller').onclick=()=>{size=Math.max(15,size-1);document.documentElement.style.setProperty('--body-size',size+'px');save('size',size);};
  $('#larger').onclick=()=>{size=Math.min(23,size+1);document.documentElement.style.setProperty('--body-size',size+'px');save('size',size);};
  $('#print').onclick=()=>window.print();
  $('#previous').onclick=()=>go(entries[entries.indexOf(active)-1].id);
  $('#next').onclick=()=>go(entries[entries.indexOf(active)+1].id);
  $('#menu').onclick=()=>{const yes=document.body.classList.toggle('nav-open');$('#menu').setAttribute('aria-expanded',String(yes));};
  $('#scrim').onclick=closeNav;
  $('#back-top').onclick=ev=>{ev.preventDefault();window.scrollTo({top:0,behavior:'smooth'});};
  document.addEventListener('keydown',ev=>{if(ev.key==='Escape')closeNav();if((ev.key==='/'||((ev.ctrlKey||ev.metaKey)&&ev.key==='k'))&&!/INPUT|TEXTAREA/.test(document.activeElement.tagName)){ev.preventDefault();document.body.classList.add('nav-open');$('#menu').setAttribute('aria-expanded','true');$('#search').focus();}});
  window.addEventListener('scroll',()=>{progress();if(restoring)return;clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>save('scroll:'+active.id,scrollY),150);},{passive:true});
  const last=read('last','overview');
  const initial=decodeURIComponent(location.hash.slice(1))||last;
  show(initial,!location.hash||initial===last);
})();
