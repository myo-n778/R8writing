// Load the new view progressively; the original login and editor work on their own.
(() => {
  'use strict';
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = new URL('writing-classroom.css?v=20261216-3', document.currentScript.src).href;
  css.addEventListener('load', mount, {once:true});
  document.head.append(css);

  // The numbers are fixed sprite cells, not question IDs. More specific topics match first.
  // 0–59: writing-science.svg (10 x 6); 60–71: the original weather artwork (4 x 3).
  const artRules = [
    [2, '放射線', /放射線|放射能|放射性|被ばく|被曝|半減期|(?:x|エックス|α|β|γ)線|ガンマ線|レントゲン|核分裂|核融合|原子力|原子核崩壊/i],
    [1, '陰極線', /陰極線|クルックス管|真空放電|電子線|放電と電子|電子と放電|電子ビーム/i],
    [3, '電流計・電圧計', /電流計|電圧計|検流計|マルチメータ|テスター|電流と電圧の測定|実験・測定|有効数字/i],
    [4, '電気抵抗', /オーム|電気抵抗|抵抗器|合成抵抗|抵抗率|抵抗の接続|抵抗値|非直線抵抗|抵抗と/i],
    [0, '静電気', /静電|帯電|電荷|はく検電器|箔検電器|摩擦電気|クーロン|電場|電界|電位|コンデンサ|電気容量|ミリカン|帯電体|比電荷/i],
    [6, '磁界・電磁誘導', /磁石|磁力|磁界|磁場|電磁誘導|ローレンツ|誘導電流|モータ|発電機|コイル|フレミング|交流発電|ファラデー|レンツの|自己誘導|相互誘導|誘導起電力|ソレノイド|荷電粒子/i],
    [7, '電池・電力', /電池|発電|電力|電力量|電気エネルギー|ジュール熱|変圧器|送電|蓄電|ワット/i],
    [43, '顕微鏡', /顕微鏡|プレパラート|対物レンズ|接眼レンズ|ルーペ/i],
    [37, '蒸散', /蒸散|気孔|孔辺細胞/i],
    [36, '光合成', /光合成|葉緑体|葉緑素|光独立栄養|クロロフィル/i],
    [39, '茎・維管束', /茎|維管束|道管|導管|師管|篩管|形成層/i],
    [40, '根・根毛', /根毛|主根|側根|ひげ根|根の|^根(?:$|と)|根から/i],
    [53, '花・生殖', /生殖|受精|受粉|花粉|花の|花弁|花びら|胚珠|めしべ|おしべ|発芽|種子|胞子|発生の|胚の/i],
    [38, '植物・葉', /葉の|葉脈|子葉|双子葉|単子葉|被子植物|裸子植物|シダ|コケ|^葉$|葉と/i],
    [51, '遺伝・DNA', /遺伝|dna|rna|染色体|ゲノム|メンデル|細胞分裂|減数分裂|体細胞分裂|優性形質|顕性形質|進化/i],
    [35, '組織・器官', /階層構造|多細胞|組織と器官|器官と組織|組織の|組織から/i],
    [34, '細胞', /細胞|ミトコンドリア|液胞|原形質|核のはたらき|単細胞|微生物/i],
    [42, '小腸・吸収', /小腸|大腸|柔毛|絨毛|じゅう毛|栄養分の吸収|^吸収$/i],
    [47, '腎臓・排出', /尿|腎臓|じん臓|ぼうこう|膀胱|排出|排せつ|排泄/i],
    [41, '消化', /消化|唾液|だ液|胃液|胃の|胃と|食道|すい液|胆汁|肝臓|アミラーゼ|ペプシン|デンプン|でんぷん|栄養素/i],
    [45, '心臓', /心臓|心房|心室|肺循環|体循環|血液の循環|心拍|拍動/i],
    [44, '肺・呼吸', /呼吸|肺胞|肺の|横隔膜|気管支|酸素と二酸化炭素の流れ|肺と|ガス交換/i],
    [46, '血液', /血液|血管|血球|血しょう|血漿|血小板|動脈|静脈|ヘモグロビン|リンパ|免疫|抗体/i],
    [49, '神経', /神経|脳|せきずい|脊髄|反射弓|刺激と反応|ヒトの反射|反射のしくみ|ニューロン/i],
    [48, '感覚器官', /五感|感覚|^目の|ヒトの目|眼球|網膜|瞳孔|水晶体|耳の|鼓膜|皮膚|視覚|聴覚|嗅覚|味覚|触覚/i],
    [50, '骨・筋肉', /骨格|筋肉|関節|けんの|骨と|骨の|骨・|運動器官|運動のしくみ|脊椎動物|セキツイ動物/i],
    [52, '生態系', /生態|生物多様性|食物連鎖|食物網|分解者|生産者|消費者|自然のつり合い|物質の循環|環境保全|外来種|生物と環境|生物の分類/i],
    [60, '台風', /台風|熱帯低気圧|ハリケーン/i],
    [61, '梅雨', /梅雨|つゆ前線|停滞前線|秋雨/i],
    [69, '積乱雲・雷', /積乱雲|雷雨|雷雲|落雷|雷の|^雷$|竜巻|豪雨/i],
    [64, '大気の循環', /大気の循環|大気大循環|偏西風|貿易風|ジェット気流/i],
    [63, '季節風', /季節風|海陸風|海風|陸風|風向|風速|気団|モンスーン/i],
    [65, '前線', /前線|温帯低気圧/i],
    [66, '結露・湿度', /結露|飽和水蒸気|露点|湿度|水蒸気量|水蒸気の変化|霧の/i],
    [67, '気象観測', /気象観測|アメダス|天気の観測|乾湿計|百葉箱|気温の|降水量/i],
    [68, '天気図', /天気図|気象衛星|天気予報|天気記号/i],
    [71, '気圧配置', /気圧配置|等圧線|高気圧|低気圧|西高東低|風と気圧/i],
    [70, '大気圧', /大気圧|気圧|標高と|高度と気温/i],
    [62, '雲・雨', /雲のでき|雲の発生|雲の種類|水滴|雲と|雲が|^雲$|降雨|降雪|雨の/i],
    [54, '地震', /地震|初期微動|主要動|震源|震央|マグニチュード|震度|津波|断層|プレート|液状化|[ps]波/i],
    [55, '火山', /火山|噴火|マグマ|溶岩|火成岩|深成岩|鉱物|斑状組織|等粒状組織|火砕流/i],
    [56, '地層・化石', /地層|地質|化石|堆積|たい積|しゅう曲|褶曲|地形|風化|侵食|浸食|流水|大地|岩石|地史/i],
    [57, '月・日食', /(?:^|[^0-9])月の|月食|日食|満ち欠け|満月|新月|三日月|太陽と月|月と太陽|月面|上弦|下弦|潮汐|^月$|人工衛星|衛星の|ケプラー|宇宙速度|円軌道/i],
    [58, '天体・星', /天体|星座|惑星|恒星|銀河|天球|宇宙|太陽系|星の|金星|火星|木星|土星|黒点|天文|南中|太陽の|望遠鏡|日周運動|年周運動/i],
    [59, '地球', /地球|自転|公転|地軸|季節の変化|地磁気|温暖化|海流|水の循環/i],
    [25, '電気分解', /電気分解|電解質|電極|陽極|陰極|電解液/i],
    [26, '酸・アルカリ', /中和|酸性|塩基性|アルカリ|酸と塩基|リトマス|btb|指示薬|フェノールフタレイン|水素イオン指数|ph値|^ph|滴定/i],
    [20, 'イオン', /イオン|電離|電気泳動/i],
    [22, '発熱・吸熱', /発熱反応|吸熱反応|反応熱|化学変化と熱|化学.*熱の出入り|エンタルピー/i],
    [23, '質量・天秤', /質量保存|質量の保存|質量変化|質量の変化|質量比|質量の割合|天びん|天秤|てんびん|定比例/i],
    [21, '酸化・還元', /還元|(?:^|[^二一酸水])酸化(?:マグネシウム|銅|鉄|銀|物|と|反応|する|され|の|$)|さび|錆/i],
    [31, '燃焼', /燃焼|燃え|ガスバーナ|炎色|炎の/i],
    [30, '結晶', /結晶|再結晶|溶解度曲線/i],
    [32, 'ろ過・分離', /ろ過|濾過|ろうと|ろ紙|蒸留|分留|クロマト|抽出|混合物の分離|分離と精製/i],
    [27, '水溶液', /水溶液|溶質|溶媒|溶解|濃度|質量パーセント|モル濃度|溶け方|溶ける|食塩水|ビーカー/i],
    [29, '状態変化', /状態変化|融点|沸点|沸騰|昇華|凝固|融解|気化|蒸発|凝縮|液化|固体|液体|三態/i],
    [33, '周期表', /周期表|元素記号|元素の|典型元素|遷移元素|周期律|単体と化合物/i],
    [24, '化学変化', /化学反応|化学変化|化学式|分解反応|熱分解|化合|反応式|化学結合|触媒|化学平衡|物質量/i],
    [19, '分子', /分子(?!運動論)|粒子モデル|粒子の|原子と分子|共有結合|物質の成り立ち/i],
    [18, '原子', /原子|中性子|陽子|電子の配置|電子配置|同位体|量子|光電効果|電子の質量|ボーア|ラザフォード|物質波|ド・ブロイ|ブラッグ反射|結合エネルギー|原子核/i],
    [14, '浮力', /浮力|浮沈|浮き沈み|浮く|アルキメデス|水中の物体/i],
    [17, 'てこ', /てこ|支点|作用点|力点|滑車|モーメント|重心|剛体|輪軸/i],
    [13, '圧力', /圧力|水圧|油圧|パスカル|ピストン|圧縮|圧強|気体の状態方程式|ボイル|シャルルの法則|状態方程式|シャルル|気体分子運動|等温変化/i],
    [8, '光・レンズ', /レンズ|光の|光と|光学|光線|屈折|全反射|焦点|実像|虚像|光路|プリズム|光速|光波|レーザー|鏡の|光の反射|ヤングの|薄膜干渉|ニュートンリング|回折格子/i],
    [9, '音', /音の|音と|音速|音波|音源|音叉|おんさ|弦の振動|気柱|うなり|ドップラー|共鳴|振動数と音|楽器|弦の固有振動/i],
    [15, '波', /波動|波の|波と|波長|縦波|横波|回折|干渉|定常波|重ね合わせ|振幅|振動数|電磁波|波面/i],
    [16, '熱', /熱量|比熱|熱容量|熱力学|温度|熱の|熱と|熱伝導|対流|熱放射|断熱|内部エネルギー|熱効率|熱機関|熱平衡|潜熱|相変化|熱運動/i],
    [12, '仕事・エネルギー', /仕事|エネルギー|振り子|ふりこ|振子|力学的|永久機関|保存則|質量欠損/i],
    [10, '力・ばね', /ばね|バネ|フック|摩擦力|重力|弾性力|張力|合力|分力|力の|力と|つり合い|作用・反作用|慣性|運動の法則|ニュートン|万有引力|向心力|復元力|遠心力|ベクトル|作用と反作用|力・速度|つりあい/i],
    [11, '運動', /速さ|速度|加速|直線運動|円運動|単振動|落下|投射|放物線|力積|運動量|衝突|変位|移動距離|台車|等速|斜面|記録タイマ|反発係数|運動方程式|時間を含まない式|[xv]-t|投げ上げ|投げ下ろし/i],
    [5, '電気回路', /回路|並列|直列|導体|電流の向き|豆電球|半導体|ダイオード|交流と直流|交流の|キルヒホッフ|導線|電気の流れ|リアクタンス|共振条件|インピーダンス|rlc|直流と交流/i],
    [28, '気体', /気体|水上置換|上方置換|下方置換|集気|酸素の発生|水素の発生|二酸化炭素の発生|アンモニアの性質/i],
  ];
  const byName = new Map(artRules.map(rule => [rule[1], rule]));
  const generalTopics = [
    ['電気回路', /電流|電圧|電気|回路|電磁気|放電|電子の流れ/i],
    ['光・レンズ', /^光$|反射|光源/i],
    ['音', /^音$|発音体|音が|音を/i],
    ['波', /^波$|振動/i],
    ['熱', /^熱$|発熱|熱現象/i],
    ['運動', /運動|動き|移動|物理|力学/i],
    ['力・ばね', /^力$|力が|力を/i],
    ['気体', /酸素|水素|二酸化炭素|アンモニア|ガス/i],
    ['原子', /電子|元素|原子|放射/i],
    ['酸化・還元', /酸化/i],
    ['化学変化', /物質|化学|金属|有機物|無機物|密度|質量|実験/i],
    ['植物・葉', /植物|葉|根っこ/i],
    ['組織・器官', /組織|器官|動物のからだ/i],
    ['生態系', /動物|生物|生命|環境|自然/i],
    ['天気図', /気象|天気|天候|大気|気候|空の/i],
    ['地球', /地学|地球|大陸|大地/i],
    ['原子', /理科|サイエンス/i],
  ];

  function problemArt(p) {
    // Only return catalog entries, never spreadsheet text or arbitrary image URLs.
    const override = byName.get(String(p.icon || '').trim());
    if (override) return override;
    const fields = [p.title || p.problemTitle, p.subunit, p.unit, p.field || p.domain]
      .filter(Boolean).map(v => String(v).normalize('NFKC').replace(/\s+/g, ''));
    for (const text of fields) {
      const rule = artRules.find(([, name, pattern]) => name === text || pattern.test(text));
      if (rule) return rule;
    }
    for (const text of [...fields, p.subject || '']) {
      const found = generalTopics.find(([, pattern]) => pattern.test(text));
      if (found) return byName.get(found[0]);
    }
  }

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
        const text = key === activeDraft?.key ? el('answer').value : parseAnswerDraft(writingEdge.localStorage.getItem(key))?.text;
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
      const active=gradeFilteredProblems(); return (mode()==='history' ? writingEdge.reviewCatalog(active,history) : active).map((p,index) => {
        const pid = p.problemId, number = p.archiveOnly ? pid : problemNumber(p,index);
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
        const draft = p.archiveOnly ? 0 : draftLength(pid,latest);
        const assigned = !!p.featured || pid === lesson;
        return {p,pid,index,number,n,season,rows,latest,rank,count,unknown,waiting,todo,draft,assigned,
          title:problemTitle(p),subject:problemSubject(p),unit:problemUnit(p)};
      });
    }

    function art(t) {
      const match = problemArt(t.p);
      if (!match) return `<span class="wf-art wf-glyph" aria-hidden="true">${icon('book-open')}</span>`;
      const [index, name] = match;
      const science = index < 60;
      const pos = science ? index : index - 60;
      const x = science ? (pos % 10) * 100 / 9 : [1.3,33.65,65.8,98][pos % 4];
      const y = science ? Math.floor(pos / 10) * 20 : [4.1,50.3,97.4][Math.floor(pos / 4)];
      return `<span class="wf-art${science ? ' wf-science' : ''}" data-icon="${name}" title="${name}" aria-hidden="true" style="background-position:${x}% ${y}%"></span>`;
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
      return owner && owner === currentOwner() && t.p.problemId===t.pid && (t.p.archiveOnly ? mode()==='history' && inSync() && t.rows.length && t.rows.every(r=>writingHistory.includes(r) && r.problemId===t.pid) : gradeFilteredProblems().includes(t.p));
    }
    async function open(t,button,viaNumber=false) {
      resetNotice();
      if (!t || !validTarget(t)) return notice('問題一覧を更新中です。更新後に番号を確認してください。');
      if (feedbackSubmitting) return notice('提出を確認しています。回答はそのままです。');
      const viewing = mode();
      const own = owner;
      focusButton = button; if(t.p.archiveOnly) return showResult(t,t.rows,0);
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
      if (!item || item.problemId!==t.pid || !inSync() || !validTarget(t) || (!t.p.archiveOnly && selectedProblem?.problemId!==t.pid)) {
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
      if(t.p.archiveOnly) review.querySelector('[data-rewrite]').remove(); review.querySelector('.wf-attempts').after(reader);
      if (typeof renderTexIn === 'function') renderTexIn(review);
      if (!review.open) review.showModal();
      if (rows.length>1) review.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
    }
    review.addEventListener('click',e => {
      const button = e.target.closest('button');
      const result = reviewKey;
      if (e.target===review || button?.hasAttribute('data-dismiss')) return clearReview();
      if (!button || !result?.rows) return;
      if (!inSync() || owner!==result.owner || (result.t.p.archiveOnly ? result.history!==writingHistory : selectedProblem?.problemId!==result.pid)) return clearReview();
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
      if (reviewKey && (reviewKey.owner!==owner || (reviewKey.t?.p.archiveOnly ? reviewKey.history!==writingHistory : reviewKey.pid!==selectedProblem?.problemId))) {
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
