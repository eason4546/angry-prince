/* 生氣王子闖關大冒險 — 主程式 */
(() => {
'use strict';
const D = window.DATA, AUDIO = window.AUDIO || {}, ZY = window.ZY || {};
const app = document.getElementById('app'), fx = document.getElementById('fx');
const WHO = { e: '艾迪', k: '國王', m: '老鼠爺爺' };
const STORE = 'angryPrince.v1';

// ---------- 狀態 ----------
const state = Object.assign({ stars: {}, zhuyin: true, voice: true, unlockAll: false, name: '' }, load());
function load() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; } }
function save() { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) {} }
function applyZy() { document.body.classList.toggle('zy-on', !!state.zhuyin); }
applyZy();

// ---------- 小工具 ----------
const $ = (s, r = document) => r.querySelector(s);
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
}
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** 顯示文字（含注音破音字標記） */
function T(text, tag = 'span', cls = '') {
  return h(tag, { class: ('zy ' + cls).trim(), html: esc(state.zhuyin ? (ZY[text] || text) : text) });
}
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = a => a[Math.random() * a.length | 0];
const img = k => k === 'guide' ? 'img/guide-read.png' : `img/${k}.jpg`;
const wait = ms => new Promise(r => setTimeout(r, ms));

// ---------- 語音 ----------
const audio = new Audio(); audio.preload = 'auto';
let token = 0, zhVoice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  const vs = speechSynthesis.getVoices();
  zhVoice = vs.find(v => /zh[-_]TW/i.test(v.lang)) || vs.find(v => /zh[-_]HK/i.test(v.lang)) || vs.find(v => /^zh/i.test(v.lang)) || null;
}
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
function ttsFallback(t, my) {
  return new Promise(res => {
    if (!('speechSynthesis' in window)) return res();
    const u = new SpeechSynthesisUtterance(t.replace(/[《》—]/g, ''));
    u.lang = 'zh-TW'; if (zhVoice) u.voice = zhVoice; u.rate = .9;
    u.onend = u.onerror = () => res();
    speechSynthesis.speak(u);
    const iv = setInterval(() => { if (my !== token) { speechSynthesis.cancel(); clearInterval(iv); res(); } }, 150);
  });
}
function playOne(who, t, my) {
  return new Promise(res => {
    if (!state.voice || my !== token) return res();
    const f = AUDIO[who + '|' + t] || AUDIO['n|' + t] || AUDIO['g|' + t];
    if (!f) { console.warn('NOAUDIO', who + '|' + t); return ttsFallback(t, my).then(res); }
    let done = false, safety = setTimeout(() => fin(), 16000);
    const fin = () => { if (done) return; done = true; clearInterval(iv); clearTimeout(safety); res(); };
    audio.onloadedmetadata = () => { if (isFinite(audio.duration) && audio.duration > 0) { clearTimeout(safety); safety = setTimeout(() => fin(), audio.duration * 1000 + 1500); } };
    const iv = setInterval(() => { if (my !== token) { audio.pause(); fin(); } }, 100);
    audio.onended = fin; audio.onerror = () => { ttsFallback(t, my).then(fin); };
    audio.src = 'audio/' + f;
    const p = audio.play();
    if (p && p.catch) p.catch(() => ttsFallback(t, my).then(fin));
  });
}
/** 依序播放 [{who,t}]；onSeg(i) 於每段開始時呼叫；回傳是否完整播完 */
async function say(list, onSeg) {
  stopVoice(); const my = token;
  if (typeof list === 'string') list = [{ who: 'g', t: list }];
  for (let i = 0; i < list.length; i++) {
    if (my !== token) return false;
    onSeg && onSeg(i);
    await playOne(list[i].who || 'g', list[i].t, my);
    if (my !== token) return false;
    await wait(180);
  }
  onSeg && onSeg(-1);
  return my === token;
}
function stopVoice() { token++; try { audio.pause(); } catch (e) {} if ('speechSynthesis' in window) speechSynthesis.cancel(); }
const sayBtn = (list, cls = 'say') => h('button', { class: cls, 'aria-label': '再聽一次', onclick: e => { e.stopPropagation(); sfx.tap(); say(list); } }, '🔊');

// ---------- 音效 ----------
let actx = null;
function tone(freqs, dur = .12, type = 'sine', vol = .18, gap = .09) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    freqs.forEach((f, i) => {
      const o = actx.createOscillator(), g = actx.createGain(), t0 = actx.currentTime + i * gap;
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + .015); g.gain.exponentialRampToValueAtTime(.001, t0 + dur);
      o.connect(g).connect(actx.destination); o.start(t0); o.stop(t0 + dur + .05);
    });
  } catch (e) {}
}
const sfx = {
  tap: () => tone([660], .07, 'triangle', .1),
  good: () => tone([784, 988, 1319], .18, 'triangle', .16),
  bad: () => tone([220, 180], .2, 'square', .06, .12),
  flip: () => tone([520, 700], .06, 'triangle', .08, .04),
  win: () => tone([523, 659, 784, 1047, 784, 1047], .22, 'triangle', .16, .13)
};

