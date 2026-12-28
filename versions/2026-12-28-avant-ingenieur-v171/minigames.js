// ═══════════════════════════════════════════════════════════════════
// AMONG US · Mini-jeux téléphone (mode Téléphones, 1 mini-jeu + 2 défis)
// 8 des 16 missions sont des mini-jeux rapides sur téléphone
// (10 à 25 s, jouables à une main, sans son, 100 % locaux).
// Les 8 autres missions restent des défis physiques muraux.
// Chaque joueur reçoit 1 mini-jeu (≤ 2 joueurs/mini-jeu) et 2 défis (≤ 4 joueurs/défi).
// ═══════════════════════════════════════════════════════════════════

const LIVE_MINIGAMES = {
  1:  { id: 'wires',     title: 'Fils électriques',    hint: 'Relie chaque fil de gauche à sa couleur à droite.' },
  5:  { id: 'numbers',   title: 'Suite 1 à 10',        hint: 'Touche les nombres de 1 à 10 dans l’ordre.' },
  6:  { id: 'simon',     title: 'Séquence réacteur',   hint: 'Observe les cases qui s’allument puis reproduis l’ordre.' },
  9:  { id: 'scan',      title: 'Scanner biométrique', hint: 'Maintiens ton doigt sur le scanner jusqu’à 100 %.' },
  12: { id: 'code',      title: 'Code de sécurité',    hint: 'Recopie les 2 codes affichés sur le post-it.' },
  13: { id: 'asteroids', title: 'Débris spatiaux',     hint: 'Touche 8 météorites pour dégager le radar.' },
  14: { id: 'calibrate', title: 'Calibrage moteur',    hint: 'Appuie sur Calibrer quand le curseur est dans le vert.' },
  16: { id: 'sliders',   title: 'Propulseurs',         hint: 'Aligne les 4 curseurs dans la zone verte.' },
};

const liveMinigameFor = m => LIVE_MINIGAMES[Number(m)] || null;

const mgState = { open: false, missionId: null, onWin: null, won: false, cleanups: [] };

function mgCleanup() {
  mgState.cleanups.forEach(fn => { try { fn(); } catch {} });
  mgState.cleanups = [];
}
function mgTimeout(fn, ms) {
  const id = setTimeout(fn, ms);
  mgState.cleanups.push(() => clearTimeout(id));
  return id;
}
function mgInterval(fn, ms) {
  const id = setInterval(fn, ms);
  mgState.cleanups.push(() => clearInterval(id));
  return id;
}
function mgRaf(step) {
  let alive = true, id = 0;
  const loop = t => { if (!alive) return; step(t); if (alive) id = requestAnimationFrame(loop); };
  id = requestAnimationFrame(loop);
  mgState.cleanups.push(() => { alive = false; cancelAnimationFrame(id); });
}
function mgShuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function mgClose() {
  mgCleanup();
  mgState.open = false;
  mgState.missionId = null;
  mgState.onWin = null;
  mgState.won = false;
  const el = document.getElementById('mg-modal');
  if (el) { el.classList.remove('open'); el.hidden = true; el.innerHTML = ''; }
}

function mgWin() {
  if (!mgState.open || mgState.won) return;
  mgState.won = true;
  mgCleanup();
  const body = document.getElementById('mg-body');
  if (body) {
    const banner = document.createElement('div');
    banner.className = 'mg-win-banner';
    banner.textContent = 'MISSION VALIDÉE !';
    body.appendChild(banner);
  }
  const cb = mgState.onWin;
  if (cb) cb();
  mgTimeout(mgClose, 750);
}

