// ═══════════════════════════════════════════════════════════════════
// AMONG US · Mode Développeur (Simulateur de partie en solo)
// Permet de simuler une partie complète de 6 à 16 joueurs sur un seul
// écran : la tablette du MJ à gauche, le téléphone du joueur choisi à
// droite, branchés sur une base en mémoire partagée via postMessage.
// Aucune donnée n'est envoyée à Firebase ni écrite dans localStorage.
// Fonctionne sur Vercel (HTTPS), en local (http://) et même en file://.
// ═══════════════════════════════════════════════════════════════════

const DEV_NAMES = [
  'Alice', 'Bob', 'Chloé', 'David', 'Eva', 'Félix', 'Gaël', 'Hugo',
  'Inès', 'Jules', 'Kenza', 'Léo', 'Maya', 'Noé', 'Océane', 'Paul',
];
const DEV_ROLE_SHORT = {
  crewmate: 'Crew', impostor: 'Imp', vampire: 'Vamp',
  sheriff: 'Shér', engineer: 'Ing', angel: 'Ange',
};

// Repli de chiffrement uniquement pour le mode dév ouvert en file:// (où
// crypto.subtle est désactivé par le navigateur). Produit 102 caractères
// base64url comme AES-GCM, sans jamais être utilisé hors mode dév.
const devHasCrypto = () => Boolean(window.crypto && crypto.subtle);
function devFallbackKey() {
  const b = new Uint8Array(16);
  if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  return liveB64(b);
}
function devFallbackSeal(name, uid) {
  const raw = new Uint8Array(76);
  const enc = new TextEncoder().encode(name).slice(0, 48);
  const tag = new TextEncoder().encode(uid);
  for (let i = 0; i < 12; i++) raw[i] = (i * 37 + 19) & 255;
  for (let i = 0; i < 48; i++) raw[12 + i] = (enc[i] || 0) ^ tag[i % tag.length] ^ 0x5a;
  return liveB64(raw);
}
function devFallbackOpen(sealed, uid) {
  try {
    const raw = liveUnB64(sealed);
    const tag = new TextEncoder().encode(uid);
    const plain = new Uint8Array(48);
    for (let i = 0; i < 48; i++) plain[i] = raw[12 + i] ^ tag[i % tag.length] ^ 0x5a;
    let end = plain.length;
    while (end && plain[end - 1] === 0) end--;
    return new TextDecoder().decode(plain.slice(0, end)) || '?';
  } catch { return '?'; }
}

async function devSeal(name, uid, keyObj) {
  if (devHasCrypto() && keyObj) {
    const prevKey = live.key;
    live.key = keyObj;
    try { return await liveSealName(name, uid); }
    finally { live.key = prevKey; }
  }
  return devFallbackSeal(name, uid);
}

// ═══════════════════════════════════════════════════════════════════
// CÔTÉ IFRAME (?dev=host ou ?dev=player) : backend simulé via postMessage
// ═══════════════════════════════════════════════════════════════════
function devInstallIframeBackend() {
  const kind = URL_PARAMS.get('dev');
  const uid = URL_PARAMS.get('uid') || (kind === 'host' ? 'dev-host' : 'dev-p-0');
  const code = liveCleanCode(URL_PARAMS.get('code') || '');
  const hk = /^#k=([A-Za-z0-9_-]{22})$/.exec(location.hash);
  const keyB64 = hk ? hk[1] : '';

  let reqId = 0, subId = 0;
  const pending = new Map();
  const subs = new Map();

  window.addEventListener('message', e => {
    const m = e.data;
    if (!m || !m.__dev) return;
    if (m.__dev === 'res' && pending.has(m.id)) {
      const { resolve } = pending.get(m.id);
      pending.delete(m.id);
      resolve(m.val);
    } else if (m.__dev === 'evt' && subs.has(m.subId)) {
      subs.get(m.subId)(m.val);
    } else if (m.__dev === 'theme' && typeof setTheme === 'function') {
      document.documentElement.dataset.theme = m.theme;
      syncThemeSwitches();
    }
  });

  const rpc = (op, path, val) => new Promise(resolve => {
    const id = ++reqId;
    pending.set(id, { resolve });
    window.parent.postMessage({ __dev: 'rpc', id, op, path, val }, '*');
  });

  window.__LIVE_BACKEND__ = async () => ({
    uid,
    now: () => Date.now(),
    get: p => rpc('get', p),
    set: (p, v) => rpc('set', p, v),
    update: (p, v) => rpc('update', p, v),
    remove: p => rpc('remove', p),
    on: (p, cb) => {
      const id = ++subId;
      subs.set(id, cb);
      window.parent.postMessage({ __dev: 'sub', subId: id, path: p }, '*');
      return () => {
        subs.delete(id);
        window.parent.postMessage({ __dev: 'unsub', subId: id }, '*');
      };
    },
  });

  // Démarre l'écran MJ ou Joueur directement sur le salon simulé
  window.addEventListener('load', async () => {
    if (!code || !keyB64) return;
    if (kind === 'host') {
      liveReset('host');
      liveEnter('host');
      live.db = await liveBackend();
      live.code = code;
      live.keyB64 = keyB64;
      live.key = devHasCrypto() ? await liveImportKey(keyB64) : { __devFallback: true };
      liveHostOpen(code);
    } else if (kind === 'player') {
      liveReset('player');
      liveEnter('player');
      live.db = await liveBackend();
      live.code = code;
      live.keyB64 = keyB64;
      live.key = devHasCrypto() ? await liveImportKey(keyB64) : { __devFallback: true };
      livePlayerSubscribe(code);
    }
  });
}

