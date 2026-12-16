// Load the new view progressively; the original login and editor work on their own.
(() => {
  'use strict';
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = new URL('writing-classroom.css?v=20261216-2', document.currentScript.src).href;
  css.addEventListener('load', mount, {once:true});
  document.head.append(css);

  function mount() {
    if (typeof selectProblem !== 'function' || typeof isProfileReady !== 'function') return;
    const main = document.querySelector('main');
    const layout = main.querySelector('.writing-main-layout');
    const heading = main.querySelector('header h1');
    const toolbar = el('profile-edit').parentElement;
    const nav = document.createElement('nav');
    const board = document.createElement('section');
    const review = document.createElement('dialog');
    const esc = value => escapeHtml(String(value ?? ''));
    const icon = name => `<i aria-hidden="true" class="fa-solid fa-${name}"></i>`;
    const pageDate = new Intl.DateTimeFormat('ja-JP', {timeZone:'Asia/Tokyo',month:'long',day:'numeric',weekday:'short'});
    const ranks = ['F','C','B',"A'",'A'];
    const points = [0,1,1.5,2,2];
    const seasons = [[4,'0039 以降'],[3,'0023〜0038'],[2,'0001〜0022'],[0,'']];
    const openSeasons = new Set();
    const mode = () => main.dataset.wfView;
    const currentOwner = () => isProfileReady() && !profileEditing && savedProfileUserId === userId() ? userId() : '';
    const inSync = () => owner && owner === currentOwner() && syncedUserId === owner;
    let owner = '', page = 'board', after = false, filter = 'all', query = '', sort = 'new';
    let tasks = [], lesson = '', lessonDay = '', focusButton = null, reviewKey = null;
    const preferences = () => 'writing-classroom-sort:' + owner;
    const isBoard = () => mode() === 'board' || mode() === 'history';
    const save = el('save-profile-btn');
    const originalSave = save.textContent;
    nav.id = 'wf-nav';
    nav.setAttribute('aria-label', '記述問題の表示');
    nav.innerHTML = `
      <button type="button" data-view="board">${icon('list-check')} 課題</button>
      <button type="button" data-view="history">${icon('clock-rotate-left')} 履歴</button>
      <button type="button" data-view="classic">前バージョンで表示</button>
      <button type="button" data-view="return">新版で表示</button>`;
    heading.parentElement.classList.add('wf-heading');
    heading.after(nav);
    toolbar.classList.add('wf-toolbar');
    const themePicker = el('theme-picker');
    const update = themePicker.parentElement;
    update.classList.add('wf-update');
    el('theme-btn').title = '配色を変更';
    el('theme-btn').setAttribute('aria-controls','theme-menu');
    // An older cached page can still load this shared script.
    const whiteOption = el('theme-white');
    if (whiteOption) {
      whiteOption.hidden = false;
      if (currentThemeMode() === 'modeWhite') applyTheme('modeWhite');
    }
    const settings = document.createElement('button');
    settings.type = 'button';
    settings.className = 'chip wf-tools';
    settings.innerHTML = icon('sliders')+' 表示設定';
    settings.setAttribute('aria-expanded','false');
    settings.onclick = () => settings.setAttribute('aria-expanded', String(toolbar.classList.toggle('wf-expanded')));
    toolbar.append(settings);
    el('user-number').inputMode = 'numeric';
    const groups = document.createElement('datalist');
    groups.id = 'wf-groups';
    groups.innerHTML = '<option value="菊"></option><option value="桜"></option>';
    main.append(groups);
    function classChoices() {
      if (userSchoolCode()==='M2') el('user-class').setAttribute('list',groups.id);
      else el('user-class').removeAttribute('list');
    }
    classChoices();
    for (const key of ['user-stage','user-grade']) el(key).addEventListener('change',classChoices);
    const back = document.createElement('button');
    back.id = 'wf-back';
    back.type = 'button';
    back.textContent = '← 課題に戻る';
    back.onclick = () => navigate('board');
    layout.before(back);
    for (const [field,label] of Object.entries({stage:'校種',grade:'学年',class:'クラス',number:'番号',name:'名前'})) {
      const input = el('user-' + field);
      input.setAttribute('aria-label',label);
      if (input.tagName === 'INPUT') input.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
          e.preventDefault();
          if (!e.repeat) save.click();
        }
      });
    }
    board.id = 'wf-board';
    board.hidden = true;
    board.setAttribute('aria-label','問題一覧');
    board.innerHTML = `
      <div class="wf-title">
        <div><h2 id="wf-title"></h2><time id="wf-date"></time></div>
        <form id="wf-number-form" novalidate>
          <label for="wf-number">問題番号</label>
          <input id="wf-number" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="go" placeholder="例 38" aria-describedby="wf-error">
          <button>開く ${icon('arrow-right')}</button>
        </form>
        <div id="wf-period" role="group" aria-label="課題の表示">
          <button data-period="class">授業中</button><button data-period="home">放課後</button>
        </div>
      </div>
      <p id="wf-error" role="status"></p>
      <div id="wf-feature"></div>
      <div class="wf-filters">
        <div id="wf-filter" role="group" aria-label="絞り込み"></div>
        <div class="wf-options">
          <input type="search" id="wf-search" aria-label="番号や言葉で検索" placeholder="番号・キーワード">
          <select id="wf-sort" aria-label="並び順">
            <option value="new">新しい順</option><option value="unfinished">未完了優先</option>
            <option value="review">復習優先</option><option value="old">古い順</option>
          </select>
          <label class="wf-motion"><input type="checkbox" id="wf-still">動きを止める</label>
        </div>
      </div>
      <div id="wf-sets"></div>`;
    layout.after(board);
    review.id = 'wf-review';
    review.setAttribute('aria-labelledby','wf-review-title');
    main.append(review);

    // Share one control between the editor and the review without rebuilding the answer or feedback.
    const resultHead = document.createElement('div');
    resultHead.className = 'wf-result-head';
    resultHead.innerHTML = '<h2>フィードバック</h2>';
    el('feedback-panel').prepend(resultHead);
    const reader = document.createElement('div');
    reader.className = 'wf-reader';
    reader.setAttribute('role','group');
    reader.setAttribute('aria-label','回答とフィードバックの文字サイズ');
    reader.innerHTML = `
      <span>文字サイズ</span>
      <button type="button" aria-label="文字を小さく" title="文字を小さく">−</button>
      <output aria-live="polite"></output>
      <button type="button" aria-label="文字を大きく" title="文字を大きく">+</button>`;
    resultHead.append(reader);
    const [smaller,larger] = reader.querySelectorAll('button');
    const sizeKey = 'writing-result-font-size';
    const baseSizes = {small:16,standard:20,large:22,xlarge:26};
    const storedSize = Number(preferenceStorage.getItem(sizeKey));
    const baseSize = () => baseSizes[document.querySelector('#font-size-control .active')?.dataset.fontSize] || 20;
    let readingSize = Number.isInteger(storedSize) && storedSize%2===0 && storedSize>=16 && storedSize<=28 ? storedSize : baseSize();
    function refreshSize() {
      main.style.setProperty('--wf-reading',readingSize+'px');
      reader.querySelector('output').textContent = readingSize+'px';
      smaller.disabled = readingSize<=16;
      larger.disabled = readingSize>=28;
    }
    function stepSize(delta) {
      readingSize = Math.min(28,Math.max(16,readingSize+delta));
      preferenceStorage.setItem(sizeKey,String(readingSize));
      refreshSize();
    }
    smaller.onclick = () => stepSize(-2);
    larger.onclick = () => stepSize(2);
    el('font-size-control').addEventListener('click',e => {
      if (!e.target.closest('[data-font-size]')) return;
      preferenceStorage.removeItem(sizeKey);
      readingSize = baseSize();
      refreshSize();
    });
    refreshSize();

    function resetNotice() {
      el('wf-error').textContent = '';
      el('wf-number').removeAttribute('aria-invalid');
    }
    function notice(text) {
      el('wf-error').textContent = text;
    }
    function clearReview() {
      reviewKey = null;
      if (review.open) review.close();
      if (reader.parentNode !== resultHead) resultHead.append(reader);
      review.replaceChildren();
    }
    function display(view) {
      if (view !== 'classic' && !owner) view = 'login';
      if (view !== 'classic') page = view;
      clearReview();
      main.dataset.wfView = view;
      save.textContent = view === 'classic' ? originalSave : 'ログイン（SAVE）';
      board.hidden = !isBoard();
      const themeHost = view === 'login' ? nav : update;
      if (themePicker.parentElement !== themeHost) themeHost.append(themePicker);
      for (const button of nav.querySelectorAll('button[data-view]')) {
        const to = button.dataset.view;
        button.hidden = view === 'classic' ? to !== 'return' : to === 'return' || (!owner && to !== 'classic');
        if (to === view) button.setAttribute('aria-current','page');
        else button.removeAttribute('aria-current');
      }
      if (isBoard()) render();
    }
    function profileChanged() {
      const next = currentOwner();
      if (next === owner && mode()) return;
      owner = next;
      query = lesson = lessonDay = '';
      focusButton = null;
      after = false;
      filter = 'all';
      openSeasons.clear();
      [4,3,0].forEach(n => openSeasons.add(n));
      sort = preferenceStorage.getItem(preferences()) || 'new';
      if (!['new','unfinished','review','old'].includes(sort)) sort = 'new';
      el('wf-sort').value = sort;
      el('wf-still').checked = preferenceStorage.getItem('writing-classroom-still') === '1';
      board.classList.toggle('wf-still',el('wf-still').checked);
      el('wf-number').value = el('wf-search').value = '';
      tasks = [];
      for (const id of ['wf-feature','wf-filter','wf-sets']) el(id).replaceChildren();
      resetNotice();
      display(owner ? 'board' : 'login');
    }

    const timestamp = row => Number(row?.submittedAtMs) || (row ? historyTimeValue(row) : 0);
    const dateText = row => {
      const raw = String(row?.date || '');
      const match = raw.match(/^(?:\d{4}[-/])?(\d{1,2})[-/](\d{1,2})(?:\D|$)/);
      if (match) return `${+match[1]}/${+match[2]}`;
      return timestamp(row) ? new Date(timestamp(row)).toLocaleDateString('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric'}) : '';
    };
    function draftLength(pid,latest) {
      try {
        const key = draftStorageKey(pid);
        if (!key) return 0;
        const text = key === activeDraft?.key ? el('answer').value : parseAnswerDraft(localStorage.getItem(key))?.text;
        return text?.trim() && text !== latest?.answer ? text.length : 0;
      } catch { return 0; }
    }
    function collect() {
      const known = inSync();
      const history = new Map();
      if (known) {
        for (const row of writingHistory) {
          if (!history.has(row.problemId)) history.set(row.problemId,[]);
          history.get(row.problemId).push(row);
        }
      }
      let pending;
      try { pending = readPendingFeedback(); } catch { /* Recovery is handled by the original editor. */ }
      const today = pageDate.format(new Date());
      if (lessonDay !== today) { lessonDay = today; lesson = ''; }
      // Use the same grade boundary as the library. A row index is never a submission ID.
      return gradeFilteredProblems().map((p,index) => {
        const pid = p.problemId, number = problemNumber(p,index);
        const n = Number(number);
        const season = !Number.isInteger(n) || n < 1 ? 0 : n >= 39 ? 4 : n >= 23 ? 3 : 2;
        const rows = (history.get(pid) || []).sort((a,b) => timestamp(b)-timestamp(a));
        const latest = rows[0];
        const rank = rows.reduce((v,row) => Math.max(v,ranks.indexOf(normalizeEvaluationLabel(row.evaluation))),
          known ? ranks.indexOf(normalizeEvaluationLabel(p.bestEvaluation)) : -1);
        const unknown = !known || !!p.personalStateUnknown;
        const count = Math.max(rows.length, unknown ? 0 : Number(p.attemptCount)||0, rank >= 0 ? 1 : 0);
        const waiting = pending?.problemId === pid;
        const todo = !unknown && !waiting && (!count || rank === 0);
        const draft = draftLength(pid,latest);
        const assigned = !!p.featured || pid === lesson;
        return {p,pid,index,number,n,season,rows,latest,rank,count,unknown,waiting,todo,draft,assigned,
          title:problemTitle(p),subject:problemSubject(p),unit:problemUnit(p)};
      });
    }

    function art(t) {
      const patterns = [/台風/,/梅雨|停滞前線/,/雲のでき|水滴/,/季節風|風向/,/大気の循環|偏西風/,/前線/,/結露|飽和水蒸気/,/気象観測/,/天気図/,/積乱雲|雷/,/気圧/,/湿度/];
      const pos = patterns.findIndex(re => re.test(t.title));
      if (pos < 0) return `<span class="wf-art wf-glyph" aria-hidden="true">${icon('book-open')}</span>`;
      return `<span class="wf-art" aria-hidden="true" style="background-position:${[1.3,33.65,65.8,98][pos%4]}% ${[4.1,50.3,97.4][Math.floor(pos/4)]}%"></span>`;
    }
    function stars(rank) {
      return rank < 0 ? '' : `<span class="wf-stars" aria-hidden="true">${'★'.repeat(rank+1)}</span>`;
    }
    function summary(t) {
      if (t.waiting) return '提出を確認中';
      if (t.draft) return `${t.count ? '書き直し中' : '書きかけ'}　${t.draft} / ${Number(t.p.maxChars)}字`;
      if (t.unknown) return '履歴未取得';
      if (!t.count) return `未着手　${Number(t.p.maxChars)}字まで`;
      const date = dateText(t.latest);
      return `${date ? date+' ・ ' : ''}${t.count}回提出`;
    }
    function featured() {
      const candidates = after ? tasks.filter(t => t.todo && t.assigned) : tasks.filter(t => t.assigned);
      const t = candidates.find(t => t.pid === lesson) || (candidates.length === 1 && candidates[0]);
      if (!t) {
        if (after && !candidates.length && !inSync()) return '';
        if (after && !candidates.length) return '<p class="wf-line">指定された課題に未完了のものはありません。</p>';
        return candidates.length ? `<div class="wf-shortcuts">${candidates.map(item =>
          `<button data-open="${item.index}">${esc(item.number)}　${esc(item.title)}</button>`).join('')}</div>` : '';
      }
      const action = t.waiting ? '提出状況を見る' : t.count ? '結果を見る' : t.draft ? '続きから書く' : '書き始める';
      return `<button class="wf-pinned" data-open="${t.index}">${art(t)}<b>${esc(t.number)}</b>
        <span><strong>${esc(t.title)}</strong><small>${esc(summary(t))}</small></span>
        <span class="wf-primary">${action} ${icon('arrow-right')}</span></button>`;
    }
    function tile(t) {
      const grade = ranks[t.rank] || '';
      const message = ['再挑戦','見直そう','あと一歩','よくできました','すばらしい！'][t.rank] || '';
      const label = t.waiting ? '確認中' : t.assigned ? (after && t.todo ? '宿題' : '今日') : '';
      const name = t.unknown || t.waiting ? -1 : t.rank;
      return `<button type="button" data-open="${t.index}" class="wf-tile wf-r${name}${t.todo?' wf-todo':''}" style="--wf-delay:-${t.index*1.79%12}s">
        <span class="wf-num">${esc(t.number)} ${label?`<small>${label}</small>`:''}</span>${art(t)}
        <strong>${esc(t.title)}</strong>
        ${mode()==='history' ? `<span class="wf-question">${esc(t.p.prompt)}</span>`:''}
        ${name>=0?`<span class="wf-rank"><b aria-label="最高評価 ${grade}">${grade}</b>${stars(name)}<small>${message}</small></span>`:''}
        <span class="wf-trail">${icon(t.draft ? 'pen' : t.waiting ? 'clock' : t.count ? 'clock-rotate-left' : 'circle')} ${esc(summary(t))}</span>
      </button>`;
    }
    function group(n,range,items,visible) {
      const done = items.filter(t => t.count).length, passed = items.filter(t => t.rank >= 3).length;
      const score = items.reduce((v,t) => v+(points[t.rank] || 0),0);
      const max = items.length * 2, pct = Math.round(1000 * score / max) / 10;
      const known = items.every(t => !t.unknown);
      const open = openSeasons.has(n) || el('wf-search').value.trim() || filter !== 'all';
      const marked = n===3 && userSchoolCode()==='M2';
      return `<section class="wf-season">
        <h3><button data-season="${n}" aria-expanded="${!!open}" aria-controls="wf-set-${n}">
          <span class="wf-season-name">${icon('chevron-down')} ${n ? 'SEASON '+n : 'その他'} <small>${range}</small>
            ${marked?'<em>成績対象</em>':''}</span>
          <span class="wf-metrics">${known?`<span>提出 ${done}/${items.length}</span><span>A・A' ${passed}問</span>
            <span>${score} / ${max} 点</span><meter value="${score}" max="${max}"></meter><b>${pct}%</b>`:'履歴未取得'}</span>
        </button></h3>
        <div id="wf-set-${n}" class="wf-grid" ${open?'':'hidden'}>${visible.map(tile).join('')}</div></section>`;
    }

    const filters = [
      ['all','すべて',() => true],['todo','未完了',t => t.todo],
      ['draft','書きかけ',t => t.draft],['done','提出済み',t => t.count]
    ];
    function filtered(t) {
      if (mode() === 'history' && !t.count) return false;
      if (mode() !== 'history' && !filters.find(f => f[0] === filter)[2](t)) return false;
      return !query || [t.number,t.title,t.subject,t.unit,t.p.prompt].some(str =>
        String(str || '').normalize('NFKC').toLowerCase().includes(query));
    }
    function compare(a,b) {
      const priority = t => {
        if (sort === 'unfinished') return t.todo ? 0 : 1;
        if (sort === 'review') return t.rank >= 0 ? t.rank : 5;
        return 0;
      };
      const newest = (mode()==='history' ? timestamp(b.latest)-timestamp(a.latest) : 0) ||
        b.n - a.n || b.p.order - a.p.order || a.index - b.index;
      return priority(a)-priority(b) || (sort === 'old' ? -newest : newest);
    }
    function list() {
      const history = mode() === 'history';
      const shown = tasks.filter(filtered).sort(compare);
      let content;
      if (!shown.length) {
        const message = !tasks.length ? el('reading-status').textContent || '問題を読み込んでいます。' :
          !inSync() && (history || filter !== 'all') ? '履歴はまだ取得できていません。' :
          query ? '該当する問題はありません。' :
          history || filter==='done' ? 'まだ提出した問題はありません。' :
          filter==='draft' ? '書きかけの回答はありません。' : '未完了の問題はありません。';
        content = `<p class="wf-line">${esc(message)}</p>`;
      } else if (history) {
        content = `<div class="wf-grid wf-history">${shown.map(tile).join('')}</div>`;
      } else {
        content = seasons.map(([n,range]) => {
          const visible = shown.filter(t => t.season === n);
          return visible.length ? group(n,range,tasks.filter(t => t.season===n),visible) : '';
        }).join('');
      }
      el('wf-sets').innerHTML = content;
    }
    function render() {
      if (!isBoard() || !owner || currentOwner() !== owner) return;
      tasks = collect();
      const history = mode() === 'history';
      el('wf-title').textContent = history ? '取り組み履歴' : after ? '放課後の課題' : '今日の課題';
      el('wf-date').textContent = pageDate.format(new Date());
      el('wf-period').hidden = history;
      el('wf-number-form').hidden = history || after;
      for (const b of el('wf-period').children) b.setAttribute('aria-pressed',String((b.dataset.period === 'home')===after));
      el('wf-feature').innerHTML = history ? '' : featured();
      el('wf-filter').innerHTML = history ? '<button data-back>課題に戻る</button>' :
        filters.map(([key,label,test]) => `<button data-filter="${key}" aria-pressed="${filter===key}">${label} <b>${!inSync() && ['todo','done'].includes(key) ? '…' : tasks.filter(test).length}</b></button>`).join('');
      list();
    }

    function showEditor(t) {
      if (currentOwner() !== owner || !owner || selectedProblem?.problemId !== t.pid ||
          activeDraft?.key !== draftStorageKey(t.pid)) return;
      display('editor');
      back.scrollIntoView({block:'start'});
      const heading = el('selected-unit');
      heading.tabIndex = -1;
      heading.focus({preventScroll:true});
    }
    function validTarget(t) {
      return owner && owner === currentOwner() && gradeFilteredProblems().includes(t.p) && t.p.problemId === t.pid;
    }
    async function open(t,button,viaNumber=false) {
      resetNotice();
      if (!t || !validTarget(t)) return notice('問題一覧を更新中です。更新後に番号を確認してください。');
      if (feedbackSubmitting) return notice('提出を確認しています。回答はそのままです。');
      const viewing = mode();
      const own = owner;
      focusButton = button;
      selectProblem(t.pid);
      if (selectedProblem?.problemId !== t.pid || activeDraft?.key !== draftStorageKey(t.pid)) {
        notice('下書きを保存できないため、問題を切り替えていません。');
        return;
      }
      if (viaNumber) {
        lesson = t.pid;
        lessonDay = pageDate.format(new Date());
        el('wf-number').value = '';
        openSeasons.add(t.season);
        render();
      }
      if (!t.count || t.waiting || t.unknown) return showEditor(t);
      if (t.rows.length) return showResult(t,t.rows,0);
      // selectProblem already requested a read-only lookup when the recent history missed this ID.
      const read = olderFeedbackRead;
      if (!read || read.owner !== own || read.history !== writingHistory) return showEditor(t);
      const token = {pid:t.pid, owner:own};
      reviewKey = token;
      const current = () => reviewKey === token && inSync() && owner===own && mode()===viewing &&
        selectedProblem?.problemId===t.pid && read.history===writingHistory && feedbackRevision===read.revision && !feedbackSubmitting;
      notice('保存済みのフィードバックを読み込んでいます。');
      try {
        const response = await read.promise;
        if (!current()) return;
        const item = response.success && response.userId===own && response.historyComplete===true &&
          response.historySelection==='latest' && Array.isArray(response.history) && response.history.find(r => r.problemId===t.pid);
        resetNotice();
        if (item) return showResult(t,[item],0);
        showEditor(t);
      } catch {
        if (current()) {
          resetNotice();
          showEditor(t);
        }
      }
    }

    function showResult(t,rows,index) {
      const item = rows[index];
      if (!item || item.problemId!==t.pid || !inSync() || !validTarget(t) || selectedProblem?.problemId!==t.pid) {
        clearReview();
        return;
      }
      reviewKey = {pid:t.pid, owner, rows, t, history:writingHistory};
      const impression = isImpressionTask(item.assignmentType || t.p.assignmentType);
      const grade = normalizeEvaluationLabel(item.evaluation);
      const attemptLabel = i => `${Math.max(1,t.count-i)}回目`;
      const choices = rows.map((row,i) =>
        `<button data-attempt="${i}" aria-pressed="${i===index}">${attemptLabel(i)} ${esc(dateText(row))} ${impression?'':esc(normalizeEvaluationLabel(row.evaluation))}</button>`).reverse().join('');
      const canRetry = t.p.attemptsUnlimited || !Number(t.p.maxAttempts) || Number(t.p.attemptsRemaining)>0;
      const f = completeFeedbackForDisplay({...item});
      const section = (label,text,cls='') => text ? `<section class="${cls}"><h3>${label}</h3><p class="tex-content">${esc(text)}</p></section>` : '';
      const criteria = Array.isArray(f.criteria) ? f.criteria.filter(c => c && c.label).map(c =>
        `<dt>${esc(c.status)} ${esc(c.label)}</dt><dd class="tex-content">${esc(c.comment)}</dd>`).join('') : '';
      review.innerHTML = `
        <div class="wf-review-top">
          <h2 id="wf-review-title">${esc(t.number)}　${esc(t.title)}</h2>
          <div class="wf-attempts">${choices}</div>
          <button data-rewrite class="wf-primary">${canRetry ? (t.draft ? '続きを書く' : 'もう一度書く') : '回答画面へ'}</button>
          <button data-dismiss aria-label="閉じる" title="閉じる" autofocus>×</button>
        </div>
        <div class="wf-review-content">
          <div tabindex="0" class="wf-mine">
            ${section('自分の回答　'+attemptLabel(index),item.answer || '回答本文がありません。','wf-original')}
            ${section('問題',item.prompt || t.p.prompt)}
            ${!impression && criteria ? `<section><h3>理解の整理</h3><dl>${criteria}</dl></section>` : ''}
          </div>
          <div tabindex="0" class="wf-verdict">
            <h2>フィードバック ${impression?'':`<span class="wf-grade"><b>${esc(grade)}</b> ${stars(ranks.indexOf(grade))}</span>`}</h2>
            <p class="tex-content">${esc(f.overall)}</p>
            ${section('良い点',f.good)}${section('直すと良い点',f.improve)}
            ${section('書くときのポイント',f.next)}${section('重要ポイント',f.keyPoint)}
          </div>
          <div tabindex="0" class="wf-examples">
            ${impression ? '' : section('添削後の解答例',f.revisedAnswer,'no-copy')+section('模範解答（別の書き方）',f.modelAnswer,'no-copy')}
            ${section('理科の補足',f.scienceNote)}
            ${section('今回覚えること',String(f.remember || '').split(/[／/]/).join('\n'))}
          </div>
        </div>`;
      review.querySelector('.wf-attempts').after(reader);
      if (typeof renderTexIn === 'function') renderTexIn(review);
      if (!review.open) review.showModal();
      if (rows.length>1) review.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
    }
    review.addEventListener('click',e => {
      const button = e.target.closest('button');
      const result = reviewKey;
      if (e.target===review || button?.hasAttribute('data-dismiss')) return clearReview();
      if (!button || !result?.rows) return;
      if (!inSync() || owner!==result.owner || selectedProblem?.problemId!==result.pid) return clearReview();
      if (button.hasAttribute('data-rewrite')) showEditor(result.t);
      else if ('attempt' in button.dataset) showResult(result.t,result.rows,Number(button.dataset.attempt));
    });
    review.addEventListener('cancel',() => { reviewKey=null; });
    review.addEventListener('close',() => {
      if (!review.open) {
        clearReview();
        if (isBoard()) focusButton?.focus({preventScroll:true});
      }
    });

    function navigate(view) {
      if (view === 'return') view = page==='editor' && selectedProblem ? 'editor' : 'board';
      if (view !== 'classic' && feedbackSubmitting && !isBoard()) {
        showMessage('提出結果を確認しています。結果が表示されてから課題を切り替えてください。','working');
        return;
      }
      if (currentOwner() !== owner) return profileChanged();
      if (view !== 'classic' && view !== 'editor') {
        query = el('wf-search').value = '';
        filter = 'all';
      }
      resetNotice();
      display(view);
      window.scrollTo(0,0);
    }
    nav.addEventListener('click',e => {
      const b = e.target.closest('button[data-view]');
      if (b) navigate(b.dataset.view);
    });
    board.addEventListener('click',e => {
      const b = e.target.closest('button');
      if (!b) return;
      const data = b.dataset;
      if ('open' in data) void open(tasks[Number(data.open)],b);
      if ('back' in data) navigate('board');
      if ('period' in data) {
        after = data.period==='home';
        filter = 'all';
        resetNotice();
        render();
      }
      if ('filter' in data) {
        filter = data.filter;
        render();
        el('wf-filter').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
      }
      if ('season' in data) {
        const n = Number(data.season);
        const grid = el('wf-set-'+n);
        grid.hidden = !grid.hidden;
        b.setAttribute('aria-expanded',String(!grid.hidden));
        if (grid.hidden) openSeasons.delete(n);
        else openSeasons.add(n);
      }
    });
    el('wf-number').addEventListener('input',resetNotice);
    el('wf-number-form').addEventListener('submit',e => {
      e.preventDefault();
      if (!isBoard() || !owner || currentOwner()!==owner) return;
      const input = el('wf-number');
      const raw = input.value.trim().replace(/[０-９]/g,c=>String(c.charCodeAt(0)-0xff10));
      const valid = /^[0-9]{1,4}$/.test(raw) && Number(raw)>0;
      const matches = valid ? tasks.filter(t=>t.n===Number(raw)) : [];
      if (matches.length===1) return void open(matches[0],input,true);
      input.setAttribute('aria-invalid','true');
      if (!valid) notice('問題番号は1〜4桁の数字で入力してください。');
      else if (!tasks.length || syncSubmitting) notice('問題一覧を確認できていません。番号はそのまま残しています。');
      else if (!matches.length) notice(`問題 ${raw.padStart(4,'0')} は一覧にありません。番号を確認してください。`);
      else {
        notice('同じ番号が複数あります。問題を選んでください。');
        const choices = document.createElement('span');
        choices.className = 'wf-shortcuts';
        for (const t of matches) {
          const b = document.createElement('button');
          b.dataset.open = String(t.index);
          b.textContent = [t.subject,t.unit,t.title].filter(Boolean).join(' / ');
          choices.append(b);
        }
        el('wf-error').append(choices);
      }
      input.focus();
      input.select();
    });
    el('wf-search').addEventListener('input',e => {
      query = e.target.value.trim().normalize('NFKC').toLowerCase();
      list();
    });
    el('wf-sort').addEventListener('change',e => {
      sort = e.target.value;
      preferenceStorage.setItem(preferences(),sort);
      list();
    });
    el('wf-still').addEventListener('change',e => {
      board.classList.toggle('wf-still',e.target.checked);
      preferenceStorage.setItem('writing-classroom-still',e.target.checked?'1':'0');
    });

    // Repaint from the original client's state after profile, cache, or history changes.
    // The board never sends answers and never moves or replaces the original textarea.
    const changes = new MutationObserver(() => {
      if (owner !== currentOwner()) return profileChanged();
      if (reviewKey && (reviewKey.owner!==owner || reviewKey.pid!==selectedProblem?.problemId)) {
        clearReview();
        resetNotice();
      }
      if (isBoard()) render();
    });
    for (const id of ['profile-view','profile-edit','recover-feedback-btn']) {
      changes.observe(el(id),{attributes:true,attributeFilter:['class']});
    }
    for (const id of ['problem-list','history-list','reading-status']) changes.observe(el(id),{childList:true});
    document.addEventListener('visibilitychange',() => {
      if (!document.hidden && isBoard()) render();
    });
    const alreadyWorking = selectedProblem && owner !== currentOwner() && !!currentOwner();
    profileChanged();
    if (alreadyWorking) display('editor');
  }
})();