// ---------- 特效 ----------
function confetti(n = 60) {
  const colors = ['#FF8FA3', '#F2B33D', '#9FDCC4', '#AEDBFF', '#D9C8FF', '#FFE58A'];
  for (let i = 0; i < n; i++) {
    const c = h('i', { class: 'confetti' });
    c.style.left = Math.random() * 100 + 'vw'; c.style.background = pick(colors);
    c.style.animationDuration = 1.8 + Math.random() * 1.8 + 's'; c.style.animationDelay = Math.random() * .5 + 's';
    c.style.transform = `rotate(${Math.random() * 360}deg)`;
    fx.append(c); setTimeout(() => c.remove(), 4200);
  }
}
function toast(txt) { const t = h('div', { class: 'toast' }, txt); fx.append(t); setTimeout(() => t.remove(), 1300); }

// ---------- 畫面骨架 ----------
let scrId = 0;
const alive = () => { const id = scrId; return () => id === scrId; };
function screen(...kids) { stopVoice(); scrId++; app.innerHTML = ''; const s = h('div', { class: 'screen' }, ...kids); app.append(s); window.scrollTo(0, 0); return s; }
function topbar(title, onBack, extra) {
  return h('div', { class: 'topbar' },
    h('button', { class: 'icon-btn', 'aria-label': '回地圖', onclick: () => { sfx.tap(); (onBack || showMap)(); } }, '🏠'),
    T(title, 'div', 'title'), extra || h('span', { style: 'width:52px' }));
}
const progress = pct => h('div', { class: 'progress' }, h('i', { style: `width:${pct}%` }));
function guide(text, pose = 'wave') {
  return h('div', { class: 'guide' }, h('img', { src: `img/guide-${pose}.png`, alt: D.guideName }), h('div', { class: 'bubble' }, T(text)));
}
function levelIdx(id) { return D.levels.findIndex(l => l.id === id); }
function unlocked(i) { return state.unlockAll || i === 0 || (state.stars[D.levels[i - 1].id] || 0) > 0; }
const totalStars = () => D.levels.reduce((s, l) => s + (state.stars[l.id] || 0), 0);
const starStr = n => '★'.repeat(n) + '☆'.repeat(3 - n);

// ---------- 封面 ----------
function showTitle() {
  screen(h('div', { class: 'title-screen' },
    h('button', { class: 'icon-btn corner', 'aria-label': '設定', onclick: showSettings }, '⚙️'),
    h('div', { class: 'logo' }, h('h1', null, '生氣王子'), h('h2', null, '闖關大冒險')),
    h('button', { class: 'btn big rose go', onclick: () => { sfx.good(); say(D.intro); showMap(true); } }, T('開始冒險'), ' ▶'),
    h('div', { class: 'credit' }, '故事改寫自賴馬《生氣王子》情節，僅供親子共讀練習；插圖為原創，非原書圖畫。')));
}

// ---------- 地圖 ----------
function showMap(fromTitle) {
  const nextIdx = D.levels.findIndex((l, i) => unlocked(i) && !state.stars[l.id]);
  const s = screen(
    h('div', { class: 'map-head' },
      h('button', { class: 'icon-btn', 'aria-label': '封面', onclick: () => { sfx.tap(); showTitle(); } }, '🏰'),
      T('冒險地圖', 'div', 't'),
      h('span', { class: 'total-stars' }, '★ ' + totalStars() + ' / 21'),
      h('button', { class: 'icon-btn', 'aria-label': '設定', onclick: showSettings }, '⚙️')),
    guide(nextIdx === -1 ? '你全部過關了！可以去領獎狀，也可以再玩一次喔！' : '點一點發亮的關卡，開始冒險吧！', nextIdx === -1 ? 'cheer' : 'point'),
    h('div', { class: 'map' }, D.levels.map((lv, i) => {
      const ok = unlocked(i), st = state.stars[lv.id] || 0;
      return h('button', { class: 'node' + (ok ? '' : ' locked') + (i === nextIdx ? ' next' : ''),
        onclick: () => { if (!ok) { sfx.bad(); say(D.lines.locked); return; } sfx.tap(); showIntro(lv); } },
        h('span', { class: 'num' }, i + 1), h('img', { src: `img/icon-${lv.icon}.png`, alt: '' }),
        T(lv.name, 'div', 'nm'), h('div', { class: 'st' }, starStr(st)));
    })),
    h('div', { class: 'map-foot' },
      D.levels.every(l => state.stars[l.id]) ? h('button', { class: 'btn rose', onclick: showCert }, '🏆 ', T('領取獎狀')) : null));
  if (!fromTitle && nextIdx >= 0) { /* 不自動說話，避免吵 */ }
  return s;
}