// ═══════════════════════════════════════════════════════════════════
// CÔTÉ PARENT (#tab-dev) : simulateur multi-vues + base en mémoire
// ═══════════════════════════════════════════════════════════════════
const devSim = {
  active: false,
  count: 16,
  code: '',
  keyB64: '',
  db: {},
  namesByUid: {},
  selectedUid: 'dev-p-0',
  view: 'split',   // split | host | phone
  subs: new Map(), // key -> { win, subId, path, last }
  busBound: false,
};

function devPrune(o) {
  if (!o || typeof o !== 'object') return;
  for (const k of Object.keys(o)) {
    devPrune(o[k]);
    if (o[k] === null || o[k] === undefined || (typeof o[k] === 'object' && !Array.isArray(o[k]) && !Object.keys(o[k]).length)) {
      delete o[k];
    }
  }
}
function devClone(v) { return v === undefined ? null : JSON.parse(JSON.stringify(v)); }
function devGetAt(p) {
  const v = p.split('/').filter(Boolean).reduce((o, k) => (o == null ? undefined : o[k]), devSim.db);
  return devClone(v);
}
function devSetAt(p, v) {
  const ks = p.split('/').filter(Boolean);
  if (!ks.length) return;
  let o = devSim.db;
  for (let i = 0; i < ks.length - 1; i++) {
    const k = ks[i];
    if (typeof o[k] !== 'object' || o[k] === null) o[k] = {};
    o = o[k];
  }
  if (v === null || v === undefined) delete o[ks[ks.length - 1]];
  else o[ks[ks.length - 1]] = devClone(v);
}
function devBroadcast() {
  for (const [k, s] of [...devSim.subs.entries()]) {
    if (!s.win || s.win.closed) { devSim.subs.delete(k); continue; }
    const val = devGetAt(s.path);
    const json = JSON.stringify(val);
    if (json !== s.last) {
      s.last = json;
      try { s.win.postMessage({ __dev: 'evt', subId: s.subId, val }, '*'); }
      catch { devSim.subs.delete(k); }
    }
  }
  if (devSim.active) devRenderRoster();
}

function devBindBus() {
  if (devSim.busBound) return;
  devSim.busBound = true;
  window.addEventListener('message', e => {
    const m = e.data;
    if (!m || !m.__dev || !e.source) return;
    const win = e.source;
    if (m.__dev === 'rpc') {
      let res = null;
      if (m.op === 'get') res = devGetAt(m.path);
      else if (m.op === 'set') { devSetAt(m.path, m.val); devPrune(devSim.db); devBroadcast(); }
      else if (m.op === 'update') {
        Object.entries(m.val || {}).forEach(([k, v]) => devSetAt(m.path + '/' + k, v));
        devPrune(devSim.db);
        devBroadcast();
      } else if (m.op === 'remove') { devSetAt(m.path, null); devPrune(devSim.db); devBroadcast(); }
      try { win.postMessage({ __dev: 'res', id: m.id, val: res }, '*'); } catch {}
    } else if (m.__dev === 'sub') {
      for (const [k, s] of [...devSim.subs.entries()]) {
        if (s.win === win && s.subId === m.subId) devSim.subs.delete(k);
      }
      const val = devGetAt(m.path);
      const sub = { win, subId: m.subId, path: m.path, last: JSON.stringify(val) };
      devSim.subs.set(`${m.subId}|${m.path}|${Math.random()}`, sub);
      try { win.postMessage({ __dev: 'evt', subId: m.subId, val }, '*'); } catch {}
    } else if (m.__dev === 'unsub') {
      for (const [k, s] of [...devSim.subs.entries()]) {
        if (s.win === win && s.subId === m.subId) devSim.subs.delete(k);
      }
    }
  });
}

