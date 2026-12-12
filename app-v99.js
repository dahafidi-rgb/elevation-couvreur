(() => {
  'use strict';
  /* =====================================================================
     ÉLÉVATION
     - La maison, le jardin, le ciel : la photo nette (assets/villa.jpg), toujours.
     - Le petit toit qui s'ouvre : les images de la vidéo, posées par-dessus (assets/m ou assets/s).
     - Le toit se joue tout seul dès qu'on fait défiler un peu.
     - Chaque rubrique du menu est une page à part.
     Unité de temps du défilement : 1 u = une hauteur d'écran.
     ===================================================================== */
  const IW = 3854, IH = 2152;                               // espace de travail (celui de la vidéo)
  const PH = { s: 0.703699, tx: 18.974, ty: 12.509 };       // photo 2752x1536 -> espace de travail : v = (p - t) / s
  const p2v = (x, y) => [(x - PH.tx) / PH.s, (y - PH.ty) / PH.s];
  const BOX = { x: 120, y: 0, w: 2160, h: 1340 };           // zone du petit toit dans l'espace de travail
  const LAST = 114;                                         // dernière image : toit grand ouvert
  const FPS_OPEN = 48, FPS_CLOSE = 60;                      // ouverture vive : on ne s'attarde pas sur les images intermédiaires
  const LAYERS_RIGHT = 1885;                                // bord droit des couches
  // repère de chaque couche (toit ouvert) : près du texte sur grand écran, au milieu du pan sur écran haut
  const MARK_W = [[1560, 235], [1620, 415], [1600, 590], [1600, 745], [1590, 895], [1560, 1050]];
  const MARK_T = [[900, 215], [900, 385], [900, 585], [900, 750], [900, 935], [900, 1140]];   // milieu de chaque couche

  const Z = {
    heroOut: [0.015, 0.07],
    openAt: 0.035,                // premier geste : le toit s'ouvre en entier
    closeAt: 1.4,                 // on a lu les couches : le toit se referme
    zoom: [1.5, 3.4],             // plongée dans l'ardoise du petit toit, lente et profonde
    dark: [2.0, 3.0],             // l'image s'assombrit pendant le zoom
    textIn: [2.15, 3.25],         // la suite s'écrit pendant le zoom, ligne après ligne
    holdU: 0.9,                   // pendant l'ouverture, la page ne descend pas plus bas que ça
    // >>> emplacement prévu pour une cinématique 3D : après le zoom <<<
    total: 3.7
  };
  const Z_ORDI = { ...Z };
  // téléphone : ouverture, 2 swipes sur les couches, fermeture, puis le zoom
  const Z_TEL = { ...Z, closeAt: 0.6, zoom: [0.7, 2.6], dark: [1.2, 2.2], textIn: [1.35, 2.45], total: 2.95 };
  const _t = p2v(540, 575); const TARGET = { x: _t[0], y: _t[1], w: 520 / PH.s, h: 293 / PH.s };   // le pan d'ardoise du petit toit

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (x, a, b) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  const easeInOut = u => u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
  const lerp = (a, b, t) => a + (b - a) * t;
  const $ = id => document.getElementById(id);
  const SIMPLE = document.body.classList.contains('simple');   // version simple : pas de toit qui s'ouvre, la page défile normalement
  const REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const canvas = $('c'), ctx = canvas.getContext('2d', { alpha: false });
  const scene = $('cine'), stage = $('stage');
  const ovHero = $('ovHero'), ovNext = $('ovNext'), ovPick = $('ovPick'), topBar = $('top'), dock = $('dock'), lay = $('lay');
  const items = [...document.querySelectorAll('#layList li')], layHead = lay.querySelector('.lay-head');
  const marksBox = $('marks');
  // flèches : un trait fin de chaque couche vers son texte
  const ARROW = (location.search.match(/arrow=([abc])/) || [, 'c'])[1];
  const NS = 'http://www.w3.org/2000/svg';
  const dly = i => `--d:${(i * 0.07).toFixed(2)}s`;
  marksBox.innerHTML = `<svg xmlns="${NS}"><defs>${MARK_W.map((_, i) => `<linearGradient id="g${i}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#f4f1ec" stop-opacity=".95"/><stop offset="1" stop-color="#f4f1ec" stop-opacity=".25"/></linearGradient>`).join('')}</defs>` +
    MARK_W.map((_, i) => `<g style="${dly(i)}"><path class="ln" pathLength="1"/><g class="pt"></g></g>`).join('') + `</svg>`;
  const svg = marksBox.querySelector('svg'), leads = [...svg.querySelectorAll('.ln')], heads = [...svg.querySelectorAll('.pt')], grads = [...svg.querySelectorAll('linearGradient')];
  const nextEls = [...ovNext.querySelectorAll('[data-in]')];
  // 10 déc. : les noms des couches sont retirés ; un seul texte fixe à la place (version choisie par ?cote=a|b|c)
  const sideBox = $('side'), SIDE = (location.search.match(/cote=([abc])/) || [, 'b'])[1];
  sideBox.querySelectorAll('.side-v').forEach(v => { if (v.dataset.v !== SIDE) v.remove(); });
  const sideEls = [...sideBox.querySelectorAll('.side-v > h2, li, .side-v > p, .pf')];
  // 12 déc. : points forts version A : un grand mot à la fois ; démarre une fois le toit ouvert, puis tout seul toutes les 4 s
  const pf = $('pf'), pfIts = pf ? [...pf.querySelectorAll('.pf-it')] : [], pfSegs = pf ? [...pf.querySelectorAll('.pf-s')] : [], pfN = $('pfN');
  let pfI = 0, pfAuto = false, pfT0 = 0, pfRaf = 0;
  const PF_MS = 4000;   // 4 s par point : le temps de lire la phrase
  function pfShow(i, f) {
    if (!pf) return;
    if (i !== pfI) { pfIts.forEach((e, k) => e.classList.toggle('on', k === i)); pfI = i; pfN.textContent = '0' + (i + 1); }
  pfSegs.forEach((sg, k) => { sg.classList.toggle('done', k < i); sg.classList.toggle('cur', k === i); sg.style.setProperty('--f', k < i ? 1 : k === i ? f.toFixed(3) : 0); });
  }
  function pfLoop(now) {
    if (!pfAuto) return;
    const f = (now - pfT0) / PF_MS;
    if (f < 1) pfShow(pfI, f);
    else if (pfI < pfIts.length - 1) { pfT0 = now; pfShow(pfI + 1, 0); }
    else { pfShow(pfI, 1); pfRaf = 0; return; }   // le 5e point reste affiché ; le geste suivant referme le toit
    pfRaf = requestAnimationFrame(pfLoop);
  }
  function pfStart() { if (pfAuto || !pf) return; pfAuto = true; pfT0 = performance.now(); pfShow(0, 0); if (!REDUCED) pfRaf = requestAnimationFrame(pfLoop); else pfShow(pfI, 1); }
  function pfStop() { pfAuto = false; cancelAnimationFrame(pfRaf); pfRaf = 0; }
  function pfGo(k) { pfT0 = performance.now(); pfShow(k, 0); if (!pfRaf && !REDUCED) pfRaf = requestAnimationFrame(pfLoop); }
  // 12 déc. soir : « premiers signes » : un chiffre à la fois ; chaque geste de défilement (molette, doigt, clavier) passe au suivant,
  // après le 4e le geste suivant continue la page ; en remontant on revient au précédent. On peut aussi toucher un segment.
  const ka = $('ka'), kaIts = ka ? [...ka.querySelectorAll('.ka-it')] : [], kaSegs = ka ? [...ka.querySelectorAll('.ka-s')] : [];
  let kaI = 0;
  function kaShow(k) {
    if (!ka) return;
    kaI = Math.max(0, Math.min(kaIts.length - 1, k));
    kaIts.forEach((e, n) => e.classList.toggle('on', n === kaI));
    kaSegs.forEach((s, n) => { s.classList.toggle('cur', n === kaI); s.classList.toggle('done', n < kaI); s.style.setProperty('--f', n <= kaI ? 1 : 0); });
  }
  // rend true si le geste a servi à changer de chiffre (donc la scène ne bouge pas)
  function kaStep(d) {
    if (!ka || LABS[st.stage] !== 'texte') return false;
    if (d > 0 && kaI < kaIts.length - 1) { kaShow(kaI + 1); return true; }
    if (d < 0 && kaI > 0) { kaShow(kaI - 1); return true; }
    return false;
  }
  kaSegs.forEach((s, k) => s.addEventListener('click', e => { e.stopPropagation(); kaShow(k); }));
  if (ka) ['touchstart', 'touchend', 'pointerdown'].forEach(ev => ka.querySelector('.ka-seg').addEventListener(ev, e => e.stopPropagation(), { passive: true }));
  pfSegs.forEach((sg, k) => sg.addEventListener('click', e => { e.stopPropagation(); if (pfAuto) pfGo(k); }));

  lay.hidden = true; marksBox.hidden = true;
  items.forEach((li, i) => li.style.setProperty('--d', (i * 0.3).toFixed(2) + 's'));   // un texte après l'autre, pendant que les couches sortent

  /* ---------- icônes (Lucide, licence ISC) ---------- */
  let ICONS = {};
  function placeIcons(root) { (root || document).querySelectorAll('i[data-icon]').forEach(el => { const s = ICONS[el.dataset.icon]; if (s && !el.innerHTML) el.innerHTML = s; }); }

  /* ---------- images ---------- */
  let villa = null, hiImg = null, ready = false, page = 'accueil';
  const blobs = new Array(LAST + 1).fill(null);
  // mesure des sauts d'images (outil de vérification, éteint)
  const DBG = { ms: 0, nr: 0, on: false, last: 0, n: 0, max: 0, big: 0, f: 0, t: 0, el: null };
  const bm = new Map(), pend = new Set(); window.__bm = bm; let ovA = 1, fastDraw = false;
  let SET = 's2', AHEAD = 26;
  const bar = $('bar');
  const loadImg = url => new Promise((res, rej) => { const im = new Image(); im.onload = () => (im.decode ? im.decode().then(() => res(im), () => res(im)) : res(im)); im.onerror = () => rej(new Error(url)); im.src = url; });
  const pad3 = n => String(n).padStart(3, '0');
  const bad = new Set(); let dlDone = false, dlCount = 0;   // images illisibles ; téléchargement du toit terminé ; nombre d'images reçues
  const gone = k => bad.has(k) || (dlDone && !blobs[k]);
  function decode(k) {
    if (k < 1 || k > LAST || bm.has(k) || pend.has(k) || !blobs[k] || bad.has(k)) return;
    pend.add(k);
    const T0 = performance.now();
    const done = b => { pend.delete(k); bm.set(k, b); if (window.__M) { const ms = performance.now() - T0; __M.dec++; __M.decMs += ms; if (ms > __M.decMax) __M.decMax = ms; if (bm.size > __M.peak) __M.peak = bm.size; } request(); };
    if (window.createImageBitmap) createImageBitmap(blobs[k]).then(done, () => { pend.delete(k); bad.add(k); });   // images en pleine taille, jamais réduites
    else { const im = new Image(); im.onload = () => done(im); im.src = URL.createObjectURL(blobs[k]); }
  }
  function windowAround(k, dir) {
    if (GS) { prefetch(k, dir); return; }
    const a = dir >= 0 ? k - 5 : k - AHEAD, b = dir >= 0 ? k + AHEAD : k + 5;
    for (let j = Math.max(1, a); j <= Math.min(LAST, b); j++) decode(j);
    for (const key of bm.keys()) if (key < a - 2 || key > b + 2) { const x = bm.get(key); if (x.close) x.close(); bm.delete(key); }
  }

  /* ---------- caméra ---------- */
  let W = 1, H = 1, dpr = 1;
  function fullView() {
    const r = W / H, ir = IW / IH;
    if (r >= ir) { const vh = IW / r; return { x: 0, y: clamp((IH - vh) / 2 - 40, 0, IH - vh), w: IW, h: vh }; }
    const vw = IH * r; const vx = r >= 1.2 ? Math.min(IW / 2 - vw / 2, 170) : 150;
    return { x: clamp(vx, 0, IW - vw), y: 0, w: vw, h: IH };
  }
  function targetView() {
    const r = W / H, tr = TARGET.w / TARGET.h; let tw, th; const cx = TARGET.x + TARGET.w / 2, cy = TARGET.y + TARGET.h / 2;
    if (r >= tr) { tw = TARGET.w; th = tw / r; } else { th = Math.min(IH, TARGET.h * Math.pow(tr / r, 0.5)); tw = th * r; }
    return { x: clamp(cx - tw / 2, 0, IW - tw), y: clamp(cy - th / 2, 0, IH - th), w: tw, h: th };
  }
  function mix(a, b, z) {
    const w = Math.exp(lerp(Math.log(a.w), Math.log(b.w), z)), h = w * (b.h / b.w);
    // le centre glisse au même rythme que l'échelle : à l'écran, le zoom avance à vitesse régulière, sans coup d'accélérateur à la fin
    const r = b.w / a.w, s = Math.abs(1 - r) < 1e-4 ? z : (1 - Math.pow(r, z)) / (1 - r);
    const cx = lerp(a.x + a.w / 2, b.x + b.w / 2, s), cy = lerp(a.y + a.h / 2, b.y + b.h / 2, s);
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  }
  const SHIFT = 0;   // 12 déc. : la barre du haut est transparente, la photo monte jusqu’en haut de l’écran (plus de bande noire sous le logo)
  function cameraAt(u, openness) {
    const a = fullView();
    // fenêtre large et basse : la vue monte avec le toit pour que la couche du haut reste à l'écran
    if (a.y > 0) a.y *= 1 - easeInOut(clamp(openness, 0, 1));
    // téléphone : quand le toit s'ouvre, toute l'image descend sous l'en-tête pour que le haut du toit reste visible
    if (W < 900 && H > W) a.y -= ((H >= 720 ? Math.min(130, H * 0.13) : H * 0.05) * a.w / W) * SHIFT * easeInOut(clamp(openness, 0, 1));
    if (u < Z.zoom[0]) return a;
    const closed = 1 - clamp(openness * 3, 0, 1);              // on ne zoome que lorsque le toit est refermé
    return mix(a, targetView(), easeInOut(clamp((u - Z.zoom[0]) / (Z.zoom[1] - Z.zoom[0]), 0, 1)) * closed);
  }

  /* ---------- état ---------- */
  let play = 0, camU = 0, lastT = 0, running = false;
  let locked = false, lockDone = false, prevU = 0, txtU = 0;   // txtU : avancée des textes de la suite, jamais d'un coup     // la page se bloque sur les couches le temps qu'elles s'affichent
  let phase = '', hiA = 0, openSince = 0, veil = 0, heroV = 1, dive = 0, armed = false, armedAt = 0, stallAt = 0;
  function progressU() { const max = scene.offsetHeight - window.innerHeight; return clamp(window.scrollY / Math.max(1, max), 0, 1) * Z.total; }

  /* ---------- rendu ---------- */
  function drawVilla() { ctx.save(); ctx.transform(1 / PH.s, 0, 0, 1 / PH.s, -PH.tx / PH.s, -PH.ty / PH.s); ctx.drawImage(villa, 0, 0); ctx.restore(); }
  let blurC = null, maskC = null;
  function render(u, k, camO) {
    const T0 = performance.now();
    const cam = camO || cameraAt(u, play / LAST), s = W * dpr / cam.w;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = '#0b0c0e'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    // pendant le mouvement : lissage rapide (le lissage « high » coûte cher à chaque image) ; à l'arrêt : qualité maximale
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';   // qualité maximale tout le temps, mouvement compris
    ctx.setTransform(s, 0, 0, s, -cam.x * s, -cam.y * s);
    drawVilla();
    if (k > 0) {
      // une seule image du toit à la fois, jamais de mélange entre deux images
      let a = k; while (a > 0 && !bm.has(a)) a--;
      window.__drawn = a;
      if (DBG.on && GS) { if (DBG.last > 0 && a > 0 && a !== DBG.last) { const j = Math.abs(a - DBG.last); DBG.n++; const now = performance.now(); if (!DBG.t0) DBG.t0 = now; DBG.t1 = now; DBG.r0 = DBG.r0 || DBG.f; DBG.r1 = DBG.f; if (j > DBG.max) DBG.max = j; if (j > 2) DBG.big++; } DBG.last = a; DBG.f++; }
      if (a > 0 && !(hiA >= 1 && hiImg && k === LAST)) ctx.drawImage(bm.get(a), BOX.x, BOX.y, BOX.w, BOX.h);
      if (hiA > 0 && hiImg && k === LAST) { ctx.globalAlpha = hiA; ctx.drawImage(hiImg, BOX.x, BOX.y, BOX.w, BOX.h); ctx.globalAlpha = 1; }
    }
    // voiles de lecture : en haut pour le logo, en bas ou à droite sous les textes
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (cam.y < 0) {   // 12 déc. : JAMAIS de bande noire sous le logo : le haut de la photo est prolongé (rangée du haut étirée et floutée) au lieu d'un fond noir
      const eD = Math.ceil((-PH.ty / PH.s - cam.y) * s) + Math.round(4 * dpr), cw = canvas.width;
      if (eD > 2 && eD < canvas.height - 12) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        // reflet du haut de la photo, réduit puis agrandi (flou doux sans bord sombre)
        const sw = Math.max(8, Math.round(cw / 24)), sh = Math.max(4, Math.round(eD / 24));
        const tmp = blurC || (blurC = document.createElement('canvas')); tmp.width = sw; tmp.height = sh; const t = tmp.getContext('2d');
        t.imageSmoothingQuality = 'high'; t.translate(0, sh); t.scale(1, -1); t.drawImage(canvas, 0, eD + 6 * dpr, cw, eD, 0, 0, sw, sh);
        // raccord fondu sur 28 px (masque en dégradé) : aucune ligne nette entre le reflet et la photo
        const F = Math.round(56 * dpr), m = maskC || (maskC = document.createElement('canvas')); m.width = cw; m.height = eD + F;
        const mc = m.getContext('2d'); mc.imageSmoothingQuality = 'high'; mc.drawImage(tmp, 0, 0, sw, sh, 0, 0, cw, eD + F);
        const g = mc.createLinearGradient(0, eD, 0, eD + F); g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
        mc.globalCompositeOperation = 'destination-in'; mc.fillStyle = g; mc.fillRect(0, 0, cw, eD + F);
        ctx.drawImage(m, 0, 0);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const tall = stage.classList.contains('tall');
    { const g = ctx.createLinearGradient(0, 0, 0, 150); g.addColorStop(0, 'rgba(11,12,14,.5)'); g.addColorStop(1, 'rgba(11,12,14,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, 150); }
    const bottom = Math.max(heroV * 0.66, tall ? veil * 0.92 : 0), right = tall ? 0 : veil * 0.76;
    if (bottom > 0.004) {
      if (tall && veil > heroV && tallTop) {     // téléphone, toit ouvert : le toit reste clair, le fond s'assombrit seulement sous lui, là où est la liste
        const y0 = Math.max(0, tallTop - 120), y1 = tallTop + 70, g = ctx.createLinearGradient(0, y0, 0, y1), A = veil * 0.9;
        [[0, 0], [0.25, 0.1], [0.5, 0.42], [0.75, 0.8], [1, 1]].forEach(([t, k]) => g.addColorStop(t, `rgba(11,12,14,${(A * k).toFixed(3)})`));
        ctx.fillStyle = g; ctx.fillRect(0, y0, W, y1 - y0); ctx.fillStyle = `rgba(11,12,14,${A.toFixed(3)})`; ctx.fillRect(0, y1, W, H - y1);
      } else { const y0 = H * 0.3; const g = ctx.createLinearGradient(0, y0, 0, H); g.addColorStop(0, 'rgba(11,12,14,0)'); g.addColorStop(0.45, `rgba(11,12,14,${(bottom * 0.86).toFixed(3)})`); g.addColorStop(1, `rgba(11,12,14,${bottom.toFixed(3)})`); ctx.fillStyle = g; ctx.fillRect(0, y0, W, H - y0); }
    }
    if (right > 0.004) { const x0 = Math.min(W * 0.44, layLeft - 160); const g = ctx.createLinearGradient(x0, 0, layLeft - 20, 0); g.addColorStop(0, 'rgba(11,12,14,0)'); g.addColorStop(1, `rgba(11,12,14,${right.toFixed(3)})`); ctx.fillStyle = g; ctx.fillRect(x0, 0, W - x0, H); }
    // plongée : l'ardoise s'assombrit pour porter le texte qui arrive
    if (dive > 0.004) { ctx.fillStyle = `rgba(11,12,14,${(dive * 0.74).toFixed(3)})`; ctx.fillRect(0, 0, W, H); }
    if (DBG.on) { DBG.ms += performance.now() - T0; DBG.nr++; }
  }
  function setOp(el, v) { el.style.opacity = v; el.style.visibility = v > 0.001 ? 'visible' : 'hidden'; }

  /* ---------- placement des textes et des repères des couches ---------- */
  let layLeft = 0, tallTop = 0;
  // textes de l'étape « toit refermé » : réduits juste assez pour tenir entre l'en-tête et le bas de l'écran
  function fitNext() {
    const w = ovNext.querySelector('.wrap'); if (!w) return;
    w.style.zoom = '';
    const avail = H - 72 - (W <= 700 ? 58 : 0) - 14;
    let z = 1;
    while (z > 0.62 && w.getBoundingClientRect().height > avail) { z -= 0.04; w.style.zoom = z.toFixed(2); }
  }
  function layout() {
    layoutLayers();
    const wide = !stage.classList.contains('tall');
    sideBox.classList.toggle('wide', wide);
    if (wide) { tallTop = 0; return; }
    tallTop = sideBox.offsetTop;     // téléphone : le fond s'assombrit sous le toit, là où est le texte
  }
  function layoutLayers() {
    const cam = cameraAt(0, 1), sc = W / cam.w, sx = (LAYERS_RIGHT - cam.x) * sc;
    const padPx = Math.max(20, Math.min(64, W * 0.04));
    const left = Math.max(sx + (W < 1200 ? 70 : 90), W * 0.54), cw = Math.min(520, W - left - padPx);
    const wide = W >= 900 && cw >= 260;
    layLeft = wide ? left : W;
    stage.classList.toggle('tall', !wide);
    lay.classList.remove('dense', 'tight'); layHead.style.visibility = '';
    if (!wide) {             // téléphone : le point au milieu de sa couche, le nom juste à sa gauche
      const tp = MARK_T.map(([x, y]) => [Math.min((x - cam.x) * sc, W - 26), (y - cam.y) * sc]);
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H);
      tp.forEach(([px, py], i) => {
        leads[i].setAttribute('d', '');
        heads[i].innerHTML = `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="6" fill="rgba(11,12,14,.35)" stroke="#f4f1ec" stroke-width="1.6"/>`;
        const li = items[i], b = li.querySelector('b');
        li.style.left = ''; li.style.right = (W - px + 15) + 'px'; li.style.top = (py - b.offsetHeight / 2) + 'px';
      });
      items[6].style.left = ''; items[6].style.right = ''; items[6].style.top = '';
      // un nom ne sort jamais de l'écran ni ne passe sous le logo : sinon il passe à droite de son point
      const brR = topBar.querySelector('.brand').getBoundingClientRect(), tb = brR.bottom + 2, br = brR.right;   // le logo lui-même, pas toute la barre
      items.forEach(li => { li.style.textAlign = ''; });
      const okL = tp.map(([px], i) => { const l = px - 15 - items[i].offsetWidth, t = parseFloat(items[i].style.top); return l >= 8 && !(t < tb && t + items[i].offsetHeight > brR.top && l < br + 8); });   // chevauche vraiment le logo ?
      const okR = tp.map(([px], i) => px + 15 + items[i].offsetWidth <= W - 8);
      const allR = okL.includes(false) && okR.every(Boolean);      // tous du même côté quand c'est possible, pour rester lisible
      tp.forEach(([px], i) => {
        if (okL[i] && !allR) return;
        const li = items[i];
        if (!allR && !okR[i] && px - 15 - li.offsetWidth >= 8) { li.style.top = (tb + 2) + 'px'; return; }   // sous l'en-tête plutôt que sous le logo
        li.style.right = ''; li.style.textAlign = 'left';
        li.style.left = (allR || okR[i] ? px + 15 : 8) + 'px';
      });
      // écran bas (téléphone couché) : le titre et la liste du bas ne recouvrent jamais les noms des couches
      lay.classList.remove('noextra');
      const lowest = Math.max(...items.slice(0, 6).map(li => parseFloat(li.style.top) + li.offsetHeight));
      if (layHead.offsetTop < lowest + 10) lay.classList.add('noextra');
      if (layHead.offsetTop < lowest + 10) layHead.style.visibility = 'hidden';
      tallTop = layHead.style.visibility === 'hidden' ? 0 : layHead.offsetTop;
      fitNext();
      return;
    }
    items.forEach(li => { li.style.left = ''; li.style.right = ''; });
    const pts = MARK_W.map(([x, y]) => [(x - cam.x) * sc, (y - cam.y) * sc]);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H);
    stage.style.setProperty('--cx', left + 'px'); stage.style.setProperty('--cw', cw + 'px');
    // chaque texte à la hauteur de sa couche
    let step = 1e9; for (let i = 1; i < 6; i++) step = Math.min(step, pts[i][1] - pts[i - 1][1]);
    lay.classList.toggle('dense', step < 50);
    items.forEach((li, i) => { if (i < 6) { const b = li.querySelector('b'); li.style.top = (pts[i][1] - b.offsetHeight / 2) + 'px'; } });
    // « Aussi dans votre toit » : en bas à gauche, sur l'image, pour libérer la colonne de droite (demandé le 5 déc.)
    items[6].style.top = ''; items[6].style.left = padPx + 'px';
    stage.style.setProperty('--bw', Math.max(320, Math.min(620, left - padPx - 70)) + 'px');
    const endY = parseFloat(items[5].style.top) + items[5].offsetHeight + 24;
    if (endY > layHead.offsetTop) lay.classList.add('tight');
    if (endY > layHead.offsetTop) layHead.style.visibility = 'hidden';
    fitNext();
    const x1 = left - 18;
    pts.forEach(([px, py], i) => {
      const l = leads[i], h = heads[i], g = grads[i];
      if (ARROW === 'a') {          // point lumineux sur la couche, trait fin
        l.setAttribute('d', `M${(px + 12).toFixed(1)} ${py.toFixed(1)}H${x1.toFixed(1)}`); l.setAttribute('stroke', 'rgba(244,241,236,.6)');
        h.innerHTML = `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="10" fill="rgba(244,241,236,.14)" stroke="rgba(244,241,236,.55)" stroke-width="1"/><circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.2" fill="#f4f1ec"/>`;
      } else if (ARROW === 'b') {   // vraie flèche fine, la pointe touche la couche
        l.setAttribute('d', `M${x1.toFixed(1)} ${py.toFixed(1)}H${(px + 2).toFixed(1)}`); l.setAttribute('stroke', 'rgba(244,241,236,.75)');
        h.innerHTML = `<path d="M${(px + 11).toFixed(1)} ${(py - 6).toFixed(1)}L${(px + 2).toFixed(1)} ${py.toFixed(1)}L${(px + 11).toFixed(1)} ${(py + 6).toFixed(1)}" fill="none" stroke="#f4f1ec" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`;
      } else {                      // petit anneau sur la couche, trait qui s'éclaire vers le texte
        g.setAttribute('x1', px); g.setAttribute('x2', x1); g.setAttribute('y1', py); g.setAttribute('y2', py);
        g.children[0].setAttribute('stop-opacity', '.2'); g.children[1].setAttribute('stop-opacity', '.9');
        l.setAttribute('d', `M${(px + 6).toFixed(1)} ${py.toFixed(1)}H${x1.toFixed(1)}`); l.setAttribute('stroke', `url(#g${i})`);
        h.innerHTML = `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="5" fill="none" stroke="#f4f1ec" stroke-width="1.3"/>`;
      }
    });
  }

  /* ---------- ordinateur : une seule timeline GSAP liée au scroll (scrub) + arrêt automatique sur chaque étape ----------
     Tout ce que l'écran montre vient de cette timeline : image du toit, caméra, voiles, étiquettes, textes.
     Aucun minuteur, aucun blocage du scroll. */
  /* ---------- moteur unique « une étape par geste » (ordinateur et téléphone) ----------
     Une seule source de vérité : `st` (étape 0 accueil, 1 toit ouvert, 2 textes) et la timeline `GS`, toujours en pause.
     Pendant la scène la page ne défile pas. Un vrai geste lance UNE transition à durée fixe.
     L'image du toit n'avance que si elle est décodée ; sinon TOUTE la timeline attend (noms, zoom, textes restent synchronisés). */
  let GS = null, gsDir = 1;
  const TS = true;   // coupe définitivement les anciens gestes téléphone (glissé, filet de sécurité)
  const S = { frame: 0, ov: 1, hi: 0, veil: 0, hero: 1, zoom: 0, dive: 0 }; window.__S = S;
  const wantGS = () => !!window.gsap;
  const LABS = ['accueil', 'ouvert', 'choix', 'texte'];   // 8 déc. : écran « Qu’avez-vous remarqué ? » une fois le toit refermé
  const LASTSTAGE = LABS.length - 1;
  const SEG = [2.2, 2.5, 1.7];   // 10 déc. : plus rapide et sans temps mort (noms des couches retirés).   // 8 déc. : un peu plus rapide (avant 3,4 / 3,3 / 2,2 s)   // 20 % plus rapide qu'avant (4,2 s et 4,6 s), demandé le 5 déc.   // durées nominales : accueil ↔ toit ouvert 4,2 s ; toit ouvert ↔ textes 4,6 s
  // images décodées gardées en même temps (pleine taille 1620×1005) : 12 sur écran tactile (mémoire de l'iPhone),
  // 36 sur ordinateur (mesuré dans Chrome : avec 12, la première ouverture attendait 1,1 s le décodage)
  const TOUCH = matchMedia('(hover: none) and (pointer: coarse)').matches;
  const CACHE = TOUCH ? 12 : 36, PAR = TOUCH ? 3 : 4;
  const st = { stage: 0, anim: false, locked: false, raf: 0 };
  // mesures (touche M)
  const M = { trans: 0, changes: 0, maxJump: 0, jumps2: 0, stalls: 0, stallMs: 0, dec: 0, decMs: 0, decMax: 0, lastDrawn: 0, fps: 0, peak: 0 };
  window.__M = M; window.__st = st;
  let fEase = null;
  // image du toit au temps t de la timeline : même calcul que les deux tweens d'images ci-dessous
  function frameAt(t) {
    const o = GS.labels.ouvert;
    if (t <= 0.2) return 0;
    if (t < 2.45) return Math.round(LAST * fEase((t - 0.2) / 2.25));
    if (t <= o + 0.3) return LAST;
    if (t < o + 2.7) return Math.round(LAST * (1 - fEase((t - o - 0.3) / 2.4)));
    return 0;
  }
  window.__frameAt = t => frameAt(t);
  // cache glissant : l'image affichée, 1 derrière, 10 devant dans le sens du mouvement ; 2 décodages à la fois ; le reste est libéré
  function prefetch(k, dir) {
    const want = [];
    for (let d = -1; d <= CACHE - 2; d++) { const j = k + dir * d; if (j >= 1 && j <= LAST) want.push(j); }
    const keep = new Set(want), shown = window.__drawn | 0;
    for (const key of [...bm.keys()]) if (!keep.has(key) && key !== shown) { const x = bm.get(key); if (x.close) x.close(); bm.delete(key); }
    for (const j of want) { if (pend.size >= PAR) break; decode(j); }
  }
  function aheadReady(k, dir, n) { for (let d = 1; d <= n; d++) { const j = k + dir * d; if (j >= 1 && j <= LAST && !bm.has(j) && !gone(j)) return false; } return true; }
  window.__drawGS = () => drawGS();
  function drawGS() {
    if (!GS) return;
    if (pf) {   // points forts : suivent l'ouverture du toit (0,55 s → 2,45 s), puis défilent seuls une fois le toit ouvert
      const t = GS.time(), o = GS.labels.ouvert;
      if (t < o - 0.001) { pfStop(); pfShow(0, 0); }   // pendant l'ouverture : le 1er point seul, immobile (lisible) ; la suite ne démarre qu'une fois le toit ouvert
      else if (t <= o + 0.05) pfStart(); else pfStop();
    }
    const k = Math.round(S.frame);
    if (!st.anim) prefetch(k, gsDir);
    play = S.frame;
    hiA = k === LAST ? S.hi : 0; ovA = 1; veil = S.veil; dive = S.dive;
    heroV = S.hero * (1 - S.veil);
    const a = fullView(), op = easeInOut(clamp(S.frame / LAST, 0, 1));
    if (a.y > 0) a.y *= 1 - op;
    // téléphone : quand le toit s'ouvre, l'image descend sous l'en-tête pour que le haut du toit reste visible
    if (W < 900 && H > W) a.y -= ((H >= 720 ? Math.min(130, H * 0.13) : H * 0.05) * a.w / W) * SHIFT * op;
    const cam = mix(a, targetView(), easeInOut(clamp(S.zoom, 0, 1)));
    render(0, k, cam);
    const d = window.__drawn | 0;
    if (st.anim && d > 0 && M.lastDrawn > 0 && d !== M.lastDrawn) { const j = Math.abs(d - M.lastDrawn); M.changes++; if (j > M.maxJump) M.maxJump = j; if (j > 2) M.jumps2++; }
    if (d > 0) M.lastDrawn = d;
    const past = !st.locked || (st.stage === LASTSTAGE && !st.anim);
    topBar.classList.toggle('solid', past); dock.classList.toggle('on', past); topTone();
  }
  const rb = document.getElementById('roofBar');
  function roofBar(p) { if (!rb) return; rb.classList.toggle('on', p >= 0); if (p >= 0) rb.firstElementChild.style.width = Math.round(p * 100) + '%'; }
  function setLock(on) {
    st.locked = !!on;
    document.documentElement.classList.toggle('scene-lock', st.locked);
    if (st.locked) window.scrollTo({ top: 0, behavior: 'instant' });
    drawGS();
  }
  function stepTo(dir) {
    if (st.anim || page !== 'accueil' || !GS || !st.locked) return;
    // 12 déc. : toit ouvert, un geste vers le bas = point fort suivant ; après le 5e, le geste referme le toit
    if (dir > 0 && LABS[st.stage] === 'ouvert' && pfAuto && pfI < pfIts.length - 1) { pfGo(pfI + 1); return; }
    if (kaStep(dir)) return;
    const n = st.stage + dir;
    if (n === LASTSTAGE && dir > 0) kaShow(0);   // on arrive sur les chiffres : toujours le 1er
    if (n > LASTSTAGE) { setLock(false); window.scrollBy({ top: window.innerHeight * 0.8, behavior: 'smooth' }); return; }   // après les textes : le défilement normal revient, et la page descend tout de suite
    if (n < 0) return;
    const t0 = GS.time(), t1 = GS.labels[LABS[n]], dur = SEG[Math.min(st.stage, n)];
    st.anim = true; st.stage = n; gsDir = n === 1 ? 1 : -1;
    const rate = (t1 - t0) / (dur * 1000);
    M.trans++; M.changes = 0; M.maxJump = 0; M.jumps2 = 0; M.stalls = 0; M.stallMs = 0; M.lastDrawn = window.__drawn | 0;
    let last = 0; const g0 = gen;
    const tick = now => {
      if (g0 !== gen) return;
      const dt = last ? Math.min(50, now - last) : 16; last = now;
      const t = GS.time(); let tn = t + rate * dt;
      if ((rate > 0 && tn >= t1) || (rate < 0 && tn <= t1)) tn = t1;
      // au plus deux images du toit par affichage (écran 60 Hz) : la durée reste la même partout ; si l'écran est plus lent, on ralentit au lieu de sauter davantage
      const kNow = frameAt(t);
      if (Math.abs(frameAt(tn) - kNow) > 2) { let lo = t, hi = tn; for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (Math.abs(frameAt(mid) - kNow) > 2) hi = mid; else lo = mid; } tn = lo; }
      const k = frameAt(tn);
      prefetch(kNow, gsDir);
      if (k > 0 && !bm.has(k) && !gone(k)) { M.stalls++; M.stallMs += dt; st.raf = requestAnimationFrame(tick); return; }   // image pas prête : tout attend
      GS.time(tn);
      if (tn === t1) { st.anim = false; gsDir = st.stage === 1 ? -1 : 1; drawGS(); if (st.stage === 2 && ovPick) { const f = ovPick.querySelector('a'); if (f && document.activeElement === document.body) {} } return; }
      st.raf = requestAnimationFrame(tick);
    };
    // départ : on attend (0,8 s au plus) que les 8 premières images du trajet soient prêtes
    let w1 = 0;
    const prime = () => {
      if (g0 !== gen) return;
      if (!dlDone) { roofBar(dlCount / LAST); st.raf = 0; setTimeout(prime, 60); return; }   // images du toit pas encore toutes arrivées : barre fine, puis le toit s'ouvre
      roofBar(-1); if (!w1) w1 = performance.now();
      const k0 = frameAt(t0); prefetch(k0, gsDir);
      if (aheadReady(k0, gsDir, TOUCH ? 8 : 24) || performance.now() - w1 > 800) st.raf = requestAnimationFrame(tick); else setTimeout(prime, 20);
    };
    prime();
  }
  function initGS() {
    if (GS || !wantGS()) return;
    const { gsap } = window;
    fEase = gsap.parseEase('sine.inOut');
    stage.classList.add('gs'); stage.classList.remove('open', 'intro'); locked = false;
    // 12 déc. : plus de phrase pendant la fermeture du toit
    const lis = items.slice(0, 7), lns = [...svg.querySelectorAll('.ln')], pts = [...svg.querySelectorAll('.pt')];
    gsap.set(sideEls, { autoAlpha: 0, y: 14 });
    const closeWords = [...document.querySelectorAll('#ovClose span')]; gsap.set(closeWords, { autoAlpha: 0, y: 18 }); gsap.set('#ovClose', { autoAlpha: 1 });
    gsap.set(nextEls, { autoAlpha: 0, y: 26 }); gsap.set(ovNext, { autoAlpha: 1 });
    if (ovPick) gsap.set(ovPick, { autoAlpha: 0, y: 0 });
    // le trait au-dessus des chiffres restait visible en travers de la maison : il apparaît maintenant avec les chiffres
    const kpLine = ovNext.querySelector('.kpis'); if (kpLine) gsap.set(kpLine, { borderTopColor: 'rgba(244,241,236,0)' });
    gsap.set(ovHero, { autoAlpha: 1 });   // le titre d'accueil est visible au départ (le CSS le cache par défaut)
    Object.assign(S, { frame: 0, hi: 0, veil: 0, hero: 1, zoom: 0, dive: 0 });
    const tl = gsap.timeline({ defaults: { ease: 'none' }, onUpdate: drawGS });
    tl.addLabel('accueil', 0)
      // le titre s'efface pendant que le toit commence déjà à s'ouvrir : jamais de moment vide
      .to(S, { hero: 0, duration: 0.3 }, 0)
      .to(ovHero, { autoAlpha: 0, duration: 0.3 }, 0)
      // le toit de la vidéo remplace celui de la photo en fondu, toit encore fermé et immobile : aucun double contour
      .to(S, { frame: LAST, duration: 2.25, ease: 'sine.inOut', snap: { frame: 1 } }, 0.2)
      .to(S, { veil: 1, duration: 0.8, ease: 'power1.out' }, 0.5)
      // les étiquettes arrivent seulement quand la dernière image d'ouverture est affichée
      .to(S, { hi: 1, duration: 0.25 }, 2.45)
      // 10 déc. : la phrase d'accroche, puis chaque point fort arrive l'un après l'autre PENDANT que le toit s'ouvre
      .to(sideEls, { autoAlpha: 1, y: 0, duration: 0.4, stagger: 0.3, ease: 'power2.out' }, 0.55)
      // chaque cran de molette dure le même temps : on cale les étapes pour que les images du toit défilent au rythme de la vidéo dans les deux sens
      .addLabel('ouvert', 2.95)
      // fermeture : le texte et l'image nette partent, puis le toit se referme image par image
      .to(sideEls, { autoAlpha: 0, duration: 0.2, stagger: 0.01 }, 'ouvert+=0.05')
      .to(S, { hi: 0, duration: 0.15 }, '<')
      .to(S, { frame: 0, duration: 2.4, ease: 'sine.inOut', snap: { frame: 1 } }, 'ouvert+=0.3')
      // la descente : une phrase s'écrit pendant que le toit se referme, puis s'efface avant la plongée
      .to(closeWords, { autoAlpha: 1, y: 0, duration: 0.45, stagger: 0.6, ease: 'power2.out' }, 'ouvert+=0.45')
      .to(closeWords, { autoAlpha: 0, y: -14, duration: 0.35, stagger: 0.04 }, 'ouvert+=2.55')
      // toit refermé et immobile : on repasse en fondu sur la vraie photo, juste avant la plongée
      .to(S, { veil: 0, duration: 1.4 }, 'ouvert+=0.8')
      // toit refermé : l'écran « Qu’avez-vous remarqué ? » apparaît sur la photo du toit fermé
      .fromTo(ovPick || {}, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.4, ease: 'power2.out' }, 'ouvert+=2.8')
      .addLabel('choix', 'ouvert+=3.3')
      .to(ovPick || {}, { autoAlpha: 0, y: -16, duration: 0.3 }, 'choix')
      // plongée dans l'ardoise du petit toit, l'image s'assombrit, la suite s'écrit élément par élément
      // le zoom démarre seulement quand le toit est entièrement refermé : pas de plongée dans un toit à moitié ouvert
      .to(S, { zoom: 1, duration: 1.6, ease: 'sine.inOut' }, 'choix+=0.2')
      .to(S, { dive: 1, duration: 0.9, ease: 'sine.inOut' }, '<0.5')
      .to(nextEls, { autoAlpha: 1, y: 0, duration: 0.35, stagger: 0.08 }, '<0.3')
      .addLabel('texte');
    tl.pause(); GS = tl;
    document.documentElement.classList.add('steps');
    initGestures();
    if (page === 'accueil') setLock(true);
    drawGS();
  }
  let gen = 0;
  function stopGS() { if (!GS) return; gen++; cancelAnimationFrame(st.raf); st.anim = false; roofBar(-1); setLock(false); }
  function startGS() {
    if (!GS) return; gen++; cancelAnimationFrame(st.raf); roofBar(-1);
    st.anim = false; st.stage = 0; gsDir = 1; GS.time(0); wArmed = false; wAcc = 0;
    setLock(true); drawGS();
  }

  /* ---------- gestes : une seule entrée par type, aucune autre logique de défilement ---------- */
  // 10 déc. : tant que la barre du haut est sur la scène sombre du toit, elle reste sombre ; le gris clair n'arrive qu'avec la suite de la page
  const cineEl = $('cine');
  function topTone() {
    // version simple : barre transparente tout en haut sur la photo, pleine dès qu'on descend (sinon le logo passe sur le formulaire)
    const onCine = page === 'accueil' && (SIMPLE ? window.scrollY < 40 : cineEl.getBoundingClientRect().bottom > topBar.offsetHeight);
    topBar.classList.toggle('on-cine', onCine);
    if (SIMPLE && page === 'accueil') { topBar.classList.toggle('solid', !onCine); dock.classList.toggle('on', !onCine); }
  }
  window.addEventListener('scroll', topTone, { passive: true });
  window.addEventListener('resize', topTone);
  let topSince = 0;
  window.addEventListener('scroll', () => { if (window.scrollY <= 0) { if (!topSince) topSince = performance.now(); } else topSince = 0; }, { passive: true });
  let wAcc = 0, wArmed = true, wPass = false, wFree = 0, wTimer = 0, tY = null, tX = 0, tTop = false;
  function initGestures() {
    // molette et pavé tactile : 90 px cumulés pour un geste.
    // Réarmement : 400 ms sans aucun événement, OU un nouveau geste qui démarre pendant la traîne d'inertie
    // (l'inertie ne fait que décroître ; un vrai nouveau coup de doigt fait remonter brusquement les valeurs).
    const wHist = [];
    const newGesture = a => {
      if (wHist.length < 6 || a < 12) return false;
      const prev = wHist.slice(-6, -1), pm = prev.reduce((x, y) => x + y, 0) / prev.length;
      return a > pm * 1.6 + 8 && a > Math.max(...prev.slice(-2)) + 6;
    };
    const menuOpen = () => { const m = document.getElementById('menu'); return m && !m.hidden; };
    window.addEventListener('wheel', e => {
      if (page !== 'accueil' || !GS || e.ctrlKey || e.metaKey || menuOpen()) return;   // Ctrl+molette et pincement : c'est le zoom du navigateur, pas le toit
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1), ad = Math.abs(dy);
      if (!st.locked) {
        // le geste qui a fait sortir du toit continue de faire défiler la page (inertie comprise), sans geste perdu
        if (wPass) { e.preventDefault(); window.scrollBy({ top: dy, behavior: 'instant' }); clearTimeout(wTimer); wTimer = setTimeout(() => { wPass = false; wArmed = true; wAcc = 0; wHist.length = 0; }, 400); return; }
        const now = performance.now(), quiet = now - wFree > 300; wFree = now;
        // 10 déc. : arrivé en haut en remontant, on ne demande plus de lâcher la molette ; si l'on continue de remonter 0,2 s après être arrivé en haut, on rentre dans le toit
        const atTopLong = window.scrollY <= 0 && topSince && now - topSince > 200;
        // tout en haut, avec un NOUVEAU geste vers le haut (pas l'élan de celui qui a remonté la page) : on rentre dans le toit, comme au clavier et au doigt
        if (st.stage === LASTSTAGE && window.scrollY <= 0 && e.deltaY < 0 && (quiet || atTopLong || newGesture(ad))) { setLock(true); wArmed = true; wAcc = 0; wHist.length = 0; }
        else return;
      }
      e.preventDefault();
      const fresh = newGesture(ad);
      wHist.push(ad); if (wHist.length > 12) wHist.shift();
      clearTimeout(wTimer); wTimer = setTimeout(() => { wArmed = true; wAcc = 0; wHist.length = 0; }, 400);
      if (st.anim) { wArmed = false; wAcc = 0; return; }
      if (!wArmed && fresh) { wArmed = true; wAcc = 0; }
      if (!wArmed || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      wAcc += dy;
      if (wHist.length === 1 && ad >= 40) wAcc = Math.sign(dy) * 90;   // un cran de molette isolé (même réduit par le zoom du navigateur) = un geste
      if (Math.abs(wAcc) >= 90) {
        wArmed = false; const d = Math.sign(wAcc), acc = wAcc; wAcc = 0;
        if (kaStep(d)) return;
        if (d > 0 && st.stage === LASTSTAGE) { setLock(false); wPass = true; window.scrollBy({ top: acc, behavior: 'instant' }); clearTimeout(wTimer); wTimer = setTimeout(() => { wPass = false; wArmed = true; wAcc = 0; wHist.length = 0; }, 400); return; }   // sortie : le même geste fait déjà descendre la page
        stepTo(d);
      }
    }, { passive: false });
    // tactile : un geste = au plus une transition, 55 px minimum
    window.addEventListener('touchstart', e => {
      if (page !== 'accueil' || !GS || e.touches.length !== 1 || menuOpen()) { tY = null; return; }
      tY = e.touches[0].clientY; tX = e.touches[0].clientX; tTop = window.scrollY <= 0;
    }, { passive: true });
    window.addEventListener('touchmove', e => {
      if (st.locked && page === 'accueil' && e.cancelable && e.touches.length === 1 && !menuOpen() && !(e.target.closest && e.target.closest('.ba-range'))) e.preventDefault();
    }, { passive: false });
    window.addEventListener('touchend', e => {
      if (tY === null || page !== 'accueil' || !GS) return;
      const dy = tY - e.changedTouches[0].clientY, dx = tX - e.changedTouches[0].clientX; tY = null;
      if (Math.abs(dy) < 55 || Math.abs(dx) > Math.abs(dy)) return;
      if (!st.locked) { if (st.stage === LASTSTAGE && tTop && dy < 0) { setLock(true); stepTo(-1); } return; }
      if (st.anim) return;
      if (kaStep(Math.sign(dy))) return;
      if (dy > 0 && st.stage === LASTSTAGE) { setLock(false); window.scrollBy({ top: dy * 1.5, behavior: 'smooth' }); return; }   // sortie : le même swipe fait descendre la page
      stepTo(Math.sign(dy));
    }, { passive: true });
    window.addEventListener('touchcancel', () => { tY = null; });
    // clavier
    window.addEventListener('keydown', e => {
      if (page !== 'accueil' || menuOpen() || e.ctrlKey || e.metaKey || e.altKey || (e.target.closest && e.target.closest('input, textarea, select'))) return;
      if ((e.key === ' ' || e.key === 'Enter') && e.target.closest && e.target.closest('a, button')) return;   // Espace sur un bouton : c'est le bouton qui répond
      if (!st.locked) {   // tout en haut de la page, au clavier : on rentre dans le toit, comme à la molette
        if (st.stage === LASTSTAGE && window.scrollY <= 0 && ['ArrowUp', 'PageUp', 'Home'].includes(e.key)) { e.preventDefault(); setLock(true); stepTo(-1); }
        return;
      }
      if (['ArrowDown', 'PageDown', ' ', 'End'].includes(e.key)) { e.preventDefault(); stepTo(1); }
      else if (['ArrowUp', 'PageUp', 'Home'].includes(e.key)) { e.preventDefault(); stepTo(-1); }
      else if (e.key === 'm' || e.key === 'M') showMetrics();
    });
    // Tab : si le focus part sur un lien situé sous la scène, on termine la scène et la page suit le focus (sinon le focus est invisible)
    document.addEventListener('focusin', e => {
      if (!st.locked || page !== 'accueil' || !GS) return;
      const el = e.target; if (!el || !el.closest || el.closest('#top, #menu, #stage, #dock')) return;
      gen++; cancelAnimationFrame(st.raf); roofBar(-1); st.anim = false; st.stage = LASTSTAGE; gsDir = 1; GS.time(GS.labels.texte); setLock(false);
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
    // fréquence d'affichage réelle
    let c = 0, t0 = performance.now();
    const f = () => { c++; const n = performance.now(); if (n - t0 >= 1000) { M.fps = Math.round(c * 1000 / (n - t0)); c = 0; t0 = n; } requestAnimationFrame(f); };
    requestAnimationFrame(f);
  }
  let mEl = null;
  function showMetrics() {
    if (!mEl) { mEl = document.createElement('div'); mEl.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:99999;background:#000;color:#0f0;font:12px/1.45 monospace;padding:7px 9px;white-space:pre;pointer-events:none'; document.body.appendChild(mEl);
      setInterval(() => { mEl.textContent = `v70 étape ${st.stage}${st.anim ? ' (en cours)' : ''}  image ${window.__drawn | 0}  ${M.fps} i/s\ntransition n°${M.trans} : ${M.changes} changements, saut max ${M.maxJump}, sauts>2 ${M.jumps2}, attentes ${M.stalls} (${Math.round(M.stallMs)} ms)\ndécodage moyen ${M.dec ? (M.decMs / M.dec).toFixed(1) : 0} ms, max ${M.decMax.toFixed(1)} ms, images en mémoire ${bm.size} (max ${M.peak}), en cours ${pend.size}`; }, 150); }
    else mEl.hidden = !mEl.hidden;
  }

  /* ---------- boucle ---------- */
  function loop(t) {
    if (page !== 'accueil') { running = false; lastT = 0; return; }
    if (GS) { running = false; lastT = 0; drawGS(); return; }
    const dt = lastT ? Math.min(64, t - lastT) : 16; lastT = t;
    const u = progressU();
    let again = false;
    const d = u - camU, inZoom = u > Z.zoom[0] || camU > Z.zoom[0];
    let cs = d * (1 - Math.exp(-dt / (inZoom ? (phone() ? 450 : 200) : 110)));
    // téléphone : même avec un grand coup de doigt, le zoom et les textes prennent leur temps (2 s environ)
    if (inZoom && phone()) { const m = 1.3 * dt / 1000; cs = clamp(cs, -m, m); }
    camU = Math.abs(d) < 0.0005 ? u : camU + cs; if (camU !== u) again = true;
    // le toit se joue tout seul
    // une fois lancée, l'ouverture va au bout et le toit reste ouvert un instant, même si on fait défiler très vite
    let tgt = (u >= Z.openAt && u < Z.closeAt) ? LAST : 0;
    if (tgt === LAST) { if (!armed) armedAt = t; armed = true; } else if (u < Z.openAt) armed = false;
    // on garde le toit ouvert un instant pour lire, mais jamais plus de 4 s en tout : il se referme toujours
    if (armed && u >= Z.closeAt && !phone()) {
      const hold = phone() ? 2200 : 1100;
      if (t - armedAt < 4000 && (play < LAST || !openSince || t - openSince < hold)) { tgt = LAST; again = true; } else armed = false;
    }
    if (play !== tgt) {
      const dir = tgt > play ? 1 : -1;
      let next = REDUCED ? tgt : play + dir * (dir > 0 ? FPS_OPEN : (phone() ? FPS_CLOSE * 1.8 : FPS_CLOSE)) * dt / 1000;
      next = dir > 0 ? Math.min(next, tgt) : Math.max(next, tgt);
      const kn = Math.round(next);
      // on avance sur les images déjà prêtes ; si une image tarde (téléphone, réseau), on ne reste jamais bloqué
      if (kn === 0 || bm.has(kn) || dir < 0) { play = next; stallAt = 0; }
      else if (!stallAt) stallAt = t;
      else if (t - stallAt > 350) play = next;              // image absente : on continue à vitesse normale
      windowAround(Math.round(play), dir); again = true; hiA = 0; openSince = 0;
    } else if (play === 0) windowAround(0, 1); else windowAround(LAST, -1);
    const k = Math.round(play), open = play === LAST;
    // toit ouvert et immobile : la version la plus nette arrive en fondu
    if (open) { if (!openSince) openSince = t; if (hiImg && hiA < 1) { if (t - openSince > 120) hiA = Math.min(1, hiA + dt / 260); again = true; } if (armed && u >= Z.closeAt) again = true; }
    const ph = open && tgt === LAST ? 'open' : (tgt === LAST && k >= 6 ? 'intro' : '');
    if (ph !== phase) { phase = ph; stage.classList.toggle('open', ph === 'open'); stage.classList.toggle('intro', ph === 'intro'); }
    const step = (cur, goal, ms) => { const n = cur + clamp(goal - cur, -dt / ms, dt / ms); if (Math.abs(n - goal) > 0.001) again = true; return Math.abs(n - goal) <= 0.001 ? goal : n; };
    veil = step(veil, ph ? 1 : 0, 380);
    heroV = 1 - smooth(u, Z.heroOut[0], Z.heroOut[1]);
    heroV *= 1 - veil;                                   // le titre d'accueil s'efface dès que le toit s'ouvre
    const closedNow = play === 0 ? 1 : 0;
    // les textes n'avancent que toit fermé, et à vitesse limitée : ils arrivent un par un même après un grand coup de doigt
    { const nearlyClosed = closedNow || (phone() && tgt === 0 && play < 30), goal = nearlyClosed ? camU : Math.min(camU, Z.dark[0]), r = (phone() ? 1.6 : 1.1) * dt / 1000, dd = goal - txtU;
      txtU = Math.abs(dd) < 0.0005 ? goal : txtU + clamp(dd, -r, r); if (txtU !== goal) again = true; }
    dive = smooth(txtU, Z.dark[0], Z.dark[1]);
    // la suite apparaît pendant le zoom, élément par élément
    const span = Z.textIn[1] - Z.textIn[0], nEl = nextEls.length;
    let anyNext = 0;
    nextEls.forEach((el, i) => {
      const a0 = Z.textIn[0] + span * (i / (nEl + 1)), p = smooth(txtU, a0, a0 + span * 2 / (nEl + 1));
      el.style.opacity = p.toFixed(3); el.style.transform = `translateY(${((1 - p) * 26).toFixed(1)}px)`; anyNext = Math.max(anyNext, p);
    });
    const t0 = performance.now(); render(camU, k);
    if (window.__rec) window.__rec.push([Math.round(t), k, +hiA.toFixed(2), +(performance.now() - t0).toFixed(1), ph]);
    setOp(ovHero, heroV); setOp(ovNext, anyNext > 0.001 ? 1 : 0);
    const past = window.scrollY > scene.offsetHeight - window.innerHeight - 4;   // dès que la scène se libère, l'en-tête devient plein
    topBar.classList.toggle('solid', past); dock.classList.toggle('on', past);
    if (u < Z.openAt) { locked = false; lockDone = false; }
    if (locked) { if (open && openSince && t - openSince > 2000) { locked = false; lockDone = true; } else again = true; }
    if (again) requestAnimationFrame(loop); else { running = false; lastT = 0; }
  }
  function request() { if (SIMPLE || !ready || running || page !== 'accueil') return; running = true; requestAnimationFrame(loop); }
  function resize() {
    if (page !== 'accueil') return;
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    W = stage.clientWidth; H = stage.clientHeight;
    Object.assign(Z, W < 900 && H > W ? Z_TEL : Z_ORDI);   // téléphone : le toit se referme plus tôt, sans attendre 4 swipes
    if (!W || !H) return;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    layout(); if (GS) drawGS(); else request();
  }
  const phone = () => W < 900 && H > W || matchMedia('(hover: none) and (pointer: coarse)').matches;
  function touchDev() { return matchMedia('(hover: none) and (pointer: coarse)').matches; }   // vrai écran tactile (fonction : utilisable avant cette ligne)
  const holdY = () => Z.holdU / Z.total * Math.max(1, scene.offsetHeight - window.innerHeight);
  // premier geste vers le bas : le toit s'ouvre et la page attend que toutes les couches soient affichées
  function onScroll() {
    if (!SIMPLE && ready && page === 'accueil') {
      const u = progressU();
      // téléphone : jamais de blocage, le doigt garde la main ; ordinateur : la page attend les couches
      if (!GS && !phone() && !lockDone && !locked && prevU < Z.openAt && u >= Z.openAt) locked = true;
      if (locked && window.scrollY > holdY()) window.scrollTo(0, holdY());
      prevU = progressU();
    }
    request();
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('wheel', e => { if (locked && page === 'accueil' && e.deltaY > 0) e.preventDefault(); }, { passive: false });
  window.addEventListener('touchmove', e => { if (locked && page === 'accueil') e.preventDefault(); }, { passive: false });

  /* ---------- téléphone : un swipe = une étape (accueil, toit ouvert, toit fermé + zoom + textes), puis défilement normal ---------- */
  const STEP_OPEN = 0.3;
  const stepYs = () => { const max = Math.max(1, scene.offsetHeight - window.innerHeight);
    // calcul direct (labelToScroll relance la timeline à chaque appel et faisait sauter les images)
    if (GS && GS.scrollTrigger) { const st = GS.scrollTrigger, d = GS.duration(), at = n => Math.round(st.start + (st.end - st.start) * GS.labels[n] / d); return [0, at('ouvert'), at('texte')]; }
    return [0, Math.round(STEP_OPEN / Z.total * max), max]; };
  let tY0 = 0, tX0 = 0, tCatch = false, anim = null, settleT = 0;
  const inScene = () => window.scrollY < stepYs()[2] - 2;
  function glide(to) {
    const from = window.scrollY, t0 = performance.now(), ys = stepYs();
    // timeline : ouverture ≈ 4,2 s, fermeture + plongée ≈ 4,6 s, à vitesse régulière (les mouvements ont leur propre douceur dans la timeline)
    const seg = Math.max(1, Math.abs(ys[2] - ys[1])), dur = GS ? (Math.min(from, to) >= ys[1] - 4 ? 4600 : 4200) * clamp(Math.abs(to - from) / (Math.min(from, to) >= ys[1] - 4 ? seg : Math.max(1, ys[1])), 0.35, 1) : 650;
    if (anim) cancelAnimationFrame(anim.id);
    anim = { to };
    const f = n => { const k = clamp((n - t0) / dur, 0, 1), e = GS ? k : 1 - Math.pow(1 - k, 3); window.scrollTo({ top: from + (to - from) * e, behavior: 'instant' }); if (k < 1) anim.id = requestAnimationFrame(f); else anim = null; };
    anim.id = requestAnimationFrame(f);
  }
  function stepFrom(dir) {
    const ys = stepYs(), cur = anim ? anim.to : window.scrollY;
    // descendre : la première étape plus bas que là où on est ; remonter : la dernière étape plus haut
    const to = dir > 0 ? (ys.find(y => y > cur + 4) ?? ys[ys.length - 1]) : ([...ys].reverse().find(y => y < cur - 4) ?? 0);
    glide(to);
  }
  window.addEventListener('touchstart', e => {
    if (TS || !phone() || page !== 'accueil' || !ready) { tCatch = false; return; }
    tY0 = e.touches[0].clientY; tX0 = e.touches[0].clientX;
    tCatch = inScene() || (window.scrollY <= stepYs()[2] + 2);   // au bas de la scène : on n'attrape que pour remonter
  }, { passive: true });
  window.addEventListener('touchmove', e => {
    if (!tCatch) return;
    const dy = tY0 - e.touches[0].clientY;
    if (!inScene() && dy > 0 && !anim) { tCatch = false; return; }   // fin de la scène et on descend : défilement normal
    if (e.target.closest && e.target.closest('.ba-range')) return;
    e.preventDefault();
  }, { passive: false });
  window.addEventListener('touchend', e => {
    if (!tCatch) return; tCatch = false;
    const dy = tY0 - e.changedTouches[0].clientY, dx = tX0 - e.changedTouches[0].clientX;
    if (Math.abs(dy) < 24 || Math.abs(dx) > Math.abs(dy)) return;
    if (anim) return;                       // une étape à la fois : un second swipe pendant le glissé est ignoré
    stepFrom(dy > 0 ? 1 : -1);
  }, { passive: true });
  // filet de sécurité : si un élan natif s'arrête au milieu de la scène, on se pose sur l'étape la plus proche
  window.addEventListener('scroll', () => {
    if (TS || (GS ? !touchDev() : !phone()) || page !== 'accueil' || anim) return;
    clearTimeout(settleT);
    settleT = setTimeout(() => { if (anim || tCatch || !inScene()) return; const ys = stepYs(), y = window.scrollY; if (ys.some(v => Math.abs(v - y) < 3)) return; let i = 0; ys.forEach((v, j) => { if (Math.abs(v - y) < Math.abs(ys[i] - y)) i = j; }); glide(ys[i]); }, 140);
  }, { passive: true });
  window.addEventListener('keydown', e => { if (locked && page === 'accueil' && ['ArrowDown', 'PageDown', ' ', 'End'].includes(e.key)) e.preventDefault(); });
  window.addEventListener('resize', resize);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (ready) { layout(); request(); } });
  window.__cam = () => cameraAt(0, 1);
  window.__state = () => ({ camU, txtU, locked, page, u: progressU(), play, k: Math.round(play), phase, hiA, decoded: bm.size, set: SET, tall: stage.classList.contains('tall') });

  /* ---------- pages : chaque rubrique s'ouvre seule ---------- */
  const pages = [...document.querySelectorAll('.page')];
  const menu = $('menu'), menuBtn = $('menuBtn');
  const openMenu = o => {
    const was = !menu.hidden; menu.hidden = !o; menuBtn.setAttribute('aria-expanded', o); document.body.style.overflow = o ? 'hidden' : '';
    if (o && !was) { const f = menu.querySelector('a, button'); if (f) f.focus({ preventScroll: true }); }
    else if (!o && was && menu.contains(document.activeElement)) menuBtn.focus({ preventScroll: true });
  };
  menu.addEventListener('keydown', e => {      // Tab tourne dans le menu tant qu'il est ouvert
    if (e.key !== 'Tab' || menu.hidden) return;
    const f = [...menu.querySelectorAll('a, button')], i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  });
  // 10 déc. : en quittant l'accueil on note où l'on était ; le bouton « retour » y ramène au lieu de rejouer le toit depuis le début
  let homeMem = null;
  function restoreHome() {
    const m = homeMem; homeMem = null;
    if (!m || !GS || m.stage !== LASTSTAGE || m.locked) return false;
    gen++; cancelAnimationFrame(st.raf); roofBar(-1);
    st.anim = false; st.stage = LASTSTAGE; gsDir = -1; wArmed = true; wAcc = 0;
    GS.time(GS.labels.texte); setLock(false); drawGS();
    const y = m.y; window.scrollTo({ top: y, behavior: 'instant' });
    requestAnimationFrame(() => window.scrollTo({ top: y, behavior: 'instant' }));
    return true;
  }
  function go(p, push, arg) {
    if (page === 'accueil' && p !== 'accueil' && GS) homeMem = { y: window.scrollY, stage: st.stage, locked: st.locked };
    else if (p === 'accueil' && push) homeMem = null;
    const asked = p + (arg ? '/' + arg : '');
    if (!pages.some(el => el.dataset.page === p)) p = 'accueil';
    if (p === 'prestation' && !SERVICES.some(s => s.slug === arg)) p = 'prestations';
    if (p !== 'prestation') arg = undefined;
    page = p; document.body.dataset.page = p;
    pages.forEach(el => { el.hidden = el.dataset.page !== p; });
    if (p === 'prestation') renderService(arg);
    openMenu(false);
    const back = p === 'accueil' && !push && homeMem;
    if (!back) window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    topBar.classList.toggle('solid', p !== 'accueil'); dock.classList.toggle('on', p !== 'accueil'); topTone();
    const sv = p === 'prestation' && SERVICES.find(s => s.slug === arg);
    document.title = sv ? sv.name + ', ÉLÉVATION' : TITLES[p] ? TITLES[p] + ', ÉLÉVATION' : 'ÉLÉVATION, couvreur en Île-de-France';
    if (push) { try { history.pushState({ p, arg }, '', '#' + p + (arg ? '/' + arg : '')); } catch (e) { /* cadre sans historique : la navigation reste interne */ } }
    else if (asked !== p + (arg ? '/' + arg : '') && location.hash) { try { history.replaceState({ p, arg }, '', '#' + p + (arg ? '/' + arg : '')); } catch (e) { /* idem */ } }
    if (p === 'accueil') { camU = 0; txtU = 0; prevU = 0; locked = false; lockDone = false; resize(); if (!(back && restoreHome())) { homeMem = null; window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); startGS(); } request(); } else stopGS();
  }
  const TITLES = { histoire: 'Notre histoire', prestations: 'Prestations', prestation: 'Prestations', realisations: 'Nos réalisations', urgence: 'Urgence fuite', estimation: 'Estimation et rendez-vous', avis: 'Avis', contact: 'Contact' };
  const fromHash = () => { const h = (location.hash || '').replace(/^#/, '').split('/'); return { p: h[0] || 'accueil', arg: h[1] }; };
  // demande de devis en 3 étapes (écran du toit refermé) : problème, commune, téléphone
  (() => {
    const f = document.getElementById('pickForm'); if (!f) return;
    const steps = [...f.querySelectorAll('.pick-step')], back = f.querySelector('.pick-back'), bar = f.querySelector('.pick-prog .bar i'), num = f.querySelector('.pick-n');
    let cur = 1;
    const show = n => {
      cur = n;
      steps.forEach(s => { s.hidden = +s.dataset.s !== n; }); f.classList.toggle('done', n === 4);
      back.hidden = n === 1;
      bar.style.width = Math.round(Math.min(n, 3) / 3 * 100) + '%';
      num.textContent = n === 4 ? 'Terminé' : `Étape ${n} sur 3`;
      const inp = f.querySelector(`.pick-step[data-s="${n}"] input`); if (inp) setTimeout(() => inp.focus({ preventScroll: true }), 30);
    };
    f.querySelectorAll('.pick-grid button').forEach(b => b.addEventListener('click', () => { f.querySelectorAll('.pick-grid button').forEach(x => x.classList.toggle('on', x === b)); f.dataset.need = b.dataset.need || ''; show(2); }));
    back.addEventListener('click', () => show(cur - 1));
    // fourchettes indicatives par problème (démonstration, à caler sur les vrais devis de l'artisan)
    const PRICE = { 0: [350, 1500], 1: [250, 1200], 2: [900, 3500], 3: [1500, 3500], 4: [18000, 32000] };
    const fmtE = n => n.toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ');
    let pickIdx = -1;
    f.querySelectorAll('.pick-grid button').forEach((b, k) => b.addEventListener('click', () => { pickIdx = k; }));
    f.addEventListener('submit', e => {
      e.preventDefault();
      if (cur === 2) { const i = f.elements.commune; if (i.value.trim().length < 2) { i.setAttribute('aria-invalid', 'true'); i.focus(); return; } i.removeAttribute('aria-invalid'); show(3); }
      else if (cur === 3) {
        const i = f.elements.tel; if (i.value.replace(/\D/g, '').length < 10) { i.setAttribute('aria-invalid', 'true'); i.focus(); return; } i.removeAttribute('aria-invalid');
        const em = f.elements.email; if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em.value.trim())) { em.setAttribute('aria-invalid', 'true'); em.focus(); return; } em.removeAttribute('aria-invalid');
        const label = (f.querySelectorAll('.pick-grid button')[pickIdx] || {}).textContent || '', commune = f.elements.commune.value.trim(), tel = i.value.trim();
        document.getElementById('pickMsg').textContent = `Exemple de suivi : rappel au ${tel} sous 24 h pour la visite à ${commune}. Récapitulatif par e-mail à ${f.elements.email.value.trim()}.`;
        const pr = PRICE[pickIdx], box = document.getElementById('pickPrice');
        box.innerHTML = pr ? `<span>${label} · estimation</span><b>${fmtE(pr[0])} à ${fmtE(pr[1])}\u00a0€\u00a0TTC</b><small>La visite est gratuite. Le devis précise le montant des travaux.</small>`
          : `<span>Un doute sur l’origine du problème ?</span><b>Diagnostic gratuit sur place</b><small>Sur place, le couvreur vous montre ce qui peut être conservé et ce qui doit être repris.</small>`;
        const more = document.getElementById('pickMore'); if (f.dataset.need) more.dataset.need = f.dataset.need; else delete more.dataset.need;
        const agT = document.getElementById('agTel'); if (agT) agT.value = tel;   // le numéro suit vers l'agenda de l'estimation
        show(4);
      }
    });
    document.getElementById('pickRedo').addEventListener('click', () => {
      f.reset(); delete f.dataset.need; pickIdx = -1;
      f.querySelectorAll('.pick-grid button').forEach(x => x.classList.remove('on'));
      f.querySelectorAll('input').forEach(x => x.removeAttribute('aria-invalid'));
      show(1);
    });
    show(1);
  })();
  // une case « Qu’avez-vous remarqué ? » coche le bon besoin dans l'estimation
  document.addEventListener('click', e => {
    const n = e.target.closest && e.target.closest('[data-need]'); if (!n) return;
    const b = document.querySelector(`.seg[data-name="need"] button[data-v="${n.dataset.need}"]`); if (b && !b.classList.contains('on')) b.click();
  }, true);
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-go]'); if (!a) return;
    e.preventDefault(); go(a.dataset.go, true, a.dataset.arg);
  });
  window.addEventListener('popstate', e => { const s = e.state || fromHash(); go(s.p, false, s.arg); });
  try { history.scrollRestoration = 'manual'; } catch (e) { /* ancien navigateur */ }
  let navDepth = 0;
  window.addEventListener('popstate', () => { navDepth = Math.max(0, navDepth - 1); });
  document.addEventListener('click', e => { if (e.target.closest('[data-go]')) navDepth++; }, true);
  document.querySelectorAll('.page.solo').forEach(pg => {
    if (pg.dataset.page === 'prestation') return;   // a déjà « Toutes les prestations »
    const b = document.createElement('a'); b.className = 'back pg-back'; b.href = '#accueil';
    b.innerHTML = '<i data-icon="arrow-left"></i>Retour';
    b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); if (navDepth > 0) history.back(); else go('accueil', true); });
    const top = pg.querySelector('.sec-top');
    if (top) top.prepend(b); else { const sec = pg.querySelector('section'), w = document.createElement('div'), d = document.createElement('div'); w.className = 'wrap'; d.className = 'sec-top'; d.appendChild(b); w.appendChild(d); sec.prepend(w); }
  });
  menuBtn.addEventListener('click', () => openMenu(menu.hidden));
  $('menuClose').addEventListener('click', () => openMenu(false));
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) openMenu(false); });

  /* ---------- prestations (textes de démonstration, à relire avec l'artisan) ---------- */
  const SERVICES = [
    { slug: 'couverture', icon: 'house', name: 'Couverture', short: 'Ardoise, tuile, zinc. Neuf et rénovation.',
      lead: 'Ardoise, tuile ou zinc. Nous posons la couverture des maisons neuves et rénovons les toitures anciennes.',
      text: 'En rénovation, la dépose permet de voir l’état des liteaux, de l’écran et de la charpente. Nous vérifions aussi l’isolation avant de poser la nouvelle couverture et de reprendre les raccords.',
      inc: ['Dépose et évacuation de l\'ancienne couverture', 'Contrôle des liteaux, de l\'écran et de la charpente', 'Ardoises au crochet inox ou au clou cuivre', 'Faîtage, rives et raccords en zinc'],
      when: ['Ardoises cassées, glissées ou manquantes', 'Traces d’humidité dans les combles', 'Toiture ancienne jamais révisée'] },
    { slug: 'fuites', icon: 'droplets', name: 'Recherche de fuites et réparation', short: 'Localisation, bâchage et réparation.',
      lead: 'Une auréole au plafond indique où l’eau ressort. Son point d’entrée peut être plus haut.',
      text: 'Une ardoise fendue trois mètres plus haut, un solin décollé au pied de la cheminée… Nous suivons les traces d’eau jusqu’à leur origine. Si nécessaire, nous bâchons avant de réparer.',
      inc: ['Bâchage de la zone exposée', 'Recherche de l\'origine, photos à l\'appui', 'Remplacement des ardoises ou tuiles abîmées', 'Reprise des solins, noues et abergements'],
      when: ['Tache ou auréole au plafond', 'Odeur d\'humidité dans les combles', 'Isolant mouillé ou tassé'] },
    { slug: 'fenetres-de-toit', icon: 'sun', name: 'Fenêtres de toit', short: 'Création, remplacement, raccords étanches.',
      lead: 'Faire entrer la lumière jusque dans les combles.',
      text: 'Pour créer une ouverture, nous adaptons la charpente aux dimensions de la fenêtre. En neuf comme en remplacement, nous reprenons l’isolation autour du cadre et le raccord avec la couverture.',
      inc: ['Création ou remplacement', 'Création d’un chevêtre', 'Raccord d\'étanchéité adapté à la couverture', 'Isolation et finition autour du cadre'],
      when: ['Buée ou gouttes sur l\'ancien vitrage', 'Sensation de froid sous la fenêtre', 'Pièce sombre sous les toits'] },
    { slug: 'isolation', icon: 'layers', name: 'Isolation', short: 'Entre chevrons ou par l\'extérieur.',
      lead: 'Une chambre sous les toits et des combles perdus ne s’isolent pas de la même façon.',
      text: 'Si vous aménagez les combles, nous étudions la pose entre chevrons. Si la couverture doit être refaite, isoler par l’extérieur permet de conserver le volume des pièces sous le toit.',
      inc: ['Isolation entre chevrons ou par l\'extérieur', 'Laine de bois, laine de roche ou panneaux rigides', 'Écran de sous-toiture et pare-vapeur continus', 'Traitement des points froids autour des fenêtres et des conduits'],
      when: ['Étage froid l\'hiver, étouffant l\'été', 'Projet d’aménagement des combles', 'Facture de chauffage qui grimpe'] },
    { slug: 'zinguerie', icon: 'ruler', name: 'Zinguerie', short: 'Noues, faîtages, solins, abergements.',
      lead: 'Au pied d’une cheminée ou à la rencontre de deux pans, le zinc guide la pluie vers la gouttière.',
      text: 'Nous prenons les cotes sur le toit, puis nous plions le zinc ou le cuivre à l’atelier. Chaque pièce vient épouser un angle précis, le long d’une rive, au creux d’une noue ou contre un mur.',
      inc: ['Noues et faîtages', 'Solins et abergements de cheminée', 'Bandes de rive et d\'égout', 'Habillages en zinc ou en cuivre, pliés à vos cotes'],
      when: ['Zinc percé, fendu ou décollé', 'Coulures sur la façade sous une rive', 'Fuite au pied d\'une cheminée'] },
    { slug: 'gouttieres', icon: 'cloud-rain', name: 'Gouttières et descentes', short: 'Zinc ou cuivre, pose et remplacement.',
      lead: 'Quand la gouttière déborde, la façade prend la pluie.',
      text: 'Nous posons ou remplaçons les gouttières et les descentes en zinc ou en cuivre. La pente se règle à la pose pour conduire l’eau jusqu’à la descente.',
      inc: ['Gouttières pendantes ou nantaises', 'Descentes et raccords', 'Réglage des pentes', 'Protections contre les feuilles'],
      when: ['Eau qui déborde de la gouttière', 'Traces vertes ou noires sur la façade', 'Gouttière qui penche ou se décroche'] },
    { slug: 'nettoyage', icon: 'brush', name: 'Nettoyage et démoussage', short: 'Démoussage et entretien du toit.',
      lead: 'Des plaques de mousse masquent parfois une ardoise fendue ou une tuile déplacée.',
      text: 'Nous adaptons le nettoyage à l’état du toit. Une fois les mousses et les lichens retirés, nous vérifions la couverture. Le traitement et l’hydrofuge dépendent du matériau et de son état.',
      inc: ['Démoussage manuel ou à basse pression', 'Traitement anti-mousse', 'Hydrofuge si nécessaire', 'Contrôle et remplacement des éléments cassés'],
      when: ['Mousse visible depuis le jardin', 'Gouttières qui se bouchent vite', 'Ardoises qui restent sombres après la pluie'] },
    { slug: 'travaux-sur-corde', icon: 'mountain', name: 'Travaux sur corde', short: 'Réparations en accès difficile.',
      lead: 'Dans une cour étroite, l’accès sur corde permet d’atteindre certaines toitures.',
      text: 'Nos cordistes interviennent sur les versants difficiles d’accès. Selon la configuration du toit, ils peuvent contrôler une souche de cheminée, reprendre un raccord ou nettoyer la couverture.',
      inc: ['Réparations ponctuelles en hauteur', 'Contrôle et photos des zones inaccessibles', 'Nettoyage et démoussage', 'Mise en sécurité après tempête'],
      when: ['Accès impossible pour un échafaudage', 'Petite réparation sur un toit très haut', 'Zone à inspecter en hauteur'] },
    { slug: 'charpente', icon: 'triangle', name: 'Charpente', short: 'Contrôle, traitement, renfort, remplacement.',
      lead: 'Avant de recouvrir la charpente, nous examinons les bois.',
      text: 'Près d’une ancienne fuite, nous vérifions l’état des chevrons et des pièces qui les portent. Selon ce que nous trouvons, nous traitons le bois, renforçons une pièce ou la remplaçons.',
      inc: ['Diagnostic des bois', 'Traitement préventif ou curatif', 'Renfort et remplacement de pièces', 'Reprise des niveaux avant couverture'],
      when: ['Faîtage qui ondule', 'Sciure ou petits trous dans les bois', 'Bois sombre ou mou près d\'une fuite'] },
    { slug: 'grutage', icon: 'construction', name: 'Grutage', short: 'Levage de matériaux et de charpentes.',
      lead: 'Une palette d’ardoises, une ferme de charpente… Certaines pièces arrivent par les airs.',
      text: 'Nous préparons le levage avec la grue adaptée au chantier. Accès, autorisation de voirie, balisage au sol et emplacement de dépose sont prévus avant l’arrivée des matériaux.',
      inc: ['Levage de matériaux et de charpentes', 'Demandes d\'autorisation de voirie', 'Balisage et sécurité', 'Évacuation des gravats'],
      when: ['Maison sans accès direct', 'Charpente ou fenêtres de grande taille', 'Matériaux lourds à lever'] },
  ];
  function buildTiles() {
    $('tiles').innerHTML = SERVICES.map((s, i) => `<a class="tile" href="#prestation/${s.slug}" data-go="prestation" data-arg="${s.slug}"><figure class="tile-ph"><img src="assets/ph/presta-${s.slug}.jpg" alt="" width="1920" height="1080" decoding="async" fetchpriority="low"></figure><div><b>${s.name}</b><small>${s.short}</small></div></a>`).join('');
  }
  function renderService(slug) {
    const i = SERVICES.findIndex(s => s.slug === slug), s = SERVICES[i], prev = SERVICES[(i + SERVICES.length - 1) % SERVICES.length], next = SERVICES[(i + 1) % SERVICES.length];
    $('pd').innerHTML = `<figure class="pd-ph"><img src="assets/ph/presta-${s.slug}.jpg" alt="${s.name}" width="1400" height="875"></figure>
      <div><h1><i data-icon="${s.icon}"></i><span>${s.name}</span></h1>
      <p class="pd-lead">${s.lead}</p><p class="t">${s.text}</p>
      <h2>Les travaux prévus</h2><ul>${s.inc.map(x => `<li>${x}</li>`).join('')}</ul>
      <h2>Quand intervenir</h2><ul>${s.when.map(x => `<li>${x}</li>`).join('')}</ul>
      <a class="btn" href="#estimation" data-go="estimation"><span>Estimer mes travaux</span></a></div>
      <nav class="pd-nav"><a href="#prestation/${prev.slug}" data-go="prestation" data-arg="${prev.slug}">← ${prev.name}</a><a href="#prestation/${next.slug}" data-go="prestation" data-arg="${next.slug}">${next.name} →</a></nav>`;
    placeIcons($('pd'));
  }

  /* ---------- réalisations : avant / après (seul le toit change entre les deux photos) ---------- */
  const WORKS = [
    { t: 'Réfection complète en ardoise', m: 'Saint-Cloud, 180 m², 4 semaines',
      a: 'Plusieurs ardoises avaient glissé ou cassé. La mousse couvrait une partie du versant et l’eau entrait dans les combles.',
      b: 'Sous les ardoises naturelles neuves, nous avons aussi repris l’écran de sous-toiture et l’isolation.' },
    { t: 'Zinguerie, noues et faîtage', m: 'Rueil-Malmaison, 95 m², 2 semaines',
      a: 'Ardoises manquantes près de la noue et faîtage ouvert : chaque pluie laissait une trace au plafond.',
      b: 'Noues et faîtage refaits en zinc, ardoises remplacées. Plus une goutte, et l\'isolant a pu sécher.' },
    { t: 'Isolation par l\'extérieur', m: 'Suresnes, 140 m², 5 semaines',
      a: 'Toiture fatiguée et rien dessous pour retenir la chaleur : froid l\'hiver, étouffant l\'été.',
      b: 'Isolant posé par-dessus la charpente, puis couverture neuve. Le confort a changé dès le premier hiver.' },
  ];
  // accueil : même curseur avant / après que sur la page Réalisations
  { const bh = $('baHome'); if (bh) { const r = bh.querySelector('.ba-range'); r.addEventListener('input', () => bh.style.setProperty('--x', r.value + '%')); } }
  function buildReal() {
    const ba = $('ba'), range = $('baRange'), before = $('baBefore'), after = $('baAfter'), list = $('realList');
    const set = v => ba.style.setProperty('--x', v + '%');
    range.addEventListener('input', () => set(range.value));
    list.innerHTML = WORKS.map((w, i) => `<li${i ? '' : ' class="on"'}><button type="button" data-k="${i}" aria-pressed="${i ? 'false' : 'true'}"><img src="assets/ph/real-${i + 1}-apres.jpg" alt="" width="1600" height="1000" decoding="async"><span><b>${w.t}</b><small>${w.m}</small></span></button></li>`).join('');
    const show = i => {
      list.querySelectorAll('li').forEach((li, j) => { li.classList.toggle('on', i === j); li.firstElementChild.setAttribute('aria-pressed', i === j); });
      before.src = `assets/ph/real-${i + 1}-avant.jpg`; after.src = `assets/ph/real-${i + 1}-apres.jpg`;
      $('baTxtA').textContent = WORKS[i].a; $('baTxtB').textContent = WORKS[i].b;
      range.value = 50; set(50);
    };
    list.querySelectorAll('button').forEach(b => b.addEventListener('click', () => show(+b.dataset.k)));
    show(0);
  }

  /* ---------- estimation (grille de démonstration, à caler sur les devis de l'artisan) ---------- */
  const RATE = { // € TTC par m², [essentiel, confort, haut de gamme]
    entretien: { ardoise: [22, 32, 45], tuile: [18, 26, 38], zinc: [20, 30, 42] },
    reparation: { ardoise: [60, 90, 130], tuile: [50, 75, 110], zinc: [70, 100, 140] },
    refection: { ardoise: [180, 240, 320], tuile: [140, 185, 250], zinc: [220, 290, 370] },
  };
  const OPT = { isolation: [55, 75, 105], velux: [1300, 1700, 2300], gouttieres: [28, 40, 56] };
  const MIN = [450, 650, 900];
  const state = { type: 'ardoise', need: 'reparation', opts: new Set(), surf: 120 };
  const euro = n => Math.round(n / 50) * 50;
  const fmt = n => n.toLocaleString('fr-FR').replace(/ | /g, ' ');
  function computeBudgets() {
    const S = state.surf, out = [0, 1, 2].map(i => {
      let v = RATE[state.need][state.type][i] * S;
      if (state.opts.has('isolation')) v += OPT.isolation[i] * S;
      if (state.opts.has('velux')) v += OPT.velux[i];
      if (state.opts.has('gouttieres')) v += OPT.gouttieres[i] * Math.round(S / 4.5);
      return Math.max(euro(v), MIN[i]);
    });
    document.querySelectorAll('#budgets .bud b').forEach((b, i) => { b.textContent = `${fmt(out[i])} à ${fmt(euro(out[i] * 1.18))}\u00a0€`; });
    const T = state.type, M3 = (a, t, z) => ({ ardoise: a, tuile: t, zinc: z })[T];
    const BUD = {
      entretien: ['Nettoyage du toit et contrôle des fixations.',
        M3('Nettoyage, gouttières dégagées, ardoises glissées remises en place.', 'Nettoyage, gouttières dégagées, tuiles cassées remplacées.', 'Nettoyage, gouttières dégagées, joints et agrafes contrôlés.'),
        'Entretien complet, petites réparations comprises, photos de chaque versant.'],
      reparation: ['Réparation de la partie endommagée.',
        M3('Ardoises remplacées, raccords en zinc refaits.', 'Tuiles remplacées, raccords en zinc refaits.', 'Feuilles de zinc remplacées, soudures reprises.'),
        'Réparation et vérification de tout le versant.'],
      refection: [M3('Pose d’une couverture en ardoise standard.', 'Pose d’une couverture en tuile standard.', 'Pose d’une couverture en zinc naturel standard.'),
        M3('Ardoise garantie 30 ans, raccords en zinc.', 'Tuile garantie 30 ans, raccords en zinc.', 'Zinc naturel, garanti 30 ans.'),
        M3('Ardoise naturelle de premier choix, raccords en cuivre.', 'Tuiles en terre cuite de premier choix, raccords en cuivre.', 'Couverture en zinc prépatiné, assemblée à joint debout.')],
    }[state.need];
    const txt = document.querySelectorAll('#budgets .bud span'); txt.forEach((el, i) => { if (BUD[i]) el.textContent = BUD[i]; });
  }
  function buildEstimation() {
    document.querySelectorAll('.seg').forEach(seg => {
      const name = seg.dataset.name, multi = seg.classList.contains('multi');
      seg.querySelectorAll('button').forEach(b => { b.setAttribute('aria-pressed', b.classList.contains('on')); b.addEventListener('click', () => {
        if (multi) { b.classList.toggle('on'); b.classList.contains('on') ? state.opts.add(b.dataset.v) : state.opts.delete(b.dataset.v); }
        else { seg.querySelectorAll('button').forEach(x => { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); }); b.classList.add('on'); state[name] = b.dataset.v; }
        b.setAttribute('aria-pressed', b.classList.contains('on'));
        computeBudgets();
      }); });
    });
    const surf = $('surf'), surfOut = $('surfOut');
    surf.addEventListener('input', () => { state.surf = +surf.value; surfOut.textContent = state.surf + ' m²'; computeBudgets(); });
    computeBudgets();
    const grid = $('agGrid'), days = [], d = new Date(); d.setDate(d.getDate() + 1);
    while (days.length < 6) { if (d.getDay() !== 0) days.push(new Date(d)); d.setDate(d.getDate() + 1); }
    const fmtD = x => x.toLocaleDateString('fr-FR', { weekday: 'short' });
    const fmtM = x => x.toLocaleDateString('fr-FR', { month: 'short' });
    const slots = ['8 h 30', '11 h 00', '14 h 30'];
    grid.innerHTML = days.map((x, di) => `<div class="ag-day"><em>${fmtD(x)}</em><strong>${x.getDate()}</strong><em class="ag-m">${fmtM(x)}</em>${slots.map((s, si) => `<button type="button" data-d="${di}" data-s="${si}" ${((di * 7 + si * 3) % 5 === 0) ? 'disabled' : ''}>${s}</button>`).join('')}</div>`).join('');
    let pick = null;
    const who = $('agWho'), nameI = $('agName'), telI = $('agTel'), err = $('agErr');
    grid.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      grid.querySelectorAll('button').forEach(x => x.classList.remove('on')); b.classList.add('on');
      pick = { d: days[+b.dataset.d], s: slots[+b.dataset.s] };
      $('agDone').hidden = true; who.hidden = false; err.textContent = '';
      $('agPick').textContent = `${pick.d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} à ${pick.s}`;
      who.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }));
    $('agOk').addEventListener('click', () => {
      const n = nameI.value.trim(), t = telI.value.replace(/[^0-9+]/g, '');
      if (!pick) return;
      if ((n.match(/\p{L}/gu) || []).length < 2) { err.textContent = 'Indiquez votre nom.'; nameI.focus(); return; }
      if (!/^(\+33|0)[1-9][0-9]{8}$/.test(t)) { err.textContent = 'Indiquez un numéro de téléphone français valide (10 chiffres).'; telI.focus(); return; }
      err.textContent = ''; who.hidden = true;
      $('agTxt').textContent = `${pick.d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} à ${pick.s}, au nom de ${n}.`;
      $('agDone').hidden = false; $('agDone').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    $('estForm').addEventListener('submit', e => e.preventDefault());
  }

  /* ---------- démarrage ---------- */
  fetch('assets/icons.json').then(r => r.json()).then(ic => { ICONS = ic; buildTiles(); placeIcons(); buildEstimation(); buildReal(); return loadImg('assets/villa.jpg'); })
    .then(im => {
      villa = im; bar.style.width = '100%'; resize();
      // largeur réelle du petit toit à l'écran : au-delà de 1250 points, on prend les grandes images
      SET = (BOX.w * W * Math.min(dpr, 2) / fullView().w > 1250) ? 'm2' : 's2';   // téléphones aussi : images du toit en grande taille
      if (W < 700) AHEAD = 14;       // téléphone : petite fenêtre d'images décodées, pour la mémoire
      // la page s'ouvre tout de suite sur la villa nette et le titre
      ready = true;
      $('loader').classList.add('done'); document.body.classList.remove('locked');
      if (!SIMPLE) initGS();
      const h = fromHash(); if (h.p !== 'accueil') go(h.p, false, h.arg); else { camU = progressU(); prevU = camU; resize(); }
      window.__ready = true;
      // les images du toit arrivent pendant que le visiteur lit ; si un geste arrive avant la fin, une barre fine patiente (voir stepTo)
      if (SIMPLE) return;   // version simple : on ne télécharge pas les images du toit
      let next = 1;
      const worker = async () => { while (next <= LAST) { const i = next++; try { const r = await fetch(`assets/${SET}/${pad3(i)}.webp`); if (r.ok) blobs[i] = await r.blob(); } catch (e) { /* image absente : on garde la précédente */ } dlCount++; if (i <= 14) decode(i); } };
      return Promise.all(Array.from({ length: 8 }, worker));
    })
    .then(() => { dlDone = true; window.__roofReady = true; if (GS && !st.anim) drawGS();
      loadImg('assets/open_hi2.webp').then(im => { hiImg = im; if (GS) drawGS(); else request(); }).catch(() => {});
    })
    .catch(err => { console.error(err); bar.style.background = '#c0392b'; });
})();