// ---------- 設定 ----------
function showSettings() {
  sfx.tap();
  const row = (label, key, after) => {
    const sw = h('button', { class: 'switch' + (state[key] ? ' on' : ''), 'aria-label': label, onclick: () => {
      state[key] = !state[key]; sw.classList.toggle('on', state[key]); save(); after && after(); } });
    return h('div', { class: 'set-row' }, T(label), sw);
  };
  const m = h('div', { class: 'modal', onclick: e => { if (e.target === m) close(); } },
    h('div', { class: 'card stack' },
      T('設定', 'h2', 'center'),
      row('顯示注音', 'zhuyin', applyZy),
      row('語音朗讀', 'voice', () => { if (!state.voice) stopVoice(); }),
      row('全部關卡解鎖（家長）', 'unlockAll'),
      h('div', { class: 'set-row' }, T('重新開始（清除星星）'),
        h('button', { class: 'btn sm ghost', onclick: () => { if (confirmReset()) { state.stars = {}; save(); close(); } } }, T('清除'))),
      h('button', { class: 'btn mint', onclick: () => close() }, T('好了'))));
  function close() { m.remove(); rerender(); }
  document.body.append(m);
}
let confirmArmed = 0;
function confirmReset() { const now = Date.now(); if (now - confirmArmed < 2500) return true; confirmArmed = now; toast('再按一次確認清除'); return false; }
let current = showTitle;
function rerender() { current(); }

// ---------- 關卡介紹 ----------
function showIntro(lv) {
  current = () => showIntro(lv);
  screen(topbar(lv.name),
    h('div', { class: 'card intro-card center stack' },
      h('img', { class: 'icon', src: `img/icon-${lv.icon}.png`, alt: '' }),
      guide(lv.intro, 'wave'),
      h('div', { class: 'row' },
        sayBtn([{ who: 'g', t: lv.intro }], 'btn ghost'),
        h('button', { class: 'btn big mint', onclick: () => { sfx.good(); LEVELS[lv.id](); } }, T('開始'), ' ▶'))));
  say([{ who: 'g', t: lv.intro }]);
}

// ---------- 結算 ----------
function finish(id, stars) {
  stars = Math.max(1, Math.min(3, stars));
  const prev = state.stars[id] || 0;
  state.stars[id] = Math.max(prev, stars); save();
  const i = levelIdx(id), next = D.levels[i + 1];
  current = () => finish(id, stars);
  screen(h('div', { class: 'card result stack' },
    h('img', { src: 'img/guide-cheer.png', alt: '', style: 'width:150px;margin:0 auto' }),
    T('過關了！', 'h2'),
    h('div', { class: 'bigstars' }, [0, 1, 2].map(k => k < stars ? h('b', null, '★') : h('span', null, '☆'))),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost', onclick: () => { sfx.tap(); LEVELS[id](); } }, '↻ ', T('再玩一次')),
      next ? h('button', { class: 'btn mint', onclick: () => { sfx.tap(); showIntro(next); } }, T('下一關'), ' ▶')
           : h('button', { class: 'btn rose', onclick: () => { sfx.tap(); showCert(); } }, '🏆 ', T('領取獎狀')),
      h('button', { class: 'btn sky', onclick: () => { sfx.tap(); showMap(); } }, T('回地圖')))));
  sfx.win(); confetti();
  say([{ who: 'g', t: D.lines['star' + stars] }]);
}