function mgOpen(missionId, onWin) {
  const def = liveMinigameFor(missionId);
  const el = document.getElementById('mg-modal');
  if (!def || !el) return;
  mgClose();
  mgState.open = true;
  mgState.missionId = Number(missionId);
  mgState.onWin = onWin;
  mgState.won = false;
  const floor = typeof MISSION_FLOOR_BY_ID !== 'undefined' ? MISSION_FLOOR_BY_ID[missionId] : 'rdc';
  el.hidden = false;
  el.innerHTML = `
    <div class="mg-card" role="dialog" aria-modal="true" aria-label="${def.title}">
      <div class="mg-head">
        <span class="mg-num ${floor}">N°${pad2(missionId)}</span>
        <div class="mg-head-info">
          <div class="mg-title">${def.title}</div>
          <div class="mg-hint">${def.hint}</div>
        </div>
        <button type="button" class="mg-close" onclick="mgClose()" aria-label="Fermer">×</button>
      </div>
      <div class="mg-body" id="mg-body"></div>
    </div>`;
  el.classList.add('open');
  const body = document.getElementById('mg-body');
  const runners = {
    wires: mgRunWires,
    simon: mgRunSimon,
    numbers: mgRunNumbers,
    calibrate: mgRunCalibrate,
    scan: mgRunScan,
    code: mgRunCode,
    asteroids: mgRunAsteroids,
    sliders: mgRunSliders,
  };
  (runners[def.id] || mgRunNumbers)(body);
}

