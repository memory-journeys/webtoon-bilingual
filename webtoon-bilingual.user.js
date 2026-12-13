// ==UserScript==
// @name         Webtoon bilingual double-tap
// @namespace    https://github.com/memory-journeys/webtoon-bilingual
// @version      1.5
// @description  Double-tap a panel to see the same spot in a second language (English, or Spanish when you read in English). Double-tap again (or ✕) to go back. ➕ saves the panel to Memory Journeys.
// @homepageURL  https://github.com/memory-journeys/webtoon-bilingual
// @supportURL   https://github.com/memory-journeys/webtoon-bilingual/issues
// @license      MIT
// @match        https://www.webtoons.com/*/viewer*
// @match        https://m.webtoons.com/*/viewer*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
  'use strict';
  if (window.__wtBilingual) return;
  window.__wtBilingual = true;

  // ---- settings -----------------------------------------------------------
  const LS = 'wtBilingual:';
  // WEBTOON's languages (the first part of its addresses)
  const NAMES = { en: 'English', es: 'Español', fr: 'Français', de: 'Deutsch', th: 'ไทย', id: 'Indonesia', 'zh-hant': '中文' };
  // the same series in each language (title_no). Unknown series are asked once.
  const SERIES = [{ en: 2154, es: 2208 }]; // Omniscient Reader / Lector omnisciente

  // ---- where are we -------------------------------------------------------
  const url = new URL(location.href);
  const lang = url.pathname.split('/')[1];
  const titleNo = +url.searchParams.get('title_no');
  const episodeNo = +url.searchParams.get('episode_no');
  if (!titleNo || !episodeNo || !NAMES[lang]) return;

  // The second language: English, or for someone reading in English, Spanish. Tap the language
  // tag in the bar to choose another; it is kept per reading language.
  const TARGET_KEY = LS + 'target:' + lang;
  let TARGET_LANG = localStorage.getItem(TARGET_KEY) || (lang === 'en' ? 'es' : 'en');
  if (!NAMES[TARGET_LANG] || TARGET_LANG === lang) TARGET_LANG = lang === 'en' ? 'es' : 'en';
  const targetName = () => NAMES[TARGET_LANG];
  function chooseTarget() {
    const codes = Object.keys(NAMES).filter((c) => c !== lang);
    const ans = (prompt('Bilingual reader: second language?\n' + codes.map((c) => c + ' = ' + NAMES[c]).join('\n'), TARGET_LANG) || '').trim().toLowerCase();
    if (!codes.includes(ans) || ans === TARGET_LANG) return false;
    localStorage.setItem(TARGET_KEY, ans);
    location.reload();
    return true;
  }

  const isContent = (u) => u && !/warning|notice/i.test(u);

  function targetTitle() {
    const key = LS + 'title:' + lang + ':' + titleNo + ':' + TARGET_LANG;
    // (versions before 1.5 kept only the English number, as title:<title_no>)
    const saved = localStorage.getItem(key) || (TARGET_LANG === 'en' ? localStorage.getItem(LS + 'title:' + titleNo) : null);
    if (saved) return +saved;
    const known = SERIES.find((x) => x[lang] === titleNo && x[TARGET_LANG]);
    if (known) return known[TARGET_LANG];
    const ans = prompt(
      'Bilingual reader: the ' + targetName() + ' title_no of this series?\n' +
        '(Open the series in ' + targetName() + ' on webtoons.com; it is the number after title_no= in the address.)'
    );
    if (ans && /^\d+$/.test(ans.trim())) {
      localStorage.setItem(key, ans.trim());
      return +ans.trim();
    }
    return null;
  }

  // ---- this page's images, in source pixels -------------------------------
  function pageImages() {
    const imgs = [...document.querySelectorAll('#_imageList img, #_viewer img')];
    const out = [];
    let acc = 0;
    for (const el of imgs) {
      const src = el.getAttribute('data-url') || el.currentSrc || el.src;
      if (!isContent(src)) continue;
      const w = +el.getAttribute('width') || el.naturalWidth;
      const h = +el.getAttribute('height') || el.naturalHeight;
      if (!w || !h || w < 300) continue;
      out.push({ el, src, w, h, top: acc });
      acc += h;
    }
    return out;
  }

  // ---- the episode in the second language ------------------------------------------------
  let enCache = null;
  async function englishImages(enTitle) {
    if (enCache) return enCache;
    const res = await fetch(
      `/${TARGET_LANG}/x/x/x/viewer?title_no=${enTitle}&episode_no=${episodeNo}`,
      { credentials: 'include' }
    );
    const html = await res.text();
    let list = [];
    // desktop site: <img ... width="800" height="1000.0" class="_images" data-url="...">
    for (const m of html.matchAll(/<img\b[^>]*class="_images"[^>]*>/g)) {
      const tag = m[0];
      const u = (tag.match(/data-url="([^"]+)"/) || [])[1];
      const w = +(tag.match(/width="([\d.]+)"/) || [])[1];
      const h = +(tag.match(/height="([\d.]+)"/) || [])[1];
      if (u && w && h) list.push({ src: u.replace(/&amp;/g, '&'), w, h });
    }
    // mobile site: var imageList = [ { url: "...", spec: "JPG", width: 800, height: 1000, ...
    if (!list.length) {
      for (const m of html.matchAll(/url:\s*"([^"]+)"\s*,\s*spec:\s*"[^"]*"\s*,\s*width:\s*(\d+)\s*,\s*height:\s*(\d+)/g))
        list.push({ src: m[1], w: +m[2], h: +m[3] });
    }
    list = list.filter((x) => isContent(x.src) && x.w >= 300);
    let acc = 0;
    for (const x of list) { x.top = acc; acc += x.h; }
    enCache = list;
    return list;
  }

  // ---- alignment: identity + saved anchors + picture matching -------------
  const anchorKey = LS + `anchors:${titleNo}:${episodeNo}`;
  const loadAnchors = () => JSON.parse(localStorage.getItem(anchorKey) || '[]');
  function saveAnchor(s, d) {
    const a = loadAnchors().filter((x) => Math.abs(x[0] - s) > 300);
    a.push([s, d]);
    a.sort((p, q) => p[0] - q[0]);
    localStorage.setItem(anchorKey, JSON.stringify(a));
  }
  // second-language y = reading y + delta(s); delta interpolated between saved anchors
  function manualDelta(s) {
    const a = loadAnchors();
    if (!a.length) return null;
    if (s <= a[0][0]) return a[0][1];
    if (s >= a[a.length - 1][0]) return a[a.length - 1][1];
    for (let i = 1; i < a.length; i++)
      if (s <= a[i][0]) {
        const [s0, d0] = a[i - 1], [s1, d1] = a[i];
        return d0 + ((d1 - d0) * (s - s0)) / (s1 - s0);
      }
    return 0;
  }

  // Grey, 8x-downsampled strip of [y0, y1) (source px) from a list of images.
  const SCALE = 8, COLS = 100;
  const imgCache = new Map();
  function loadCors(src) {
    if (!imgCache.has(src))
      imgCache.set(src, new Promise((ok, bad) => {
        const im = new Image();
        im.crossOrigin = 'anonymous';
        im.onload = () => ok(im);
        im.onerror = bad;
        im.src = src;
      }));
    return imgCache.get(src);
  }
  async function strip(list, y0, y1) {
    y0 = Math.max(0, y0);
    const rows = Math.max(1, Math.ceil((y1 - y0) / SCALE));
    const c = document.createElement('canvas');
    c.width = COLS; c.height = rows;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, COLS, rows);
    const parts = list.filter((x) => x.top + x.h > y0 && x.top < y1);
    const ims = await Promise.all(parts.map((x) => loadCors(x.src)));
    parts.forEach((x, i) =>
      g.drawImage(ims[i], 0, (x.top - y0) / SCALE, COLS, x.h / SCALE));
    const d = g.getImageData(0, 0, COLS, rows).data;
    const out = new Float32Array(COLS * rows);
    for (let i = 0; i < out.length; i++) out[i] = (d[4 * i] + d[4 * i + 1] + d[4 * i + 2]) / 3;
    return { rows, data: out, y0 };
  }
  // Best delta in [-RANGE, RANGE] around `guess` comparing a window centred at s.
  async function pictureDelta(es, en, s, guess) {
    const WIN = 800, RANGE = 1200;
    const a = await strip(es, s - WIN / 2, s + WIN / 2);
    const b = await strip(en, s + guess - WIN / 2 - RANGE, s + guess + WIN / 2 + RANGE);
    let best = Infinity, bestD = null, at0 = Infinity;
    const aOff = 0;
    for (let off = 0; off + a.rows <= b.rows; off++) {
      let err = 0;
      for (let i = 0; i < a.data.length; i += 3) err += Math.abs(a.data[i] - b.data[off * COLS + i]);
      err /= a.data.length / 3;
      const delta = b.y0 + off * SCALE - (a.y0 + aOff);
      if (Math.abs(delta - guess) < SCALE) at0 = Math.min(at0, err);
      if (err < best) { best = err; bestD = delta; }
    }
    // keep the guess unless the pictures clearly prefer another spot
    if (bestD === null || best > 40 || at0 - best < 1.5) return guess;
    return bestD;
  }

  // ---- overlay ------------------------------------------------------------
  const css = document.createElement('style');
  css.textContent = `
    #_imageList, #_viewer, #_imageList img, #_viewer img { touch-action: manipulation; }
    #wtb-ov { position: fixed; inset: 0; z-index: 2147483646; background: #fff;
      overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain;
      touch-action: pan-y pinch-zoom; }
    #wtb-ov .col { position: relative; }
    #wtb-ov img { display: block; width: 100%; height: auto; }
    #wtb-bar { position: fixed; top: 10px; right: 10px; z-index: 2147483647; display: flex; gap: 6px;
      font: 600 15px -apple-system, system-ui, sans-serif; }
    #wtb-bar > * { background: rgba(20,20,20,.82); color: #fff; border: 0; border-radius: 18px;
      padding: 8px 13px; line-height: 20px; }
    #wtb-bar .tag { background: #00a2ff; }
    #wtb-mark { position: fixed; left: 0; width: 14px; height: 3px; background: #ff3b30;
      z-index: 2147483647; pointer-events: none; transition: opacity 1.5s 1.5s; }
    #wtb-toast { position: fixed; left: 50%; bottom: 30px; transform: translateX(-50%);
      background: rgba(20,20,20,.88); color: #fff; padding: 10px 16px; border-radius: 18px;
      font: 500 15px -apple-system, system-ui, sans-serif; z-index: 2147483647; max-width: 85vw; }
  `;
  document.head.appendChild(css);
  // Desktop site on a phone is drawn shrunk; scale our buttons back up to finger size.
  const uiZoom = () => Math.max(1, Math.min(4, window.innerWidth / (screen.width || window.innerWidth)));

  // Desktop site on a phone/iPad: the 800px comic sits in a ~1000-1400px page that is
  // shrunk to the screen, so it looks tiny. Stretch the comic column to the full page width.
  const list = document.getElementById('_imageList');
  if (list && location.hostname.startsWith('www.') && window.innerWidth > (screen.width || 9999) * 1.15) {
    const wide = document.createElement('style');
    wide.textContent = `#_imageList img { width: 100% !important; height: auto !important; max-width: none !important; }`;
    document.head.appendChild(wide);
    // ancestors that clip overflow would cut the widened column
    for (let el = list.parentElement; el && el !== document.body; el = el.parentElement)
      if (getComputedStyle(el).overflow !== 'visible') el.style.overflow = 'visible';
    const fit = () => {
      list.style.cssText = '';
      const W = Math.max(document.documentElement.scrollWidth, document.documentElement.clientWidth, window.innerWidth);
      const L = list.getBoundingClientRect().left + window.scrollX;
      list.style.cssText = `position:relative; left:${-L}px; width:${W}px; max-width:none; padding:0; margin-left:0; margin-right:0;`;
      // keep the proportions the page declares (positions are computed from them)
      for (const im of list.querySelectorAll('img')) {
        const w = +im.getAttribute('width'), h = +im.getAttribute('height');
        if (w && h) im.style.aspectRatio = `${w} / ${h}`;
      }
    };
    // refit while the rest of the page settles, keeping the panel on screen in place
    const refit = () => {
      if (open) return;
      const anchor = pageImages().find((x) => x.el.getBoundingClientRect().bottom > 0);
      const before = anchor && anchor.el.getBoundingClientRect();
      const frac = before ? -before.top / before.height : 0;
      fit();
      if (anchor) {
        const r = anchor.el.getBoundingClientRect();
        window.scrollBy(0, r.top + frac * r.height);
      }
    };
    fit();
    window.addEventListener('load', refit);
    setTimeout(refit, 1500);
    setTimeout(refit, 4000);
    window.addEventListener('orientationchange', () => setTimeout(refit, 400));
  }

  function toast(msg, ms = 2500) {
    document.getElementById('wtb-toast')?.remove();
    const t = document.createElement('div');
    t.id = 'wtb-toast'; t.textContent = msg;
    t.style.zoom = uiZoom();
    document.body.appendChild(t);
    setTimeout(() => t.remove(), ms);
  }

  // ---- ➕: save the panel you read as a place in Memory Journeys --------------
  // Opens memory-journeys.com/quick-add, which saves the picture with the user's own login and
  // closes itself. The picture goes only to that page (postMessage with its exact origin).
  // Pictures go only to memory-journeys.com. For testing the app on your own computer, the
  // address can be switched to a local one (localStorage wtBilingual:mj = http://localhost:3000).
  const MJ_LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
  const MJ = MJ_LOCAL.test(localStorage.getItem(LS + 'mj') || '') ? localStorage.getItem(LS + 'mj') : 'https://www.memory-journeys.com';
  const seriesName = () => (document.title.split('|').pop() || '').trim() || 'Webtoon';

  // What was on screen around the tap, in the strip you read (source px), as a JPEG.
  async function panelBlob(es, s0, clientY, colScale) {
    const W = es[0].w;
    let y0 = s0 - clientY / colScale;
    let y1 = s0 + (window.innerHeight - clientY) / colScale;
    const maxH = W * 1.6; // keep it card-shaped: at most 1.6 x as tall as wide, centred on the tap
    if (y1 - y0 > maxH) { y0 = s0 - maxH / 2; y1 = s0 + maxH / 2; }
    y0 = Math.max(0, y0);
    const c = document.createElement('canvas');
    c.width = W; c.height = Math.round(y1 - y0);
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    const parts = es.filter((x) => x.top + x.h > y0 && x.top < y1);
    const ims = await Promise.all(parts.map((x) => loadCors(x.src)));
    parts.forEach((x, i) => g.drawImage(ims[i], 0, x.top - y0, W, x.h));
    return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
  }

  function quickAdd(es, s0, clientY, colScale) {
    const win = window.open(MJ + '/quick-add', '_blank'); // must happen inside the tap
    if (!win) { toast('Safari blocked the Memory Journeys tab.'); return; }
    const blob = panelBlob(es, s0, clientY, colScale);
    let sent = false;
    const timer = setTimeout(() => { done(); if (!sent) toast('Memory Journeys did not answer. Signed in there?', 4000); }, 30000);
    function done() { clearTimeout(timer); window.removeEventListener('message', onMsg); }
    async function onMsg(e) {
      if (e.origin !== MJ || e.source !== win || !e.data) return;
      if (e.data.type === 'mj-quick-add:ready' && !sent) {
        sent = true;
        try {
          win.postMessage({ type: 'mj-quick-add', v: 1, journey: seriesName(), name: 'EP ' + episodeNo, image: await blob }, MJ);
        } catch (err) { done(); toast('Could not cut out the panel.'); }
      } else if (e.data.type === 'mj-quick-add:done') {
        done();
        toast((e.data.ok ? '✓ ' : '✗ ') + (e.data.message || ''), 3000);
      }
    }
    window.addEventListener('message', onMsg);
  }

  let open = null; // { ov, bar, mark, s0, clientY, en, es, colScale, colLeft }

  function enYAtClient(o, clientY) {
    return (o.ov.scrollTop + clientY) / o.colScale;
  }

  async function openAt(clientX, clientY) {
    const enTitle = targetTitle();
    if (!enTitle) return;
    const es = pageImages();
    if (!es.length) return;
    // which picture did we tap, and where on it
    let hit = es.find((x) => {
      const r = x.el.getBoundingClientRect();
      return clientY >= r.top && clientY < r.bottom;
    });
    if (!hit) return;
    const r = hit.el.getBoundingClientRect();
    const s0 = hit.top + ((clientY - r.top) * hit.h) / r.height;
    const colScale = r.width / hit.w; // screen px per source px
    const colLeft = r.left;

    let en;
    try { en = await englishImages(enTitle); }
    catch (e) { toast('Could not load the ' + targetName() + ' episode.'); return; }
    if (!en.length) { toast(targetName() + ' episode ' + episodeNo + ' is not readable here (locked?).'); return; }

    const ov = document.createElement('div');
    ov.id = 'wtb-ov';
    const col = document.createElement('div');
    col.className = 'col';
    col.style.cssText = `margin-left:${colLeft}px; width:${r.width}px;`;
    for (const x of en) {
      const im = document.createElement('img');
      im.src = x.src;
      im.loading = 'lazy';
      im.decoding = 'async';
      im.referrerPolicy = 'origin';
      im.style.aspectRatio = `${x.w} / ${x.h}`;
      col.appendChild(im);
    }
    ov.appendChild(col);

    const bar = document.createElement('div');
    bar.id = 'wtb-bar';
    bar.innerHTML = `<button class="tag" title="Second language: tap to change">${TARGET_LANG.toUpperCase()}</button><button class="add" title="Save this panel to Memory Journeys">➕</button><button class="pin" title="Save: this now matches where I tapped">📌 Fix</button><button class="x">✕</button>`;
    const mark = document.createElement('div');
    mark.id = 'wtb-mark';
    mark.style.top = clientY - 1 + 'px';
    bar.style.zoom = uiZoom();
    mark.style.zoom = uiZoom();
    mark.style.top = (clientY - 1) / uiZoom() + 'px';

    document.body.append(ov, bar, mark);
    document.documentElement.style.overflow = 'hidden';

    const manual = manualDelta(s0);
    const startDelta = manual ?? 0;
    const place = (delta) => { ov.scrollTop = (s0 + delta) * colScale - clientY; };
    place(startDelta);
    requestAnimationFrame(() => (mark.style.opacity = '0.35'));

    open = { ov, bar, mark, s0, clientY, en, es, colScale, touched: false };
    ov.addEventListener('touchstart', () => (open && (open.touched = true)), { passive: true });
    ov.addEventListener('wheel', () => (open && (open.touched = true)), { passive: true });
    bar.querySelector('.x').onclick = close;
    bar.querySelector('.add').onclick = () => quickAdd(es, s0, clientY, colScale);
    bar.querySelector('.tag').onclick = () => chooseTarget();
    bar.querySelector('.pin').onclick = () => {
      if (!open) return;
      const d = enYAtClient(open, open.clientY) - open.s0;
      saveAnchor(open.s0, Math.round(d));
      toast('Alignment saved for this episode.');
    };

    // fine-tune from the pictures, unless the user saved anchors or already scrolled
    if (manual === null) {
      pictureDelta(es, en, s0, 0).then((d) => {
        if (open && open.ov === ov && !open.touched && d !== 0) place(d);
      }).catch(() => {});
    }
  }

  function close() {
    if (!open) return;
    const o = open;
    open = null;
    // bring the page you read to where the second language was left
    const e = enYAtClient(o, o.clientY);
    const d = manualDelta(o.s0) ?? 0;
    const s = e - d;
    const hit = o.es.find((x) => s >= x.top && s < x.top + x.h) || o.es[o.es.length - 1];
    o.ov.remove(); o.bar.remove(); o.mark.remove();
    document.documentElement.style.overflow = '';
    const r = hit.el.getBoundingClientRect();
    const yOnScreen = r.top + ((s - hit.top) * r.height) / hit.h;
    window.scrollBy(0, yOnScreen - o.clientY);
  }

  // ---- gestures -----------------------------------------------------------
  let last = null, lastFire = 0;
  function onTap(x, y, ev) {
    const now = Date.now();
    if (last && now - last.t < 350 && Math.hypot(x - last.x, y - last.y) < 40) {
      last = null;
      if (now - lastFire < 600) return;
      lastFire = now;
      if (ev && ev.cancelable) ev.preventDefault();
      if (open) close();
      else if (ev.target.closest('#_imageList, #_viewer')) openAt(x, y);
      return;
    }
    last = { t: now, x, y };
  }
  let moved = false, start = null;
  document.addEventListener('touchstart', (e) => {
    moved = e.touches.length > 1;
    start = e.touches[0] && { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true, capture: true });
  document.addEventListener('touchmove', (e) => {
    const t = e.touches[0];
    if (!start || !t || Math.hypot(t.clientX - start.x, t.clientY - start.y) > 12) moved = true;
  }, { passive: true, capture: true });
  document.addEventListener('touchend', (e) => {
    if (moved || e.changedTouches.length !== 1 || e.touches.length) return;
    const t = e.changedTouches[0];
    onTap(t.clientX, t.clientY, e);
  }, { passive: false, capture: true });
  // mouse / trackpad
  document.addEventListener('dblclick', (e) => {
    if (Date.now() - lastFire < 600) return;
    lastFire = Date.now();
    if (open) close();
    else if (e.target.closest('#_imageList, #_viewer')) openAt(e.clientX, e.clientY);
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
})();