// =====================================================================
// 第一關：聽故事
// =====================================================================
function levelStory(startPage = 0) {
  let page = startPage, auto = true, playing = false;
  current = () => levelStory(page);
  const pic = h('img', { alt: '' }), pg = h('span', { class: 'pg' });
  const txt = h('div', { class: 'txt' });
  const prog = progress(0);
  const playBtn = h('button', { class: 'btn mint', onclick: () => { sfx.tap(); playing ? pause() : play(); } });
  const autoT = h('input', { type: 'checkbox', checked: true, onchange: e => { auto = e.target.checked; } });
  screen(topbar('聽故事'), prog,
    h('div', { class: 'book' },
      h('div', { class: 'pic' }, pic, pg), txt,
      h('div', { class: 'book-ctrl' },
        h('button', { class: 'btn ghost', onclick: () => go(-1) }, '◀ ', T('上一頁')),
        playBtn,
        h('button', { class: 'btn ghost', onclick: () => go(1) }, T('下一頁'), ' ▶'),
        h('label', { class: 'toggle' }, autoT, T('自動翻頁')))));
  function setPlayBtn() { playBtn.innerHTML = ''; playBtn.append(playing ? '❚❚ ' : '▶ ', T(playing ? '暫停' : '播放')); }
  function render() {
    const p = D.story[page];
    pic.src = img(p.img); pg.textContent = `${page + 1} / ${D.story.length}`;
    prog.firstChild.style.width = ((page + 1) / D.story.length * 100) + '%';
    txt.innerHTML = '';
    txt.append(T(p.title, 'h3'));
    p.seg.forEach((s, i) => {
      const line = h('div', { class: 'seg' + (s.who !== 'n' ? ' dlg-' + s.who : ''), 'data-i': i,
        onclick: () => { sfx.tap(); playing = false; setPlayBtn(); say([s], () => mark(i)).then(() => mark(-1)); } });
      if (WHO[s.who]) line.append(h('span', { class: 'who who-' + s.who }, T(WHO[s.who])), T('「' + s.t + '」'));
      else line.append(T(s.t));
      txt.append(line);
    });
  }
  function mark(i) { txt.querySelectorAll('.seg').forEach(el => el.classList.toggle('on', +el.dataset.i === i)); }
  async function play() {
    if (!state.voice) { playing = false; setPlayBtn(); return; }
    playing = true; setPlayBtn();
    const ok = await say(D.story[page].seg, mark);
    if (!ok) return;
    playing = false; setPlayBtn();
    if (auto) { await wait(700); if (!playing && current && document.contains(txt)) go(1, true); }
  }
  function pause() { playing = false; stopVoice(); setPlayBtn(); mark(-1); }
  function go(d, autoplay) {
    stopVoice(); sfx.flip();
    if (page + d >= D.story.length) return showLessons();
    page = Math.max(0, page + d); playing = false; setPlayBtn(); render();
    if (autoplay || auto) play();
  }
  render(); setPlayBtn(); play();
}
function showLessons() {
  current = showLessons;
  const items = D.lessons.slice(1);
  const cards = items.map((s, i) => h('div', { class: 'card lesson' }, h('span', { class: 'n' }, i + 1), T(s.t.replace(/^第[一二三]，/, ''), 'p')));
  screen(topbar('星星亮亮的悄悄話'),
    h('div', { class: 'stack', style: 'max-width:820px;margin:0 auto' },
      guide(D.lines.lessonsBtn, 'read'), ...cards,
      h('div', { class: 'row' },
        sayBtn(D.lessons, 'btn ghost'),
        h('button', { class: 'btn big mint', onclick: () => finish('story', 3) }, T('完成第一關'), ' ✓'))));
  say([{ who: 'g', t: D.lines.lessonsBtn }, ...D.lessons], i => cards.forEach((c, k) => c.style.outline = (k === i - 2) ? '4px solid #FFE58A' : ''));
}

// =====================================================================
// 第二關：故事排排站
// =====================================================================
function levelOrder(round = 0, mistakes = 0) {
  current = () => levelOrder(round, mistakes);
  const R = D.order[round];
  let next = 0, wrongStreak = 0;
  const slots = R.cards.map((c, i) => h('div', { class: 'slot' }, i + 1));
  const pool = h('div', { class: 'pool' });
  const cards = shuffle(R.cards.map((c, i) => ({ ...c, i })));
  const els = [];
  cards.forEach(c => {
    const el = h('button', { class: 'pcard', onclick: () => tapCard(c, el) }, h('img', { src: img(c.img), alt: '' }), T(c.t, 'div', 'cap'));
    els[c.i] = el; pool.append(el);
  });
  screen(topbar('故事排排站'), progress((round * 6) / 12 * 100),
    h('div', { class: 'stack' },
      h('div', { class: 'row' }, T(R.title, 'div', 'qtext'), sayBtn([{ who: 'g', t: R.title }])),
      h('div', { class: 'slots' }, slots), pool));
  say([{ who: 'g', t: R.title }]);
  const ok = alive();
  function tapCard(c, el) {
    if (!ok()) return;
    if (c.i === next) {
      sfx.good(); say([{ who: 'n', t: c.t }]);
      el.classList.add('used'); els.forEach(e => e.classList.remove('glow'));
      const s = slots[next]; s.innerHTML = ''; s.classList.add('filled'); s.append(h('img', { src: img(c.img), alt: '' }), h('span', { class: 'sn' }, next + 1));
      next++; wrongStreak = 0;
      if (next === R.cards.length) {
        setTimeout(async () => {
          if (!ok()) return;
          confetti(30); await say([{ who: 'g', t: D.lines.orderGood }]);
          if (!ok()) return;
          if (round + 1 < D.order.length) levelOrder(round + 1, mistakes);
          else finish('order', mistakes <= 1 ? 3 : mistakes <= 4 ? 2 : 1);
        }, 600);
      }
    } else {
      sfx.bad(); mistakes++; wrongStreak++;
      el.style.animation = 'shake .4s'; setTimeout(() => el.style.animation = '', 420);
      say([{ who: 'g', t: pick(D.lines.wrong) }]);
      if (wrongStreak >= 2) els[next].classList.add('glow');
    }
  }
}