function devBaseUrl() { return location.href.split(/[?#]/)[0]; }
function devFrameSrc(kind, uid) {
  return `${devBaseUrl()}?dev=${kind}&code=${devSim.code}&uid=${encodeURIComponent(uid)}#k=${devSim.keyB64}`;
}

function devSyncFramesTheme() {
  if (!devSim.active) return;
  const theme = document.documentElement.dataset.theme || 'light';
  ['dev-host-frame', 'dev-phone-frame'].forEach(id => {
    const f = document.getElementById(id);
    try { if (f && f.contentWindow) f.contentWindow.postMessage({ __dev: 'theme', theme }, '*'); } catch {}
  });
}

async function devOpen(count) {
  devBindBus();
  if (count != null) devSim.count = Math.max(LIVE_MIN, Math.min(LIVE_MAX, Number(count) || 16));
  devSim.active = true;
  document.body.classList.remove('in-game', 'in-live', 'in-player', 'on-accueil');
  document.body.classList.add('in-dev');
  showTab('dev');
  await devStartSim(devSim.count);
}

function devClose() {
  if (typeof mgClose === 'function') mgClose();
  devSim.active = false;
  devSim.db = {};
  devSim.subs.clear();
  const root = document.getElementById('tab-dev');
  if (root) root.innerHTML = '';
  document.body.classList.remove('in-dev');
  showTab('accueil');
}

async function devStartSim(n) {
  n = Math.max(LIVE_MIN, Math.min(LIVE_MAX, Number(n) || devSim.count));
  devSim.count = n;
  devSim.db = {};
  devSim.subs.clear();
  devSim.namesByUid = {};
  devSim.code = liveRandomCode();
  devSim.keyB64 = devHasCrypto() ? liveNewKey() : devFallbackKey();
  const keyObj = devHasCrypto() ? await liveImportKey(devSim.keyB64) : null;
  const colors = liveShuffle(LIVE_COLORS.map((_, i) => i));
  const now = Date.now();
  const players = {};
  for (let i = 0; i < n; i++) {
    const uid = `dev-p-${i}`;
    const name = DEV_NAMES[i] || `Joueur ${i + 1}`;
    devSim.namesByUid[uid] = name;
    players[uid] = {
      name: await devSeal(name, uid, keyObj),
      alive: true,
      joinedAt: now + i,
      color: colors[i],
    };
  }
  devSim.db = {
    rooms: {
      [devSim.code]: {
        meta: { hostUid: 'dev-host', status: 'lobby', createdAt: now },
        players,
      },
    },
  };
  devSim.selectedUid = 'dev-p-0';
  devRenderShell();
}

function devStepCount(delta) {
  const next = Math.max(LIVE_MIN, Math.min(LIVE_MAX, devSim.count + delta));
  if (next !== devSim.count) devStartSim(next);
}

function devSetView(v) {
  devSim.view = v;
  const stage = document.getElementById('dev-stage');
  if (stage) stage.dataset.view = v;
  document.querySelectorAll('.dev-view-btn').forEach(b => b.classList.toggle('active', b.dataset.v === v));
}

function devSelectPlayer(uid, force = false) {
  if (!force && uid === devSim.selectedUid) return;
  devSim.selectedUid = uid;
  const f = document.getElementById('dev-phone-frame');
  if (f) {
    for (const [k, s] of [...devSim.subs.entries()]) {
      if (s.win === f.contentWindow) devSim.subs.delete(k);
    }
    f.src = devFrameSrc('player', uid) + '';
  }
  devRenderRoster();
}

function devTestMinigame(m) {
  if (!m || typeof mgOpen !== 'function') return;
  mgOpen(Number(m), () => liveToast(`Mini-jeu N°${pad2(m)} réussi (test dév).`));
  const sel = document.getElementById('dev-mg-select');
  if (sel) sel.value = '';
}

function devRenderShell() {
  const root = document.getElementById('tab-dev');
  if (!root) return;
  const mgOpts = typeof LIVE_MINIGAMES !== 'undefined'
    ? Object.entries(LIVE_MINIGAMES).map(([m, g]) => `<option value="${m}">N°${pad2(m)} · ${g.title}</option>`).join('')
    : '';
  root.innerHTML = `
    <div class="dev-shell">
      <div class="dev-topbar">
        <div class="dev-brand">
          <span class="dev-badge">DÉV</span>
          <span class="dev-title">Simulateur de partie</span>
          <span class="dev-room-tag">Salon ${devSim.code}</span>
        </div>
        <div class="dev-controls">
          <div class="dev-stepper" title="Nombre de joueurs simulés (6 à 16)">
            <button type="button" onclick="devStepCount(-1)" aria-label="Un joueur de moins">−</button>
            <span>${devSim.count} joueurs</span>
            <button type="button" onclick="devStepCount(1)" aria-label="Un joueur de plus">+</button>
          </div>
          <select id="dev-mg-select" class="dev-select" onchange="devTestMinigame(this.value)" aria-label="Tester un mini-jeu">
            <option value="">Tester un mini-jeu…</option>
            ${mgOpts}
          </select>
          <div class="dev-views" role="group" aria-label="Disposition">
            <button type="button" class="dev-view-btn${devSim.view === 'split' ? ' active' : ''}" data-v="split" onclick="devSetView('split')">Côte à côte</button>
            <button type="button" class="dev-view-btn${devSim.view === 'host' ? ' active' : ''}" data-v="host" onclick="devSetView('host')">Tablette</button>
            <button type="button" class="dev-view-btn${devSim.view === 'phone' ? ' active' : ''}" data-v="phone" onclick="devSetView('phone')">Téléphone</button>
          </div>
          <button type="button" class="btn-chunky small" onclick="devStartSim(${devSim.count})">Relancer</button>
          ${themeToggleHTML()}
          <button type="button" class="btn-chunky small red" onclick="devClose()">Quitter</button>
        </div>
      </div>

      <div class="dev-roster-bar" id="dev-roster-bar"></div>

      <div class="dev-stage" id="dev-stage" data-view="${devSim.view}">
        <div class="dev-pane dev-pane-host">
          <div class="dev-pane-head">Tablette du maître du jeu</div>
          <iframe id="dev-host-frame" class="dev-frame" src="${devFrameSrc('host', 'dev-host')}" title="Tablette MJ simulée"></iframe>
        </div>
        <div class="dev-pane dev-pane-phone">
          <div class="dev-pane-head" id="dev-phone-head">Téléphone joueur</div>
          <div class="dev-phone-bezel">
            <iframe id="dev-phone-frame" class="dev-frame" src="${devFrameSrc('player', devSim.selectedUid)}" title="Téléphone joueur simulé"></iframe>
          </div>
        </div>
      </div>
    </div>`;
  devRenderRoster();
}

function devRenderRoster() {
  const bar = document.getElementById('dev-roster-bar');
  if (!bar) return;
  const room = (devSim.db.rooms || {})[devSim.code];
  if (!room || !room.meta) {
    bar.innerHTML = `<div class="dev-closed-note">Le salon simulé est fermé. Clique sur <strong>Relancer</strong> pour démarrer une nouvelle simulation.</div>`;
    return;
  }
  const players = Object.entries(room.players || {})
    .map(([uid, p]) => ({ uid, ...p, name: devSim.namesByUid[uid] || uid }))
    .sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
  const secrets = room.secrets || {};
  const progress = room.progress || {};
  const status = room.meta.status;

  if (!players.some(p => p.uid === devSim.selectedUid) && players.length) {
    devSim.selectedUid = players[0].uid;
  }

  const selP = players.find(p => p.uid === devSim.selectedUid);
  const selSec = selP ? secrets[selP.uid] : null;
  const head = document.getElementById('dev-phone-head');
  if (head && selP) {
    const rLabel = selSec ? ` · ${LIVE_ROLE_NAME[selSec.role] || ''}` : '';
    const dLabel = selP.alive === false ? ' (Fantôme)' : '';
    head.textContent = `Téléphone : ${selP.name}${rLabel}${dLabel}`;
  }

  const label = status === 'lobby' ? 'Salon (clique sur un joueur pour voir son téléphone)'
    : status === 'playing' ? 'En partie (clique sur un joueur pour changer de téléphone)'
    : 'Partie terminée';

  bar.innerHTML = `
    <div class="dev-roster-label">${label}</div>
    <div class="dev-roster-list">
      ${players.map(p => {
        const col = liveColor(p.color);
        const sec = secrets[p.uid];
        const dead = p.alive === false;
        const done = sec ? (sec.missions || []).filter(m => progress[p.uid] && progress[p.uid]['m' + m]).length : 0;
        const active = p.uid === devSim.selectedUid;
        return `<button type="button" class="dev-p-chip${active ? ' active' : ''}${dead ? ' dead' : ''}" data-uid="${p.uid}" onclick="devSelectPlayer('${p.uid}')">
          <i style="background:${col.hex}"></i>
          <span class="dev-p-name">${liveEsc(p.name)}</span>
          ${sec ? `<span class="dev-p-role ${sec.role}">${DEV_ROLE_SHORT[sec.role] || ''}</span>` : ''}
          ${sec ? `<span class="dev-p-prog">${done}/3</span>` : ''}
        </button>`;
      }).join('')}
    </div>`;
}

if (typeof IS_DEV_FRAME !== 'undefined' && IS_DEV_FRAME) {
  devInstallIframeBackend();
}