// ── 1. FILS ÉLECTRIQUES (Mission 01) ────────────────────────────────
function mgRunWires(body) {
  const palette = [
    { id: 'r', name: 'Rouge', hex: '#ff4d5e' },
    { id: 'b', name: 'Bleu',  hex: '#3d8bfd' },
    { id: 'y', name: 'Jaune', hex: '#ffd84d' },
    { id: 'p', name: 'Rose',  hex: '#f06292' },
  ];
  const left = mgShuffle(palette);
  let right = mgShuffle(palette);
  if (right.every((c, i) => c.id === left[i].id)) right.push(right.shift());
  const linked = new Set();
  let selLeft = null;

  body.innerHTML = `
    <div class="mg-status" id="mg-wires-status">0 / 4 fils reliés</div>
    <div class="mg-wires-stage" id="mg-wires-stage">
      <svg class="mg-wires-svg" id="mg-wires-svg"></svg>
      <div class="mg-wires-col">
        ${left.map(c => `<button type="button" class="mg-wire-plug" data-side="L" data-c="${c.id}" style="--w:${c.hex}" aria-label="${c.name} gauche"><span></span></button>`).join('')}
      </div>
      <div class="mg-wires-col">
        ${right.map(c => `<button type="button" class="mg-wire-plug" data-side="R" data-c="${c.id}" style="--w:${c.hex}" aria-label="${c.name} droite"><span></span></button>`).join('')}
      </div>
    </div>`;

  const stage = body.querySelector('#mg-wires-stage');
  const svg = body.querySelector('#mg-wires-svg');
  const status = body.querySelector('#mg-wires-status');

  function draw() {
    const sr = stage.getBoundingClientRect();
    if (!sr.width) return;
    svg.setAttribute('viewBox', `0 0 ${sr.width} ${sr.height}`);
    let html = '';
    linked.forEach(cid => {
      const l = stage.querySelector(`[data-side="L"][data-c="${cid}"]`);
      const r = stage.querySelector(`[data-side="R"][data-c="${cid}"]`);
      if (!l || !r) return;
      const lr = l.getBoundingClientRect(), rr = r.getBoundingClientRect();
      const x1 = lr.right - sr.left - 4, y1 = lr.top + lr.height / 2 - sr.top;
      const x2 = rr.left - sr.left + 4,  y2 = rr.top + rr.height / 2 - sr.top;
      const mx = (x1 + x2) / 2;
      const col = palette.find(p => p.id === cid).hex;
      const d = `M${x1} ${y1} C${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
      html += `<path d="${d}" fill="none" stroke="#141a26" stroke-width="16" stroke-linecap="round"/>`;
      html += `<path d="${d}" fill="none" stroke="${col}" stroke-width="9" stroke-linecap="round"/>`;
    });
    svg.innerHTML = html;
  }
  const onResize = () => draw();
  window.addEventListener('resize', onResize);
  mgState.cleanups.push(() => window.removeEventListener('resize', onResize));

  stage.querySelectorAll('.mg-wire-plug').forEach(btn => {
    btn.addEventListener('click', () => {
      if (mgState.won) return;
      const side = btn.dataset.side, cid = btn.dataset.c;
      if (linked.has(cid)) return;
      if (side === 'L') {
        stage.querySelectorAll('.mg-wire-plug.sel').forEach(b => b.classList.remove('sel'));
        selLeft = cid;
        btn.classList.add('sel');
        return;
      }
      if (!selLeft) {
        status.textContent = 'Touche d’abord un fil à gauche.';
        return;
      }
      if (selLeft === cid) {
        linked.add(cid);
        stage.querySelectorAll(`[data-c="${cid}"]`).forEach(b => { b.classList.remove('sel'); b.classList.add('done'); });
        selLeft = null;
        status.textContent = `${linked.size} / 4 fils reliés`;
        draw();
        if (linked.size === 4) mgWin();
      } else {
        btn.classList.add('err');
        stage.querySelectorAll('.mg-wire-plug.sel').forEach(b => b.classList.remove('sel'));
        selLeft = null;
        status.textContent = 'Mauvaise couleur, réessaie !';
        mgTimeout(() => btn.classList.remove('err'), 350);
      }
    });
  });
}

// ── 2. SÉQUENCE RÉACTEUR / SIMON (Mission 04) ───────────────────────
function mgRunSimon(body) {
  const ROUNDS = [3, 4, 5];
  const seq = Array.from({ length: 5 }, () => Math.floor(Math.random() * 9));
  let round = 0, step = 0, locked = true;

  body.innerHTML = `
    <div class="mg-status" id="mg-simon-status">Tour 1 / 3 · Observe…</div>
    <div class="mg-simon-grid" id="mg-simon-grid">
      ${Array.from({ length: 9 }, (_, i) => `<button type="button" class="mg-simon-pad" data-i="${i}" aria-label="Case ${i + 1}"></button>`).join('')}
    </div>`;

  const status = body.querySelector('#mg-simon-status');
  const pads = [...body.querySelectorAll('.mg-simon-pad')];

  function playRound() {
    locked = true;
    step = 0;
    const len = ROUNDS[round];
    status.textContent = `Tour ${round + 1} / ${ROUNDS.length} · Observe…`;
    pads.forEach(p => p.classList.remove('lit', 'err', 'ok'));
    for (let k = 0; k < len; k++) {
      const idx = seq[k];
      mgTimeout(() => { pads[idx].classList.add('lit'); }, 450 + k * 520);
      mgTimeout(() => { pads[idx].classList.remove('lit'); }, 450 + k * 520 + 320);
    }
    mgTimeout(() => {
      locked = false;
      status.textContent = `Tour ${round + 1} / ${ROUNDS.length} · À toi ! (${len} cases)`;
    }, 450 + len * 520 + 80);
  }

  pads.forEach((pad, idx) => {
    pad.addEventListener('click', () => {
      if (locked || mgState.won) return;
      if (seq[step] === idx) {
        pad.classList.add('ok');
        mgTimeout(() => pad.classList.remove('ok'), 220);
        step++;
        if (step === ROUNDS[round]) {
          locked = true;
          round++;
          if (round >= ROUNDS.length) mgWin();
          else {
            status.textContent = 'Bien joué ! Tour suivant…';
            mgTimeout(playRound, 550);
          }
        }
      } else {
        locked = true;
        pad.classList.add('err');
        status.textContent = 'Raté ! Regarde à nouveau…';
        mgTimeout(() => { pad.classList.remove('err'); playRound(); }, 700);
      }
    });
  });

  playRound();
}

// ── 3. SUITE 1 À 10 (Mission 05) ────────────────────────────────────
function mgRunNumbers(body) {
  const nums = mgShuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  let next = 1;

  body.innerHTML = `
    <div class="mg-status" id="mg-num-status">Prochain nombre : 1 (0 / 10)</div>
    <div class="mg-num-grid">
      ${nums.map(n => `<button type="button" class="mg-num-btn" data-n="${n}">${n}</button>`).join('')}
    </div>`;

  const status = body.querySelector('#mg-num-status');
  const btns = [...body.querySelectorAll('.mg-num-btn')];

  btns.forEach(btn => {
    btn.addEventListener('click', () => {
      if (mgState.won) return;
      const n = Number(btn.dataset.n);
      if (n === next) {
        btn.classList.add('done');
        next++;
        if (next > 10) {
          status.textContent = '10 / 10 · Parfait !';
          mgWin();
        } else {
          status.textContent = `Prochain nombre : ${next} (${next - 1} / 10)`;
        }
      } else if (!btn.classList.contains('done')) {
        btn.classList.add('err');
        next = 1;
        btns.forEach(b => b.classList.remove('done'));
        status.textContent = 'Erreur ! On repart de 1.';
        mgTimeout(() => btn.classList.remove('err'), 350);
      }
    });
  });
}

// ── 4. CALIBRAGE MOTEUR (Mission 08) ────────────────────────────────
function mgRunCalibrate(body) {
  const STAGES = [
    { speed: 0.00145, zoneStart: 36, zoneEnd: 64 },
    { speed: 0.00185, zoneStart: 37, zoneEnd: 63 },
    { speed: 0.00225, zoneStart: 38, zoneEnd: 62 },
  ];
  let stage = 0, pos = 0, phase = 0, lastT = 0;

  body.innerHTML = `
    <div class="mg-status" id="mg-cal-status">Jauge 1 / 3</div>
    <div class="mg-cal-list">
      ${STAGES.map((s, i) => `
        <div class="mg-cal-row${i === 0 ? ' active' : ''}" data-s="${i}">
          <div class="mg-cal-track">
            <div class="mg-cal-zone" style="left:${s.zoneStart}%;width:${s.zoneEnd - s.zoneStart}%"></div>
            <div class="mg-cal-cursor" data-cur="${i}"></div>
          </div>
          <span class="mg-cal-led" data-led="${i}"></span>
        </div>`).join('')}
    </div>
    <button type="button" class="btn-chunky green mg-cal-btn" id="mg-cal-btn">CALIBRER</button>`;

  const status = body.querySelector('#mg-cal-status');
  const rows = [...body.querySelectorAll('.mg-cal-row')];
  const curs = [...body.querySelectorAll('.mg-cal-cursor')];
  const btn = body.querySelector('#mg-cal-btn');

  mgRaf(t => {
    if (!lastT) lastT = t;
    const dt = Math.min(50, t - lastT);
    lastT = t;
    phase += dt * STAGES[stage].speed * Math.PI;
    pos = 50 + 46 * Math.sin(phase);
    curs[stage].style.left = pos + '%';
  });

  const hit = e => {
    e.preventDefault();
    if (mgState.won) return;
    const s = STAGES[stage];
    if (pos >= s.zoneStart && pos <= s.zoneEnd) {
      rows[stage].classList.remove('active');
      rows[stage].classList.add('done');
      stage++;
      if (stage >= STAGES.length) {
        status.textContent = '3 / 3 · Moteur calibré !';
        mgWin();
      } else {
        phase = 0;
        rows[stage].classList.add('active');
        status.textContent = `Jauge ${stage + 1} / 3`;
      }
    } else {
      rows[stage].classList.add('err');
      status.textContent = `Trop tôt ou trop tard ! Réessaie (jauge ${stage + 1} / 3)`;
      mgTimeout(() => rows[stage].classList.remove('err'), 320);
    }
  };
  btn.addEventListener('pointerdown', hit);
}

// ── 5. SCANNER BIOMÉTRIQUE (Mission 09) ─────────────────────────────
function mgRunScan(body) {
  const DURATION = 8000;
  let holding = false, startT = 0, pct = 0;
  const CIRC = 2 * Math.PI * 58;

  body.innerHTML = `
    <div class="mg-status" id="mg-scan-status">Pose ton doigt et ne lâche pas (8 s)</div>
    <div class="mg-scan-wrap">
      <button type="button" class="mg-scan-pad" id="mg-scan-pad" aria-label="Scanner biométrique">
        <svg viewBox="0 0 140 140" class="mg-scan-ring">
          <circle cx="70" cy="70" r="58" class="mg-scan-bg"/>
          <circle cx="70" cy="70" r="58" class="mg-scan-fg" id="mg-scan-fg" style="stroke-dasharray:${CIRC};stroke-dashoffset:${CIRC}"/>
        </svg>
        <div class="mg-scan-beam"></div>
        <div class="mg-scan-pct" id="mg-scan-pct">0 %</div>
      </button>
    </div>`;

  const status = body.querySelector('#mg-scan-status');
  const pad = body.querySelector('#mg-scan-pad');
  const fg = body.querySelector('#mg-scan-fg');
  const pctEl = body.querySelector('#mg-scan-pct');

  function setProgress(p) {
    pct = Math.max(0, Math.min(1, p));
    fg.style.strokeDashoffset = CIRC * (1 - pct);
    pctEl.textContent = `${Math.round(pct * 100)} %`;
  }

  mgRaf(t => {
    if (!holding || mgState.won) return;
    if (!startT) startT = t;
    const p = (t - startT) / DURATION;
    setProgress(p);
    if (p >= 1) {
      holding = false;
      pad.classList.remove('holding');
      status.textContent = 'Identité vérifiée !';
      mgWin();
    }
  });

  const startHold = e => {
    e.preventDefault();
    if (mgState.won) return;
    holding = true;
    startT = 0;
    pad.classList.add('holding');
    status.textContent = 'Analyse en cours… reste immobile !';
  };
  const stopHold = () => {
    if (!holding || mgState.won) return;
    holding = false;
    startT = 0;
    pad.classList.remove('holding');
    setProgress(0);
    status.textContent = 'Doigt levé ! Recommence sans lâcher.';
  };
  pad.addEventListener('pointerdown', startHold);
  pad.addEventListener('pointerup', stopHold);
  pad.addEventListener('pointercancel', stopHold);
  pad.addEventListener('pointerleave', stopHold);
  pad.addEventListener('contextmenu', e => e.preventDefault());
}

// ── 6. CODE DE SÉCURITÉ (Mission 12) ────────────────────────────────
function mgRunCode(body) {
  const gen = () => Array.from({ length: 5 }, () => Math.floor(Math.random() * 10)).join('');
  const codes = [gen(), gen()];
  let idx = 0, typed = '';

  body.innerHTML = `
    <div class="mg-status" id="mg-code-status">Code 1 / 2</div>
    <div class="mg-code-top">
      <div class="mg-postit"><small>CODE</small><strong id="mg-code-target">${codes[0]}</strong></div>
      <div class="mg-lcd" id="mg-code-lcd">_ _ _ _ _</div>
    </div>
    <div class="mg-keypad">
      ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button type="button" class="mg-key" data-k="${d}">${d}</button>`).join('')}
      <button type="button" class="mg-key act" data-k="C">Eff.</button>
      <button type="button" class="mg-key" data-k="0">0</button>
      <button type="button" class="mg-key ok" data-k="OK">OK</button>
    </div>`;

  const status = body.querySelector('#mg-code-status');
  const target = body.querySelector('#mg-code-target');
  const lcd = body.querySelector('#mg-code-lcd');

  function renderLcd() {
    const chars = typed.split('');
    while (chars.length < 5) chars.push('_');
    lcd.textContent = chars.join(' ');
  }

  body.querySelectorAll('.mg-key').forEach(btn => {
    btn.addEventListener('click', () => {
      if (mgState.won) return;
      const k = btn.dataset.k;
      if (k === 'C') { typed = typed.slice(0, -1); renderLcd(); return; }
      if (k === 'OK') {
        if (typed === codes[idx]) {
          idx++;
          typed = '';
          if (idx >= codes.length) {
            lcd.textContent = 'VALIDE';
            mgWin();
          } else {
            target.textContent = codes[idx];
            status.textContent = `Code ${idx + 1} / ${codes.length}`;
            renderLcd();
          }
        } else {
          lcd.classList.add('err');
          typed = '';
          status.textContent = `Code incorrect ! Réessaie (${idx + 1} / 2)`;
          renderLcd();
          mgTimeout(() => lcd.classList.remove('err'), 350);
        }
        return;
      }
      if (typed.length < 5) { typed += k; renderLcd(); }
    });
  });
}

// ── 7. DÉBRIS SPATIAUX (Mission 13) ─────────────────────────────────
function mgRunAsteroids(body) {
  const TARGET = 8;
  let hits = 0;

  body.innerHTML = `
    <div class="mg-status" id="mg-ast-status">0 / ${TARGET} débris détruits</div>
    <div class="mg-radar" id="mg-radar">
      <div class="mg-radar-grid"></div>
    </div>`;

  const status = body.querySelector('#mg-ast-status');
  const radar = body.querySelector('#mg-radar');
  const rocks = [];

  function spawnRock() {
    if (mgState.won || rocks.length >= 4) return;
    const fromLeft = Math.random() < 0.5;
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'mg-rock';
    el.setAttribute('aria-label', 'Météorite');
    const r = {
      el,
      x: fromLeft ? -10 : 108,
      y: 12 + Math.random() * 72,
      vx: (fromLeft ? 1 : -1) * (18 + Math.random() * 18),
      vy: (Math.random() - 0.5) * 14,
      dead: false,
    };
    el.style.left = r.x + '%';
    el.style.top = r.y + '%';
    el.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (r.dead || mgState.won) return;
      r.dead = true;
      el.classList.add('pop');
      hits++;
      status.textContent = `${hits} / ${TARGET} débris détruits`;
      mgTimeout(() => el.remove(), 180);
      if (hits >= TARGET) mgWin();
      else spawnRock();
    });
    radar.appendChild(el);
    rocks.push(r);
  }

  spawnRock();
  mgTimeout(spawnRock, 350);
  mgTimeout(spawnRock, 750);
  mgInterval(spawnRock, 900);

  let lastT = 0;
  mgRaf(t => {
    if (!lastT) lastT = t;
    const dt = Math.min(50, t - lastT) / 1000;
    lastT = t;
    for (let i = rocks.length - 1; i >= 0; i--) {
      const r = rocks[i];
      if (r.dead) { rocks.splice(i, 1); continue; }
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      if (r.y < 8 || r.y > 88) r.vy = -r.vy;
      if (r.x < -16 || r.x > 116) { r.el.remove(); rocks.splice(i, 1); continue; }
      r.el.style.left = r.x + '%';
      r.el.style.top = r.y + '%';
    }
  });
}

// ── 8. ALIGNEMENT DES PROPULSEURS (Mission 16) ──────────────────────
function mgRunSliders(body) {
  const MIN = 42, MAX = 58;
  const starts = Array.from({ length: 4 }, () => Math.random() < 0.5
    ? Math.floor(5 + Math.random() * 20)
    : Math.floor(75 + Math.random() * 20));

  body.innerHTML = `
    <div class="mg-status" id="mg-sl-status">0 / 4 propulseurs alignés</div>
    <div class="mg-sl-list">
      ${starts.map((v, i) => `
        <div class="mg-sl-row" data-i="${i}">
          <span class="mg-sl-lbl">P${i + 1}</span>
          <div class="mg-sl-wrap">
            <div class="mg-sl-zone"></div>
            <input type="range" class="mg-sl-input" min="0" max="100" value="${v}" aria-label="Propulseur ${i + 1}">
          </div>
          <span class="mg-sl-led"></span>
        </div>`).join('')}
    </div>`;

  const status = body.querySelector('#mg-sl-status');
  const rows = [...body.querySelectorAll('.mg-sl-row')];
  const inputs = [...body.querySelectorAll('.mg-sl-input')];

  function checkAll() {
    if (mgState.won) return;
    let ok = 0;
    inputs.forEach((inp, i) => {
      const v = Number(inp.value);
      const good = v >= MIN && v <= MAX;
      rows[i].classList.toggle('ok', good);
      if (good) ok++;
    });
    status.textContent = `${ok} / 4 propulseurs alignés`;
    if (ok === 4) mgWin();
  }
  inputs.forEach(inp => inp.addEventListener('input', checkAll));
}