// =====================================================================
// 第三關：故事小偵探
// =====================================================================
function levelQuiz(qi = 0, score = 0) {
  current = () => levelQuiz(qi, score);
  const Q = D.quiz[qi]; let tried = false, locked = false;
  const answers = shuffle(Q.a.map((t, i) => ({ t, ok: i === 0 })));
  const box = h('div', { class: 'answers' });
  answers.forEach(a => {
    const b = h('button', { class: 'ans', onclick: () => choose(a, b) }, T(a.t, 'span', 'lbl'), sayBtn([{ who: 'n', t: a.t }]));
    box.append(b);
  });
  screen(topbar('故事小偵探', null, h('span', { class: 'stars-mini' }, `${qi + 1}/${D.quiz.length}`)), progress(qi / D.quiz.length * 100),
    h('div', { class: 'qwrap side' },
      h('div', { class: 'qpic' }, h('img', { src: img(Q.img), alt: '' })),
      h('div', { class: 'stack' }, h('div', { class: 'qtext' }, T(Q.q), sayBtn([{ who: 'n', t: Q.q }])), box)));
  say([{ who: 'n', t: Q.q }]);
  const ok = alive();
  async function choose(a, b) {
    if (locked || !ok()) return;
    if (a.ok) {
      locked = true; b.classList.add('right'); sfx.good(); if (!tried) score++;
      await say([{ who: 'g', t: pick(D.lines.correct) }]);
      await wait(250);
      if (!ok()) return;
      if (qi + 1 < D.quiz.length) levelQuiz(qi + 1, score);
      else finish('quiz', score >= 11 ? 3 : score >= 8 ? 2 : 1);
    } else {
      tried = true; b.classList.add('wrong'); b.disabled = true; sfx.bad();
      say([{ who: 'g', t: pick(D.lines.wrong) }]);
    }
  }
}

// =====================================================================
// 第四關：好辦法大挑戰
// =====================================================================
function levelSolve(si = 0, score = 0) {
  current = () => levelSolve(si, score);
  if (si >= D.solve.length) return solveFinal(score);
  const S = D.solve[si]; let tried = false, locked = false;
  const Qt = '哪一個是兩個人都開心的好辦法？';
  const box = h('div', { class: 'answers' });
  shuffle(S.a.map((t, i) => ({ t, ok: i === 0 }))).forEach(a => {
    const b = h('button', { class: 'ans', onclick: () => choose(a, b) }, T(a.t, 'span', 'lbl'), sayBtn([{ who: 'n', t: a.t }]));
    box.append(b);
  });
  const note = h('div');
  screen(topbar('好辦法大挑戰', null, h('span', { class: 'stars-mini' }, `${si + 1}/${D.solve.length + 1}`)), progress(si / (D.solve.length + 1) * 100),
    h('div', { class: 'qwrap side' },
      h('div', { class: 'stack' },
        h('div', { class: 'qpic' }, h('img', { src: img(S.img), alt: '' })),
        h('div', { class: 'wants' },
          h('div', { class: 'want e' }, T(S.eddie), sayBtn([{ who: 'n', t: S.eddie }])),
          h('div', { class: 'want k' }, T(S.king), sayBtn([{ who: 'n', t: S.king }])))),
      h('div', { class: 'stack' }, h('div', { class: 'qtext' }, T(Qt), sayBtn([{ who: 'g', t: Qt }])), box, note)));
  say([{ who: 'n', t: S.eddie }, { who: 'n', t: S.king }, { who: 'g', t: Qt }]);
  const ok = alive();
  async function choose(a, b) {
    if (locked || !ok()) return;
    if (a.ok) {
      locked = true; b.classList.add('right'); sfx.good(); if (!tried) score++;
      note.className = 'goodnote'; note.innerHTML = ''; note.append('✨ ', T('故事裡，艾迪和爸爸就是這樣做的！'));
      await say([{ who: 'g', t: pick(D.lines.correct) }]);
      await wait(900);
      if (ok()) levelSolve(si + 1, score);
    } else {
      tried = true; b.classList.add('wrong'); b.disabled = true; sfx.bad();
      say([{ who: 'g', t: pick(D.lines.wrong) }]);
    }
  }
}
function solveFinal(score) {
  current = () => solveFinal(score);
  const F = D.solveFinal; const note = h('div');
  let done = false;
  const btns = F.a.map((t, i) => h('button', { class: 'btn big ' + (i === 0 ? 'mint' : 'rose'), onclick: async () => {
    if (done) return;
    if (i === 0) {
      done = true; sfx.good(); note.className = 'goodnote'; note.innerHTML = ''; note.append(T(F.why));
      await say([{ who: 'g', t: F.why }]); await wait(500);
      if (document.contains(note)) finish('solve', score + 1 >= 5 ? 3 : score + 1 >= 3 ? 2 : 1);
    } else { sfx.bad(); score = Math.max(0, score - 1); say([{ who: 'g', t: pick(D.lines.wrong) }]); }
  } }, i === 0 ? '😊 ' : '😠 ', T(t)));
  screen(topbar('好辦法大挑戰', null, h('span', { class: 'stars-mini' }, `${D.solve.length + 1}/${D.solve.length + 1}`)), progress(90),
    h('div', { class: 'card stack center', style: 'max-width:760px;margin:4vh auto 0' },
      h('img', { src: 'img/guide-think.png', alt: '', style: 'width:150px;margin:0 auto' }),
      h('div', { class: 'qtext' }, T(F.q), sayBtn([{ who: 'g', t: F.q }])),
      h('div', { class: 'row' }, btns), note));
  say([{ who: 'g', t: F.q }]);
}

