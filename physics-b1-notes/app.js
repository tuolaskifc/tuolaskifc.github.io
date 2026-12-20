(() => {
  'use strict';
  const data = window.NOTES_DATA;
  const $ = id => document.getElementById(id);
  const STORAGE = 'physics-b1-midterm-2026-notes-v1';
  const THEME_STORAGE = 'physics-b1-theme-v1';
  const originals = new Map(data.sections.map(s => [s.id, s]));
  let changes = {}, current = null, editing = false, toastTimer, observer;
  const volatileNotes = new Set();
  let sourcePart = 1, sourcePage = 1;
  const norm = text => String(text).replace(/\\(Psi|psi|hbar|Delta|delta|omega|Omega|mu|nu|lambda|alpha|beta|theta|phi|pi|sigma|epsilon|varepsilon|rho)\b/g, (_,name) => ({Psi:'Ψ',psi:'ψ',hbar:'ℏ',Delta:'Δ',delta:'δ',omega:'ω',Omega:'Ω',mu:'μ',nu:'ν',lambda:'λ',alpha:'α',beta:'β',theta:'θ',phi:'φ',pi:'π',sigma:'σ',epsilon:'ε',varepsilon:'ε',rho:'ρ'})[name]).toLowerCase().replace(/[₀₁₂₃₄₅₆₇₈₉]/g, c => '₀₁₂₃₄₅₆₇₈₉'.indexOf(c)).replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)).replace(/[−–—]/g, '-');
  const cleanTitle = title => title;
  function note(id) {
    const original = originals.get(id), result = { ...original, ...(changes[id] || {}), id };
    if (original?.legacyTitles?.includes(result.title)) result.title = original.title;
    return result;
  }
  function notify(message) {
    $('toast').textContent = message; $('toast').hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4500);
  }
  function validChange(value) {
    return value && typeof value.title === 'string' && value.title.trim().length > 0 && value.title.length <= 160 && typeof value.markdown === 'string' && value.markdown.length <= 300000;
  }
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE) || '{}');
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
      for (const [id, value] of Object.entries(stored)) {
        if (originals.has(id) && validChange(value)) changes[id] = { title: value.title, markdown: value.markdown, updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : '', baseRevision: typeof value.baseRevision === 'string' ? value.baseRevision : '' };
      }
    }
  } catch (_) { notify('浏览器保存不可用或旧记录无法读取。可以阅读和编辑，修改后请导出备份。'); }

  function persist(candidate) {
    try { localStorage.setItem(STORAGE, JSON.stringify(candidate)); return true; }
    catch (_) { return false; }
  }

  // User-edited Markdown is displayed as text/structural markup, never executable HTML.
  function safeMarkdown(markdown) {
    const template = document.createElement('template');
    const formulas = [];
    const protectedMarkdown = markdown.replace(/```[\s\S]*?```|`[^`\n]*`|\$\$([\s\S]*?)\$\$|\\\(([\s\S]*?)\\\)/g, (whole, block, inline) => {
      if (block === undefined && inline === undefined) return whole;
      const token = 'ZXQMATH' + formulas.length + 'TOKENQXZ';
      formulas.push({tex: block ?? inline, display: block !== undefined});
      return token;
    });
    template.innerHTML = window.marked.parse(protectedMarkdown, { gfm: true, breaks: false });
    const allowed = new Set(['P','BR','H1','H2','H3','H4','H5','H6','UL','OL','LI','STRONG','B','EM','I','DEL','S','BLOCKQUOTE','PRE','CODE','TABLE','THEAD','TBODY','TFOOT','TR','TH','TD','A','IMG','HR','DETAILS','SUMMARY','SUP','SUB','SPAN','INPUT']);
    const dangerous = new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','LINK','META','FORM','SVG','MATH','BASE','TEMPLATE']);
    for (const el of Array.from(template.content.querySelectorAll('*'))) {
      if (dangerous.has(el.tagName)) { el.remove(); continue; }
      if (!allowed.has(el.tagName)) { el.replaceWith(...el.childNodes); continue; }
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        if (!['href','src','alt','title','colspan','rowspan','open','start','type','checked','disabled'].includes(name)) el.removeAttribute(attr.name);
      }
      if (el.tagName === 'A') {
        const href = el.getAttribute('href') || '';
        if (!/^(?:#[\w-]+|https?:\/\/[^\s]+|assets\/[\w.-]+)$/i.test(href)) el.removeAttribute('href');
        if (/^https?:/i.test(href)) { el.target = '_blank'; el.rel = 'noopener noreferrer'; }
      }
      if (el.tagName === 'IMG') {
        const src = el.getAttribute('src') || '';
        if (!/^assets\/[\w.-]+\.(?:jpe?g|png|webp)$/i.test(src)) { el.replaceWith(document.createTextNode('[图片路径不可用：' + (el.alt || '图片') + ']')); continue; }
        el.loading = 'lazy'; el.decoding = 'async';
      }
      if (el.tagName === 'INPUT') {
        if (el.getAttribute('type') !== 'checkbox') { el.remove(); continue; }
        el.disabled = true;
      }
    }
    const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      if (node.parentElement?.closest('pre,code') || !/ZXQMATH\d+TOKENQXZ/.test(node.textContent)) continue;
      const fragment = document.createDocumentFragment(); let offset = 0;
      for (const m of node.textContent.matchAll(/ZXQMATH(\d+)TOKENQXZ/g)) {
        fragment.append(document.createTextNode(node.textContent.slice(offset,m.index)));
        const f = formulas[Number(m[1])]; const el = document.createElement('span');
        el.className = f.display ? 'math-display' : 'math-inline';
        try { window.katex.render(f.tex,el,{displayMode:f.display,throwOnError:true,trust:false,strict:'ignore',maxSize:10,maxExpand:1000}); }
        catch (error) { el.className += ' formula-error'; el.textContent = f.tex; el.title = '公式排版失败：' + error.message; }
        fragment.append(el); offset = m.index+m[0].length;
      }
      fragment.append(document.createTextNode(node.textContent.slice(offset))); node.replaceWith(fragment);
    }
    return template.content;
  }

  function renderMarkdown(target, markdown, id) {
    target.replaceChildren(safeMarkdown(markdown));
    for (const table of Array.from(target.querySelectorAll('table'))) {
      const wrap = document.createElement('div'); wrap.className = 'table-scroll';
      table.replaceWith(wrap); wrap.append(table);
    }
    for (const img of Array.from(target.querySelectorAll('img'))) {
      const match = (img.getAttribute('src') || '').match(/^assets\/part(\d+)-(\d+)\.jpg$/);
      const figure = document.createElement('figure');
      const parent = img.parentElement;
      if (parent.tagName === 'P' && parent.childNodes.length === 1) parent.replaceWith(figure);
      else img.replaceWith(figure);
      figure.append(img);
      const caption = document.createElement('figcaption'); caption.textContent = img.alt || '课件原图'; figure.append(caption);
      if (match) {
        img.tabIndex = 0; img.setAttribute('role', 'button'); img.setAttribute('aria-label', '放大：' + img.alt);
        const open = () => openSource(Number(match[1]), Number(match[2]));
        img.addEventListener('click', open);
        img.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
      }
    }
    let headingNo = 0;
    for (const heading of target.querySelectorAll('h2,h3,h4,h5,h6')) heading.id = `${id}-h${++headingNo}`;
  }

  function makeNav() {
    const fragment = document.createDocumentFragment();
    let lastChapter;
    for (const group of data.groups) {
      if (group.chapter && group.chapter !== lastChapter) {
        const heading = document.createElement('h2'); heading.className = 'nav-chapter';
        heading.textContent = `第 ${group.chapter} 章 ${data.chapterTitles[group.chapter]}`;
        fragment.append(heading); lastChapter = group.chapter;
      }
      const details = document.createElement('details'); details.className = 'nav-group'; details.dataset.group = group.id;
      const summary = document.createElement('summary');
      const number = document.createElement('span'); number.className = 'group-number'; number.textContent = /^\d+\.[1-9]\d*$/.test(group.id) ? group.id : '·';
      const title = document.createElement('span'); title.textContent = group.title;
      summary.append(number, title);
      if (group.extension) { const tag = document.createElement('span'); tag.className = 'group-star'; tag.textContent = '拓展'; summary.append(tag); }
      if (group.preview) { const tag = document.createElement('span'); tag.className = 'preview-tag'; tag.textContent = '预习'; summary.append(tag); }
      details.append(summary);
      for (const original of data.sections.filter(s => s.group === group.id)) {
        const link = document.createElement('a'); link.className = 'nav-link'; link.href = '#' + original.id; link.dataset.noteId = original.id;
        link.textContent = cleanTitle(note(original.id).title);
        if (original.preview && !group.preview) link.dataset.preview = 'true';
        link.addEventListener('click', e => { e.preventDefault(); navigate(original.id); });
        details.append(link);
      }
      fragment.append(details);
    }
    $('chapter-nav').replaceChildren(fragment);
    const pageCount = Object.values(data.pageCounts).reduce((total, count) => total + count, 0);
    const excludedCount = Object.values(data.excludedSourcePages || {}).reduce((total, pages) => total + pages.length, 0);
    $('section-count').textContent = `${data.sections.length} 个条目 · ${pageCount - excludedCount} 页原资料索引`;
  }

  function setMenu(open) {
    $('sidebar').classList.toggle('open', open); $('sidebar-scrim').hidden = !open;
    $('menu-toggle').setAttribute('aria-expanded', String(open));
  }

  function unsaved() {
    if (!editing) return false;
    const n = note(current);
    return $('edit-title').value !== n.title || $('edit-text').value !== n.markdown;
  }
  function leaveEditor() {
    if (unsaved() && !confirm('本节有尚未保存的修改。放弃这些修改并离开？')) return false;
    endEditor(); return true;
  }
  function endEditor() {
    editing = false; $('editor-view').hidden = true; $('reading-view').hidden = false;
    $('search').disabled = false; document.querySelector('.outline').hidden = false;
  }
  function resolveId(hash) {
    if (originals.has(hash)) return hash;
    if (data.aliases?.[hash]) return data.aliases[hash];
    return data.sections.find(s => hash.startsWith(s.id + '-h') && /^\d+$/.test(hash.slice(s.id.length+2)))?.id;
  }
  function navigate(id, updateHash = true) {
    id = resolveId(id) || id;
    if (!originals.has(id)) return;
    if (editing && !leaveEditor()) return;
    $('search').value = ''; $('search-results').hidden = true; $('reading-view').hidden = false;
    renderNote(id);
    if (updateHash) history.pushState(null, '', '#' + id);
    setMenu(false); window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function renderNote(id) {
    current = id; const n = note(id); const group = data.groups.find(g => g.id === n.group);
    $('note-title').textContent = cleanTitle(n.title);
    document.title = cleanTitle(n.title) + ' · 大学物理B1笔记';
    const chapter=group.chapter ? String(group.chapter) : '';
    $('current-chapter').textContent=chapter ? '第 ' + chapter + ' 章' : group.title;
    $('current-chapter-title').textContent=data.chapterTitles?.[chapter] || '课程笔记';
    $('chapter-kicker').textContent=chapter ? '第 ' + chapter + ' 章' : '大学物理 B(1)';
    $('breadcrumb-group').textContent = (/^\d+\.[1-9]\d*$/.test(group.id) ? group.id + ' ' : '') + group.title;
    $('note-meta').textContent = `阅读约 ${Math.max(1, Math.ceil(n.markdown.replace(/!\[[\s\S]*?\]\(.*?\)/g, '').length / 450))} 分钟`;
    $('save-status').textContent = volatileNotes.has(id) ? '修改仅保留在本次打开中，请导出' : changes[id] ? '已保存个人修改' : '';
    const badge = $('level-badge'); badge.className = 'badge' + (n.level === 'extension' ? ' extension' : n.level === 'mixed' ? ' mixed' : '');
    badge.textContent = n.preview ? '预习' : (n.level === 'extension' ? '拓展内容' : n.level === 'mixed' ? '主线 + 拓展' : '课程主线');
    renderMarkdown($('note-body'), n.markdown, id);
    const original=originals.get(id), personal=changes[id];
    const differs=personal && (personal.title!==original.title || personal.markdown!==original.markdown);
    const stale=differs && personal.baseRevision!==original.revision && (personal.baseRevision || original.revisedOn);
    $('revision-notice').hidden=!stale;
    $('revision-original').open=false;
    $('revision-original-body').replaceChildren();
    if(stale) $('revision-original-title').textContent=original.title;
    for (const a of document.querySelectorAll('.nav-link')) {
      const active = a.dataset.noteId === id; a.classList.toggle('active', active);
      if (active) { a.setAttribute('aria-current', 'page'); a.closest('details').open = true; a.textContent = cleanTitle(n.title); }
      else a.removeAttribute('aria-current');
    }
    const activeLink=$('chapter-nav').querySelector('.nav-link.active');
    if (activeLink) {
      const navRect=$('chapter-nav').getBoundingClientRect(), linkRect=activeLink.getBoundingClientRect();
      if (linkRect.bottom>navRect.bottom) $('chapter-nav').scrollTop+=linkRect.bottom-navRect.bottom+8;
      else if (linkRect.top<navRect.top) $('chapter-nav').scrollTop-=navRect.top-linkRect.top+8;
    }
    const refs = document.createDocumentFragment();
    for (const ref of n.sources) {
      const b = document.createElement('button'); b.className = 'source-chip';
      b.textContent = `${data.sourceTitles[ref.part]} · PDF ${ref.from}${ref.to !== ref.from ? '–' + ref.to : ''} 页` + (ref.part === 7 && ref.from > 16 ? `（印刷 ${ref.from-16}${ref.to !== ref.from ? '–' + (ref.to-16) : ''} 页）` : '');
      b.addEventListener('click', () => openSource(ref.part, ref.from)); refs.append(b);
    }
    $('source-links').replaceChildren(refs);
    document.querySelector('.sources-box').hidden = !n.sources.length;
    const idx = data.sections.findIndex(s => s.id === id);
    for (const [element, nextIdx] of [[$('prev-note'), idx - 1], [$('next-note'), idx + 1]]) {
      const sibling = data.sections[nextIdx];
      element.setAttribute('aria-disabled', String(!sibling));
      element.querySelector('strong').textContent = sibling ? cleanTitle(note(sibling.id).title) : '';
      if (sibling) { element.href = '#' + sibling.id; element.onclick = e => { e.preventDefault(); navigate(sibling.id); }; }
      else { element.removeAttribute('href'); element.onclick = null; }
    }
    buildOutline();
  }

  function buildOutline() {
    if (observer) observer.disconnect();
    const headings = Array.from($('note-body').querySelectorAll('h2,h3,h4'));
    const fragment = document.createDocumentFragment();
    for (const h of headings) {
      const a = document.createElement('a'); a.href = '#' + h.id;
      const label=h.cloneNode(true); label.querySelectorAll('.katex-mathml').forEach(el=>el.remove()); a.textContent=label.textContent;
      a.addEventListener('click', e => { e.preventDefault(); history.replaceState(null, '', '#' + h.id); revealHeading(h); });
      fragment.append(a);
    }
    $('page-toc').replaceChildren(fragment);
    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(entries => {
        const visible = entries.filter(e => e.isIntersecting).sort((a,b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) for (const a of $('page-toc').querySelectorAll('a')) a.classList.toggle('active', a.hash === '#' + visible[0].target.id);
      }, { rootMargin: '-90px 0px -60% 0px', threshold: 0 });
      headings.forEach(h => observer.observe(h));
    }
  }

  function revealHeading(heading) {
    if (!heading) return;
    for (let parent=heading.parentElement; parent; parent=parent.parentElement) if(parent.tagName==='DETAILS') parent.open=true;
    heading.scrollIntoView({behavior:'smooth',block:'start'});
  }

  function searchNotes() {
    const query = $('search').value.trim();
    if (!query) { $('search-results').hidden = true; $('reading-view').hidden = false; document.querySelector('.outline').hidden = false; return; }
    $('reading-view').hidden = true; $('search-results').hidden = false; document.querySelector('.outline').hidden = true;
    const tokens = norm(query).split(/\s+/).filter(Boolean);
    const matches = data.sections.map(s => note(s.id)).filter(s => tokens.every(t => norm(s.title + '\n' + s.markdown).includes(t)));
    const results = $('search-results'); results.replaceChildren();
    const heading = document.createElement('h1'); heading.textContent = '搜索笔记'; results.append(heading);
    const message = document.createElement('p'); message.textContent = `“${query}” · 找到 ${matches.length} 个条目`; results.append(message);
    if (!matches.length) {
      const empty = document.createElement('p'); empty.textContent = '试试“角动量”“纯滚动”“原时”或“ω”；支持常用希腊字母与 LaTeX 名称检索。'; results.append(empty);
    }
    for (const n of matches) {
      const b = document.createElement('button'); b.className = 'search-result';
      const group = document.createElement('span'); group.textContent = data.groups.find(g => g.id === n.group).title;
      const title = document.createElement('strong'); title.textContent = n.title;
      const desc = document.createElement('p');
      const plain = n.markdown.replace(/!\[[^\]]*\]\([^)]+\)/g, '').replace(/<[^>]*>/g, '').replace(/[\n|#*`>]/g, ' ').replace(/\s+/g, ' ');
      const pos = norm(plain).indexOf(tokens[0]);
      const begin = Math.max(0, pos - 38); desc.textContent = (begin ? '…' : '') + plain.slice(begin, begin+160) + '…';
      b.append(group, title, desc); b.addEventListener('click', () => navigate(n.id)); results.append(b);
    }
  }

  function openSource(part = 1, page = 1) {
    sourcePart = part; sourcePage = page;
    document.querySelector('.source-image-wrap').classList.remove('zoomed'); $('source-zoom').textContent = '放大';
    updateSource(); if (!$('source-dialog').open) $('source-dialog').showModal();
  }
  function updateSource() {
    sourcePart = Object.hasOwn(data.pageCounts, sourcePart) ? Number(sourcePart) : Number(Object.keys(data.pageCounts)[0]);
    sourcePage = Math.min(data.pageCounts[sourcePart], Math.max(1, Math.round(Number(sourcePage) || 1)));
    $('source-part').value = sourcePart; $('source-page').value = sourcePage; $('source-page').max = data.pageCounts[sourcePart];
    $('source-total').textContent = '/ ' + data.pageCounts[sourcePart] + (sourcePart === 7 ? (sourcePage > 16 ? ' · 教材印刷第 ' + (sourcePage - 16) + ' 页' : ' · 封面、前言或目录') : '');
    $('source-heading').textContent = `${data.sourceTitles[sourcePart]} · 第 ${sourcePage} 页`;
    $('source-prev').disabled = sourcePage === 1; $('source-next').disabled = sourcePage === data.pageCounts[sourcePart];
    $('source-error').hidden = false;
    $('source-error').textContent = '请按此页码查阅你持有的教材或课件。';
    $('source-image').hidden = true;
    $('source-image').removeAttribute('src');
    $('source-zoom').hidden = true;
    document.querySelector('.source-image-wrap').scrollTo(0, 0);
  }

  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function markdownExport() {
    const toc = [];
    let chapter;
    for (const group of data.groups) {
      const sections = data.sections.filter(s => s.group === group.id);
      if (!sections.length) continue;
      if (group.chapter && chapter !== group.chapter) {
        chapter = group.chapter;
        toc.push(`\n- [第 ${chapter} 章 ${data.chapterTitles[chapter]}](#ch${chapter})`);
      }
      const indent = group.chapter ? '  ' : '';
      if (!group.id.endsWith('.0')) {
        const number = /^\d+\.[1-9]\d*$/.test(group.id) ? group.id + ' ' : '';
        toc.push(`${indent}- [${number}${group.title}${group.preview ? ' · 预习' : ''}](#${sections[0].id})`);
      }
      for (const s of sections) {
        if (s.id === 'ch' + group.chapter) continue;
        const title = note(s.id).title.replace(/[\[\]]/g,'');
        const tag = s.preview && !group.preview ? ' · 预习' : '';
        toc.push(`${indent}  - [${title}${tag}](#${s.id})`);
      }
    }
    const intro = '# ' + data.title + '\n\n依据：老师课件与本地第五版教材。按章节与知识点编排，包含当前浏览器的个人修改。页码为 PDF 内部页码；图在 assets 文件夹。\n\n<a id="toc"></a>\n\n## 知识目录\n' + toc.join('\n') + '\n';
    return intro + data.sections.map(s => {
      const n = note(s.id); const refs = n.sources.map(r => `${r.part}:${r.from}${r.to === r.from ? '' : '-' + r.to}`).join(',');
      return `\n<a id="${n.id}"></a>\n\n## ${n.title}\n<!-- group:${n.group} | sources:${refs} | level:${n.level} -->\n\n${n.markdown}\n`;
    }).join('');
  }
  function exportBackup() {
    return { schema: 'physics-b1/midterm-v1', exportedAt: new Date().toISOString(), notes: data.sections.map(s => {
      const n = note(s.id); return { id: n.id, title: n.title, markdown: n.markdown, baseRevision: changes[s.id] ? changes[s.id].baseRevision || '' : s.revision };
    }) };
  }

  function applyTheme(theme) {
    const dark = theme === 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const button = $('theme-toggle');
    button.setAttribute('aria-pressed', String(dark));
    button.setAttribute('aria-label', dark ? '切换到浅色模式' : '切换到深色模式');
    button.title = dark ? '切换到浅色模式' : '切换到深色模式';
    button.querySelector('.theme-label').textContent = dark ? '浅色' : '深色';
  }
  applyTheme(document.documentElement.dataset.theme);
  $('theme-toggle').addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(theme);
    try { localStorage.setItem(THEME_STORAGE, theme); }
    catch (_) { notify('模式已切换，浏览器未能保存这次偏好。'); }
  });
  window.addEventListener('storage', e => {
    if (e.key === THEME_STORAGE) applyTheme(e.newValue === 'dark' ? 'dark' : 'light');
  });
  $('source-part').replaceChildren(...Object.keys(data.pageCounts).map(part => {
    const option = document.createElement('option'); option.value = part; option.textContent = data.sourceTitles[part]; return option;
  }));
  for (const body of [$('note-body'),$('revision-original-body')]) body.addEventListener('click', e => {
    const a = e.target.closest('a'); if (!a || !a.hash) return;
    const hash = decodeURIComponent(a.hash.slice(1)); const source = hash.match(/^source-(\d+)-(\d+)$/);
    if (source) { e.preventDefault(); openSource(Number(source[1]),Number(source[2])); return; }
    const id = resolveId(hash); if (id) { e.preventDefault(); navigate(id); if (hash !== id) requestAnimationFrame(() => revealHeading(document.getElementById(hash))); }
  });
  $('outline-toggle').addEventListener('click', () => {
    const nav=$('page-toc'); nav.hidden=!nav.hidden; $('outline-toggle').setAttribute('aria-expanded',String(!nav.hidden));
  });
  $('revision-original').addEventListener('toggle', () => {
    if($('revision-original').open && !$('revision-original-body').childNodes.length) renderMarkdown($('revision-original-body'),originals.get(current).markdown,current+'-original');
  });
  makeNav();
  const initialId = resolveId(location.hash.slice(1));
  renderNote(originals.has(initialId) ? initialId : data.homeSection || data.sections[0].id);
  if (location.hash.includes('-h')) requestAnimationFrame(() => revealHeading(document.getElementById(location.hash.slice(1))));
  $('menu-toggle').addEventListener('click', () => setMenu(!$('sidebar').classList.contains('open')));
  $('sidebar-scrim').addEventListener('click', () => setMenu(false));
  $('collapse-all').addEventListener('click', () => { for (const d of $('chapter-nav').querySelectorAll('details')) d.open = false; });
  $('search').addEventListener('input', searchNotes);
  document.querySelector('.brand').addEventListener('click', e => { e.preventDefault(); navigate(data.homeSection || data.sections[0].id); });
  $('source-open').addEventListener('click', () => { const n=note(current); const ref = n.sources[0] || data.sections.find(s=>s.group===n.group && s.sources.length)?.sources[0]; openSource(ref?.part || 1, ref?.from || 1); });
  $('source-part').addEventListener('change', () => { sourcePart = Number($('source-part').value); sourcePage = 1; updateSource(); });
  $('source-page').addEventListener('change', () => { sourcePage = Number($('source-page').value); updateSource(); });
  $('source-prev').addEventListener('click', () => { sourcePage--; updateSource(); });
  $('source-next').addEventListener('click', () => { sourcePage++; updateSource(); });
  $('source-zoom').addEventListener('click', () => { const zoomed = document.querySelector('.source-image-wrap').classList.toggle('zoomed'); $('source-zoom').textContent = zoomed ? '适应页面' : '放大'; });
  for (const b of document.querySelectorAll('.close-dialog')) b.addEventListener('click', () => b.closest('dialog').close());
  $('backup-open').addEventListener('click', () => {
    if (unsaved()) { notify('请先保存当前修改，再导出备份。'); return; }
    $('backup-dialog').showModal();
  });
  $('export-md').addEventListener('click', () => { download('大学物理B1笔记-编辑版.md', markdownExport(), 'text/markdown;charset=utf-8'); notify('已导出全部正文。图片请与 assets 文件夹一起保留。'); });
  $('export-json').addEventListener('click', () => { download('大学物理B1笔记-备份.json', JSON.stringify(exportBackup(),null,2), 'application/json;charset=utf-8'); notify('已导出备份。'); });
  $('import-open').addEventListener('click', () => $('import-file').click());
  $('import-file').addEventListener('change', async () => {
    const file = $('import-file').files[0]; if (!file) return;
    try {
      if (file.size > 15 * 1024 * 1024) throw Error('备份文件过大。');
      const backup = JSON.parse(await file.text());
      if (backup.schema !== 'physics-b1/midterm-v1' || !Array.isArray(backup.notes) || !backup.notes.length) throw Error('不是本课程的笔记备份格式。');
      const ids = new Set(); const candidate = { ...changes };
      for (const n of backup.notes) {
        if (!originals.has(n.id) || ids.has(n.id) || !validChange(n)) throw Error('备份条目无效或重复。');
        ids.add(n.id); candidate[n.id] = { title: n.title, markdown: n.markdown, updatedAt: new Date().toISOString(), baseRevision: typeof n.baseRevision==='string' ? n.baseRevision : '' };
      }
      if (!confirm(`导入将替换当前 ${ids.size} 个条目的正文。建议先下载现有备份。继续导入？`)) return;
      const saved = persist(candidate); changes = candidate;
      volatileNotes.clear(); if (!saved) Object.keys(candidate).forEach(id => volatileNotes.add(id));
      makeNav(); renderNote(current); $('backup-dialog').close();
      notify(saved ? '备份已导入并保存在当前浏览器。' : '备份已载入，但浏览器保存失败。请导出保留，关闭后可能丢失。');
    } catch (error) { notify('无法导入：' + error.message); }
    finally { $('import-file').value = ''; }
  });
  $('edit-open').addEventListener('click', () => {
    const n = note(current); editing = true;
    $('edit-title').value = n.title; $('edit-text').value = n.markdown;
    $('reading-view').hidden = true; $('editor-view').hidden = false; document.querySelector('.outline').hidden = true;
    $('search').disabled = true; $('edit-preview').hidden = true; $('edit-text').hidden = false; $('preview-toggle').textContent = '预览';
    window.scrollTo({ top: 0, behavior: 'instant' }); $('edit-text').focus();
  });
  $('edit-save').addEventListener('click', () => {
    const title = $('edit-title').value.trim(), markdown = $('edit-text').value;
    if (!validChange({ title, markdown })) { notify('标题不能为空，正文请保持在 30 万字以内。'); return; }
    const candidate = { ...changes, [current]: { title, markdown, updatedAt: new Date().toISOString(), baseRevision: originals.get(current).revision } };
    const saved = persist(candidate); changes = candidate;
    if (saved) volatileNotes.clear(); else volatileNotes.add(current);
    endEditor(); renderNote(current);
    notify(saved ? '修改已保存到当前浏览器。需要保留到文件夹时请导出。' : '浏览器保存失败，修改仅保留在本次打开中。请立即导出备份。');
  });
  $('edit-cancel').addEventListener('click', () => { if (leaveEditor()) renderNote(current); });
  $('preview-toggle').addEventListener('click', () => {
    const show = $('edit-preview').hidden;
    if (show) renderMarkdown($('edit-preview'), $('edit-text').value, current + '-preview');
    $('edit-preview').hidden = !show; $('edit-text').hidden = show; $('preview-toggle').textContent = show ? '继续编辑' : '预览';
  });
  for (const b of document.querySelectorAll('[data-format]')) b.addEventListener('click', () => {
    const input = $('edit-text'); if (input.hidden) { $('preview-toggle').click(); }
    const begin = input.selectionStart, end = input.selectionEnd, selected = input.value.slice(begin, end);
    const formats = { heading: '\n### ' + (selected || '小标题') + '\n', bold: '**' + (selected || '重点文字') + '**', list: '\n- ' + (selected || '列表内容') + '\n', quote: '\n> ' + (selected || '重点结论') + '\n' };
    input.setRangeText(formats[b.dataset.format], begin, end, 'select'); input.focus();
  });
  // CSS alone does not reveal closed <details> contents in Chromium print.
  let printDetails = [];
  window.addEventListener('beforeprint', () => {
    if (printDetails.length) return;
    printDetails = Array.from($('note-body').querySelectorAll('details')).map(el => ({el, open:el.open}));
    for (const {el} of printDetails) el.open = true;
  });
  window.addEventListener('afterprint', () => {
    for (const {el,open} of printDetails) el.open = open;
    printDetails = [];
  });
  $('print-note').addEventListener('click', () => window.print());
  window.addEventListener('beforeunload', e => { if (unsaved() || volatileNotes.size) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('hashchange', () => {
    const id = location.hash ? resolveId(location.hash.slice(1)) : data.homeSection || data.sections[0].id;
    if (originals.has(id) && id !== current) {
      if (editing && !leaveEditor()) { history.replaceState(null, '', '#' + current); return; }
      navigate(id, false);
    }
  });
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !editing) { e.preventDefault(); $('search').focus(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && editing) { e.preventDefault(); $('edit-save').click(); }
    if (e.key === 'Escape') setMenu(false);
    if ($('source-dialog').open && !['INPUT','SELECT','TEXTAREA'].includes(document.activeElement.tagName)) {
      if (e.key === 'ArrowRight') { e.preventDefault(); if (sourcePage < data.pageCounts[sourcePart]) { sourcePage++; updateSource(); } }
      if (e.key === 'ArrowLeft') { e.preventDefault(); if (sourcePage > 1) { sourcePage--; updateSource(); } }
    }
  });
})();