// =====================================================================
// 第五關：消氣魔法
// =====================================================================
function levelCalm() {
  current = levelCalm;
  const L = D.calmLines;
  const bar = h('i', { style: 'height:92%;background:linear-gradient(#FF6B6B,#FF9F80)' });
  const face = h('span', { class: 'face' }, '😡');
  const word = T('準備', 'div');
  const circle = h('div', { class: 'circle' }, h('div', { class: 'center' }, face, word));
  const startBtn = h('button', { class: 'btn big mint', onclick: run }, T('開始深呼吸'));
  screen(topbar('消氣魔法'), progress(0),
    h('div', { class: 'stack' },
      guide(L.start, 'calm'),
      h('div', { class: 'card calm' },
        h('div', null, h('div', { class: 'thermo' }, bar), T('生氣溫度計', 'div', 'thermo-lbl')),
        h('div', { class: 'breath' }, circle, startBtn))));
  say([{ who: 'g', t: L.start }]);
  let running = false;
  async function run() {
    if (running) return; running = true; startBtn.disabled = true; sfx.tap();
    const levels = [70, 45, 18], faces = ['😠', '😐', '😊'];
    const colors = ['linear-gradient(#FF8A65,#FFB74D)', 'linear-gradient(#FFD54F,#FFF176)', 'linear-gradient(#81D4FA,#B3E5FC)'];
    for (let c = 0; c < 3; c++) {
      if (!document.contains(circle)) return;
      word.innerHTML = ''; word.append(T('吸氣'));
      circle.style.transform = 'scale(1.35)'; say([{ who: 'g', t: L.in }]); await wait(4000);
      if (!document.contains(circle)) return;
      word.innerHTML = ''; word.append(T('吐氣'));
      circle.style.transform = 'scale(.85)'; say([{ who: 'g', t: L.out }]); await wait(4000);
      bar.style.height = levels[c] + '%'; bar.style.background = colors[c]; face.textContent = faces[c];
      if (c === 2) circle.classList.add('cool');
      sfx.flip();
    }
    if (!document.contains(circle)) return;
    circle.style.transform = 'scale(1)'; word.innerHTML = ''; word.append(T('好棒！'));
    sfx.good(); confetti(25);
    await say([{ who: 'g', t: L.done }]);
    if (document.contains(circle)) calmSort();
  }
}
function calmSort(idx = 0, mistakes = 0, order = shuffle(D.calmSort)) {
  current = () => calmSort(idx, mistakes, order);
  if (idx >= order.length) return finish('calm', mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1);
  const C = order[idx]; let locked = false;
  const card = h('div', { class: 'sentence' }, T('「' + C.t + '」'), sayBtn([{ who: 'n', t: C.t }]));
  const pick2 = async good => {
    if (locked) return;
    if (good === C.good) {
      locked = true; sfx.good();
      card.style.transition = 'transform .4s, opacity .4s'; card.style.transform = `translate(${good ? '-' : ''}30%, 60%) scale(.4)`; card.style.opacity = '0';
      await say([{ who: 'g', t: C.good ? '這一句是好好說。' : '這一句是吵架。' }]);
      if (document.contains(card)) calmSort(idx + 1, mistakes, order);
    } else {
      sfx.bad(); mistakes++; card.style.animation = 'shake .4s'; setTimeout(() => card.style.animation = '', 420);
      say([{ who: 'g', t: pick(D.lines.wrong) }]);
    }
  };
  screen(topbar('消氣魔法', null, h('span', { class: 'stars-mini' }, `${idx + 1}/${order.length}`)), progress(idx / order.length * 100),
    h('div', { class: 'stack', style: 'max-width:820px;margin:0 auto' },
      idx === 0 ? guide(D.calmLines.sortIntro, 'point') : null,
      card,
      h('div', { class: 'baskets' },
        h('button', { class: 'basket good', onclick: () => pick2(true) }, h('span', { class: 'em' }, '😊'), T('好好說')),
        h('button', { class: 'basket bad', onclick: () => pick2(false) }, h('span', { class: 'em' }, '😠'), T('吵架')))));
  say(idx === 0 ? [{ who: 'g', t: D.calmLines.sortIntro }, { who: 'n', t: C.t }] : [{ who: 'n', t: C.t }]);
}

// =====================================================================
// 第六關：記憶翻翻牌
// =====================================================================
function levelMemory() {
  current = levelMemory;
  const deck = shuffle(D.memory.flatMap((m, i) => [{ pair: i, kind: 'img', ...m }, { pair: i, kind: 'word', ...m }]));
  let open = [], moves = 0, matched = 0, busy = false;
  const movesEl = h('span', { class: 'stars-mini', title: '翻牌次數' }, '0');
  const grid = h('div', { class: 'mem' });
  deck.forEach(c => {
    const face = c.kind === 'img' ? h('img', { src: img(c.img), alt: '' }) : T(c.t, 'div', 'w');
    const el = h('button', { class: 'mcard', 'aria-label': '翻牌', onclick: () => flip(c, el) },
      h('div', { class: 'in' }, h('div', { class: 'b' }, '⭐'), h('div', { class: 'f' }, face)));
    grid.append(el);
  });
  screen(topbar('記憶翻翻牌', null, movesEl), progress(0),
    h('div', { class: 'stack' }, guide('翻開兩張牌，找出圖片和名字配成一對！', 'point'), grid));
  async function flip(c, el) {
    if (busy || el.classList.contains('open') || el.classList.contains('done')) return;
    sfx.flip(); el.classList.add('open'); open.push({ c, el });
    say([{ who: 'n', t: c.t }]);
    if (open.length < 2) return;
    busy = true; moves++; movesEl.textContent = '🔄' + moves;
    const [a, b] = open; open = [];
    if (a.c.pair === b.c.pair) {
      await wait(450); a.el.classList.add('done'); b.el.classList.add('done'); a.el.classList.remove('open'); b.el.classList.remove('open');
      sfx.good(); matched++; toast('⭐ ' + D.lines.memoryPair);
      app.querySelector('.progress i').style.width = (matched / D.memory.length * 100) + '%';
      busy = false;
      if (matched === D.memory.length) { await wait(900); if (document.contains(grid)) finish('memory', moves <= 10 ? 3 : moves <= 15 ? 2 : 1); }
    } else {
      await wait(1100); a.el.classList.remove('open'); b.el.classList.remove('open'); busy = false;
    }
  }
}

// =====================================================================
// 第七關：說故事高手
// =====================================================================
const recs = {}; // index -> {url, blob}
let mediaRec = null, mediaStream = null;
const canRecord = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
function levelTell(ti = 0) {
  current = () => levelTell(ti);
  stopRecording();
  const P = D.tell[ti];
  const isGuide = P.img === 'guide';
  const recBtn = h('button', { class: 'btn rose', onclick: toggleRec }, h('span', { class: 'rec-dot' }), T('錄音'));
  const playMine = h('button', { class: 'btn sky', onclick: playMineFn, disabled: !recs[ti] }, '▶ ', T('聽我說'));
  const saidBtn = h('button', { class: 'btn ghost', onclick: () => { recs[ti] = recs[ti] || { said: true }; sfx.good(); toast('👍'); renderDots(); } }, '👍 ', T('我說完了'));
  const dots = h('div', { class: 'dots' });
  function renderDots() { dots.innerHTML = ''; D.tell.forEach((_, i) => dots.append(h('i', { class: (recs[i] ? 'rec' : '') + (i === ti ? ' cur' : '') }))); }
  renderDots();
  screen(topbar('說故事高手', null, h('span', { class: 'stars-mini' }, `${ti + 1}/${D.tell.length}`)), dots,
    h('div', { class: 'tell', style: 'margin-top:10px' },
      h('div', { class: 'pic' + (isGuide ? ' guidepic' : '') }, h('img', { src: img(P.img), alt: '' })),
      h('div', { class: 'center' }, h('span', { class: 'chip lab' }, T(P.label)), P.hint.map(w => h('span', { class: 'chip' }, T(w)))),
      h('div', { class: 'starter row' }, T(P.start), sayBtn([{ who: 'g', t: P.start }])),
      h('div', { class: 'row' },
        h('button', { class: 'btn ghost', onclick: () => { sfx.tap(); say(P.page >= 0 ? D.story[P.page].seg : D.lessons.slice(1)); } }, '💡 ', T('聽提示')),
        canRecord() ? recBtn : null, canRecord() ? playMine : null, saidBtn),
      h('div', { class: 'row' },
        h('button', { class: 'btn ghost sm', onclick: () => { if (ti > 0) levelTell(ti - 1); }, disabled: ti === 0 }, '◀ ', T('上一張')),
        h('button', { class: 'btn mint', onclick: () => { sfx.flip(); ti + 1 < D.tell.length ? levelTell(ti + 1) : tellEnd(); } },
          T(ti + 1 < D.tell.length ? '下一張' : '說完了'), ' ▶'))));
  say(ti === 0 ? [{ who: 'g', t: D.lines.tellPrompt }, { who: 'g', t: P.start }] : [{ who: 'g', t: P.start }]);
  async function toggleRec() {
    if (mediaRec && mediaRec.state === 'recording') { stopRecording(); return; }
    stopVoice();
    try {
      mediaStream = mediaStream || await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = [];
      mediaRec = new MediaRecorder(mediaStream);
      mediaRec.ondataavailable = e => e.data.size && chunks.push(e.data);
      mediaRec.onstop = () => {
        const blob = new Blob(chunks, { type: mediaRec.mimeType || 'audio/webm' });
        if (recs[ti] && recs[ti].url) URL.revokeObjectURL(recs[ti].url);
        recs[ti] = { url: URL.createObjectURL(blob) };
        recBtn.classList.remove('recording'); recBtn.lastChild.replaceWith(T('重新錄'));
        playMine.disabled = false; renderDots(); sfx.good();
      };
      mediaRec.start(); sfx.tap();
      recBtn.classList.add('recording'); recBtn.lastChild.replaceWith(T('停止'));
    } catch (e) {
      toast('沒有麥克風權限'); recBtn.disabled = true;
    }
  }
  function playMineFn() {
    if (!recs[ti] || !recs[ti].url) return;
    stopVoice(); const a = new Audio(recs[ti].url); a.play().catch(() => {});
  }
}
function stopRecording() { if (mediaRec && mediaRec.state === 'recording') mediaRec.stop(); }
function tellEnd() {
  current = tellEnd;
  stopRecording();
  const done = Object.keys(recs).length;
  const checked = new Set();
  const checks = h('div', { class: 'checks' }, D.tellCheck.map(t => {
    const el = h('button', { class: 'check', onclick: () => { sfx.tap(); checked.has(t) ? checked.delete(t) : checked.add(t); el.classList.toggle('on'); el.firstChild.textContent = checked.has(t) ? '✓' : ''; } },
      h('span', { class: 'box' }), T(t));
    return el;
  }));
  const hasAudio = Object.values(recs).some(r => r.url);
  const show = h('div', { class: 'tell hide' }, h('div', { class: 'pic' }, h('img', { alt: '' })));
  screen(topbar('說故事高手'),
    h('div', { class: 'stack', style: 'max-width:860px;margin:0 auto' },
      guide(D.lines.tellDone, 'cheer'),
      hasAudio ? h('button', { class: 'btn big sky', onclick: playAll }, '▶ ', T('播放我的故事')) : null,
      show,
      h('div', { class: 'card stack' }, T('我說故事的時候，有說到：', 'div', 'qtext'), checks),
      h('button', { class: 'btn big mint', onclick: () => {
        const score = done + checked.size;
        finish('tell', score >= 18 ? 3 : score >= 10 ? 2 : 1);
      } }, T('完成最後一關'), ' ✓')));
  say([{ who: 'g', t: D.lines.tellDone }]);
  async function playAll() {
    stopVoice(); const my = token; show.classList.remove('hide');
    const im = show.querySelector('img');
    for (let i = 0; i < D.tell.length; i++) {
      if (my !== token) return;
      const r = recs[i]; if (!r || !r.url) continue;
      im.src = img(D.tell[i].img);
      await new Promise(res => { const a = new Audio(r.url); a.onended = a.onerror = res; a.play().catch(res);
        const iv = setInterval(() => { if (my !== token) { a.pause(); clearInterval(iv); res(); } }, 150); a.addEventListener('ended', () => clearInterval(iv)); });
      await wait(400);
    }
  }
}

// ---------- 獎狀 ----------
function showCert() {
  current = showCert;
  const name = h('input', { value: state.name || '', placeholder: '寫上你的名字', maxlength: 12, oninput: e => { state.name = e.target.value; save(); } });
  const d = new Date();
  screen(topbar('獎狀'),
    h('div', { class: 'cert stack' },
      h('img', { class: 'trophy', src: 'img/icon-8.png', alt: '' }),
      T('說故事小達人', 'h2'), name,
      T('完成《生氣王子》闖關大冒險', 'div', 'qtext'),
      h('div', { class: 'total-stars', style: 'align-self:center' }, '★ ' + totalStars() + ' / 21'),
      guide(D.lines.allDone, 'cheer'),
      h('div', { class: 'muted' }, `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`),
      h('div', { class: 'row' }, h('button', { class: 'btn sky', onclick: showMap }, T('回地圖')))));
  sfx.win(); confetti(90);
  say([{ who: 'g', t: D.lines.allDone }]);
}

const LEVELS = { story: () => levelStory(0), order: () => levelOrder(0, 0), quiz: () => levelQuiz(0, 0), solve: () => levelSolve(0, 0), calm: levelCalm, memory: levelMemory, tell: () => levelTell(0) };
const _showMap = showMap;
showMap = function (x) { current = () => _showMap(); return _showMap(x); }; // eslint-disable-line no-func-assign
const _showTitle = showTitle;
showTitle = function () { current = _showTitle; return _showTitle(); }; // eslint-disable-line no-func-assign

// 預載圖片
['cover', 'a1', 'a2', 'a3', 'a4', 'b1', 'b2', 'b3', 'b4', 'c1', 'c2', 'c3', 'c4'].forEach(k => { const i = new Image(); i.src = img(k); });
showTitle();
// 測試用
window.__game = { state, LEVELS, showMap, finish };
})();
