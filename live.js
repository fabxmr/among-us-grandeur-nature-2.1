// ═══════════════════════════════════════════════════════════════════
// AMONG US · Mode Téléphones (QR code + Firebase)
// Le maître du jeu crée un salon sur la tablette, les joueurs le rejoignent
// en scannant le QR code. Les rôles et les missions sont tirés au hasard et
// chacun reçoit les siens en secret sur son téléphone. Le mode cartes papier
// reste inchangé à côté.
//
// Données : Firebase Realtime Database (europe-west1), connexion anonyme.
// Chaque joueur donne son prénom (12 caractères au plus) et reçoit une
// couleur. Le prénom est chiffré sur le téléphone avant d'être envoyé
// (AES-GCM) : la clé est propre au salon, tirée par la tablette et portée par
// le QR code, dans la partie # de l'adresse que le navigateur n'envoie jamais
// aux serveurs. Firebase ne stocke donc que du texte illisible ; seuls les
// appareils du salon lisent les prénoms. Rejoindre demande de scanner le QR
// code. Le salon entier est effacé quand le MJ le ferme, ou quand il en crée
// un autre sur le même appareil.
// Règles de sécurité de la base : outils/firebase-rules.json (hors dépôt).
// Firebase n'est chargé qu'à l'ouverture d'un salon : le mode papier ne
// contacte jamais Google.
// ═══════════════════════════════════════════════════════════════════

// Configuration web du projet Firebase (elle est publique par nature : la
// sécurité vient des règles de la base, pas de cette clé).
const LIVE_FIREBASE = {
  apiKey: 'AIzaSyAc4R8JYOw7-SpILU0Wh06R8o7Ihkz4VII',
  authDomain: 'among-us-gn.firebaseapp.com',
  databaseURL: 'https://among-us-gn-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'among-us-gn',
  storageBucket: 'among-us-gn.firebasestorage.app',
  messagingSenderId: '400813525395',
  appId: '1:400813525395:web:705e65e8e296184c1a4066',
};
const LIVE_SDK = 'https://www.gstatic.com/firebasejs/12.6.0/';

const LIVE_MIN = 6, LIVE_MAX = 16;
const LIVE_NAME_MAX = 12;
const LIVE_GHOST_WAIT_MS = 3 * 60 * 1000;            // 3 min d'attente avant qu'un éliminé devienne fantôme
const LIVE_BUZZ_COOLDOWN_MS = 60 * 1000;             // 60 s d'attente avant un nouveau Buzz après un Buzz
const LIVE_REPAIR_DELAY_MS = 60 * 1000;              // l'Ingénieur est alerté 1 min après un sabotage
const LIVE_REPAIR_MS = 3 * 60 * 1000;                // puis a 3 min pour refaire les missions sabotées
const LIVE_SABOTEES_KEY = 'among-us:sabotees:';      // + code:uid : mes missions sabotées (téléphone)
const LIVE_TARGETS_KEY = 'among-us:sabotage-cibles'; // missions retirées, à rendre si réparées (tablette)
const LIVE_MISSION_DELAY_MS = 3 * 60 * 1000;         // 3 min de jeu entre deux missions validées
const LIVE_DELAY_KEY = 'among-us:delai:';            // + code:uid : ma dernière mission validée (téléphone)
const LIVE_SABOTAGE_KEY = 'among-us:live-sabotages'; // sabotages de la partie et leurs auteurs (tablette)
const LIVE_NOTICE_KEY = 'among-us:avis:';           // + code:uid : dernier avis de tir lu (téléphone)
const LIVE_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';   // sans I ni O (confondus avec 1 et 0)
const LIVE_HOST_KEY = 'among-us:live-host:v2';       // dernier salon créé sur cet appareil : { code, key }
const LIVE_PLAYER_KEY = 'among-us:live-key:';        // + code : clé du salon sur le téléphone (sessionStorage)
const LIVE_JOINED_KEY = 'among-us:joueur';           // onglet arrivé par le QR code (posé par index.html)
const LIVE_NAME_BYTES = 48;                          // prénom complété à taille fixe : sa longueur ne se devine pas
const LIVE_SCAN_TEXT = 'Pour rejoindre une partie, scanne le QR code affiché sur la tablette du maître du jeu avec l\'appareil photo de ton téléphone.';

// Couleurs des joueurs : tirées au hasard, sans lien avec le rôle.
const LIVE_COLORS = [
  { name: 'Rouge',      hex: '#E53935' }, { name: 'Bleu',      hex: '#2980B9' },
  { name: 'Vert',       hex: '#43A047' }, { name: 'Jaune',     hex: '#F1C40F' },
  { name: 'Orange',     hex: '#F28C28' }, { name: 'Rose',      hex: '#F06292' },
  { name: 'Violet',     hex: '#9B59B6' }, { name: 'Cyan',      hex: '#1ABC9C' },
  { name: 'Noir',       hex: '#555566' }, { name: 'Blanc',     hex: '#F4F6FB' },
  { name: 'Marron',     hex: '#A04000' }, { name: 'Gris',      hex: '#95A5A6' },
  { name: 'Lilas',      hex: '#AF7AC5' }, { name: 'Saumon',    hex: '#FA8072' },
  { name: 'Vert foncé', hex: '#1a6b3a' }, { name: 'Bleu nuit', hex: '#1a3a6b' },
];
const LIVE_ROLE_NAME = { crewmate: 'Crewmate', impostor: 'Impostor', vampire: 'Vampire', sheriff: 'Sheriff', engineer: 'Ingénieur', angel: 'Ange gardien' };
const LIVE_ROLE_ORDER = ['impostor', 'vampire', 'sheriff', 'engineer', 'angel', 'crewmate'];
const LIVE_ICON_MEGAPHONE = `<svg class="meeting-btn-icon" viewBox="0 0 62 50" aria-hidden="true"><path d="M17 31 L22 44 C23 46 26 46 28 45 L30 44 C32 43 32 40 31 38 L27 29 Z" fill="#8fa3bf" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M10 19 L22 19 L46 7 L46 39 L22 29 L10 29 C7 29 5 27 5 24 C5 21 7 19 10 19 Z" fill="#ffd84d" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M46 14 C51 15 54 19 54 23 C54 27 51 31 46 32" fill="#ff4d5e" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><path d="M20 22 L38 14" stroke="#fff" stroke-width="3.5" stroke-linecap="round" opacity=".8"/></svg>`;

// ═══════════════════════════════════════════════════
// OUTILS
// ═══════════════════════════════════════════════════
const liveEsc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const liveColor = i => LIVE_COLORS[i] || { name: 'Couleur à venir', hex: '#c9d6e3' };
const liveCleanName = s => String(s || '').replace(/\s+/g, ' ').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, LIVE_NAME_MAX);
const liveCleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
function liveShuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function liveRandomCode() {
  let s = '';
  for (let i = 0; i < 4; i++) s += LIVE_CODE_CHARS[Math.floor(Math.random() * LIVE_CODE_CHARS.length)];
  return s;
}
const liveJoinURL = code => `${location.origin}${location.pathname}?join=${code}#k=${live.keyB64}`;
function liveSetURL(query) {
  if (typeof IS_DEV_FRAME !== 'undefined' && IS_DEV_FRAME) return;
  try { history.replaceState(null, '', location.pathname + (query ? '?' + query : '')); } catch {}
}
let liveToastTimer = null;
function liveToast(msg) {
  let t = document.getElementById('live-toast');
  if (!t) { t = document.createElement('div'); t.id = 'live-toast'; t.className = 'live-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(liveToastTimer);
  liveToastTimer = setTimeout(() => { t.hidden = true; }, 4000);
}
function liveFmtTime(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// ═══════════════════════════════════════════════════
// QR CODE (octets, correction M, versions 1 à 10)
// Écrit ici pour ne dépendre d'aucune bibliothèque extérieure.
// ═══════════════════════════════════════════════════
function liveQR(text) {
  const data = Array.from(new TextEncoder().encode(text));
  const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];   // codes correcteurs par bloc (niveau M)
  const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];          // nombre de blocs (niveau M)
  const rawModules = v => {
    let r = (16 * v + 128) * v + 64;
    if (v >= 2) { const na = Math.floor(v / 7) + 2; r -= (25 * na - 10) * na - 55; if (v >= 7) r -= 36; }
    return r;
  };
  const dataCap = v => Math.floor(rawModules(v) / 8) - ECC[v] * BLOCKS[v];
  let ver = 1;
  while (ver <= 10 && 4 + (ver < 10 ? 8 : 16) + data.length * 8 > dataCap(ver) * 8) ver++;
  if (ver > 10) throw new Error('QR : texte trop long');

  // Flux de bits : mode octets, longueur, données, fin, remplissage
  const bits = [];
  const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  push(4, 4);
  push(data.length, ver < 10 ? 8 : 16);
  data.forEach(b => push(b, 8));
  const cap = dataCap(ver) * 8;
  push(0, Math.min(4, cap - bits.length));
  push(0, (8 - bits.length % 8) % 8);
  for (let pad = 0xEC; bits.length < cap; pad ^= 0xEC ^ 0x11) push(pad, 8);
  const dataCw = [];
  for (let i = 0; i < bits.length; i += 8) dataCw.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));

  // Reed-Solomon sur GF(256)
  const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z; };
  const eccLen = ECC[ver], numBlocks = BLOCKS[ver];
  const div = new Array(eccLen).fill(0); div[eccLen - 1] = 1;
  for (let i = 0, root = 1; i < eccLen; i++, root = mul(root, 2)) {
    for (let j = 0; j < eccLen; j++) { div[j] = mul(div[j], root); if (j + 1 < eccLen) div[j] ^= div[j + 1]; }
  }
  const remainder = d => {
    const r = new Array(eccLen).fill(0);
    d.forEach(b => { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f); }); });
    return r;
  };
  const rawCw = Math.floor(rawModules(ver) / 8);
  const numShort = numBlocks - rawCw % numBlocks;
  const shortLen = Math.floor(rawCw / numBlocks);
  const blocks = [];
  for (let i = 0, k = 0; i < numBlocks; i++) {
    const dat = dataCw.slice(k, k + shortLen - eccLen + (i < numShort ? 0 : 1));
    k += dat.length;
    const ecc = remainder(dat);
    if (i < numShort) dat.push(0);
    blocks.push(dat.concat(ecc));
  }
  const all = [];
  for (let i = 0; i < blocks[0].length; i++) {
    blocks.forEach((b, j) => { if (i !== shortLen - eccLen || j >= numShort) all.push(b[i]); });
  }

  // Matrice : motifs fixes, puis données
  const size = ver * 4 + 17;
  const mod = Array.from({ length: size }, () => new Array(size).fill(false));
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const setF = (x, y, dark) => { mod[y][x] = dark; fn[y][x] = true; };
  for (let i = 0; i < size; i++) { setF(6, i, i % 2 === 0); setF(i, 6, i % 2 === 0); }
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
      if (x >= 0 && x < size && y >= 0 && y < size) setF(x, y, d !== 2 && d !== 4);
    }
  };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  const align = [];
  if (ver > 1) {
    const na = Math.floor(ver / 7) + 2;
    const step = Math.ceil((ver * 4 + 4) / (na * 2 - 2)) * 2;
    align.push(6);
    for (let pos = size - 7; align.length < na; pos -= step) align.splice(1, 0, pos);
  }
  const last = align.length - 1;
  align.forEach((ax, i) => align.forEach((ay, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setF(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  const drawFormat = mask => {
    const d = mask;   // niveau M = 00
    let rem = d;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const f = ((d << 10) | rem) ^ 0x5412;
    const g = i => ((f >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) setF(8, i, g(i));
    setF(8, 7, g(6)); setF(8, 8, g(7)); setF(7, 8, g(8));
    for (let i = 9; i < 15; i++) setF(14 - i, 8, g(i));
    for (let i = 0; i < 8; i++) setF(size - 1 - i, 8, g(i));
    for (let i = 8; i < 15; i++) setF(8, size - 15 + i, g(i));
    setF(8, size - 8, true);
  };
  drawFormat(0);
  if (ver >= 7) {
    let rem = ver;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
    const v = (ver << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const bit = ((v >>> i) & 1) === 1, a = size - 11 + i % 3, b = Math.floor(i / 3);
      setF(a, b, bit); setF(b, a, bit);
    }
  }
  let bi = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j, upward = ((right + 1) & 2) === 0, y = upward ? size - 1 - vert : vert;
        if (!fn[y][x] && bi < all.length * 8) { mod[y][x] = ((all[bi >>> 3] >>> (7 - (bi & 7))) & 1) === 1; bi++; }
      }
    }
  }

  // Masque : celui qui donne la plus faible pénalité
  const MASKS = [
    (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
    (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0,
  ];
  const applyMask = k => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && MASKS[k](x, y)) mod[y][x] = !mod[y][x];
  };
  const penalty = () => {
    let p = 0;
    const lines = mod.map(r => r);
    for (let x = 0; x < size; x++) lines.push(mod.map(r => r[x]));
    lines.forEach(line => {
      let run = 1;
      for (let i = 1; i <= size; i++) {
        if (i < size && line[i] === line[i - 1]) run++;
        else { if (run >= 5) p += run - 2; run = 1; }
      }
      const s = line.map(b => (b ? '1' : '0')).join('');
      for (let i = 0; i + 11 <= size; i++) {
        const sub = s.substr(i, 11);
        if (sub === '10111010000' || sub === '00001011101') p += 40;
      }
    });
    let dark = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (mod[y][x]) dark++;
      if (x < size - 1 && y < size - 1 && mod[y][x] === mod[y][x + 1] && mod[y][x] === mod[y + 1][x] && mod[y][x] === mod[y + 1][x + 1]) p += 3;
    }
    return p + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
  };
  let best = 0, bestP = Infinity;
  for (let k = 0; k < 8; k++) {
    applyMask(k); drawFormat(k);
    const p = penalty();
    if (p < bestP) { bestP = p; best = k; }
    applyMask(k);
  }
  applyMask(best); drawFormat(best);
  return mod;
}

function liveQRSvg(text) {
  const m = liveQR(text), q = 2, n = m.length + 2 * q;
  let d = '';
  m.forEach((row, y) => row.forEach((dark, x) => { if (dark) d += `M${x + q} ${y + q}h1v1h-1z`; }));
  return `<svg viewBox="0 0 ${n} ${n}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="QR code du salon"><path d="${d}" fill="#000"/></svg>`;
}

// ═══════════════════════════════════════════════════
// TIRAGE DES MISSIONS
// En mode Téléphones : chaque joueur reçoit 1 mini-jeu téléphone + 2 défis
// physiques, sur k = ceil(n / 2) mini-jeux et k défis physiques actifs
// (≤ 2 joueurs par mini-jeu, ≤ 4 joueurs par défi physique ; exactement 2 et 4
// si n est pair). À 16 joueurs, les 8 défis physiques couvrent 8 salles
// distinctes (4 Étage + 4 RDC) et seuls ces 8 défis sont à imprimer.
// Règles absolues (celles du jeu papier) : 3 missions différentes, une à
// l'étage et une au RDC au moins, jamais deux fois la même salle.
// Règles visées autant que possible : aucune mission commune entre
// Impostors, et deux cartes n'ont pas plus d'une mission en commun.
// ═══════════════════════════════════════════════════
// Ordre d'activation équilibré Étage/RDC pour 6 à 16 joueurs :
//   Mini-jeux : 01(É), 06(R), 05(É), 14(R), 09(É), 12(R), 13(É), 16(R)
//   Physiques : 02(R), 03(É), 04(R), 07(É), 08(R), 11(É), 10(R), 15(É)
const LIVE_MG_ORDER   = [1, 6, 5, 14, 9, 12, 13, 16];
const LIVE_PHYS_ORDER = [2, 3, 4, 7, 8, 11, 10, 15];
const liveMissionCount = n => Math.min(16, n + (n % 2));
function liveActiveMissionIds(n) {
  const k = Math.min(8, Math.ceil(n / 2));
  return [...LIVE_MG_ORDER.slice(0, k), ...LIVE_PHYS_ORDER.slice(0, k)].sort((a, b) => a - b);
}

function liveDealMissions(n, impFlags) {
  const k = Math.min(8, Math.ceil(n / 2));
  const floorOf = id => MISSION_FLOOR_BY_ID[id];
  const roomOf = id => MISSIONS_DATA[id - 1].room;
  const mgIds = LIVE_MG_ORDER.slice(0, k);
  const physIds = LIVE_PHYS_ORDER.slice(0, k);

  // Pool mini-jeux : 2 par mission (moins 1 si n est impair, retiré côté étage/RDC majoritaire)
  const buildMgPool = () => {
    const pool = mgIds.flatMap(id => [id, id]);
    if (pool.length > n) {
      const et = mgIds.filter(id => floorOf(id) === 'etage');
      const rdc = mgIds.filter(id => floorOf(id) === 'rdc');
      const dropFrom = et.length > rdc.length ? et : rdc.length > et.length ? rdc : mgIds;
      const drop = dropFrom[Math.floor(Math.random() * dropFrom.length)];
      pool.splice(pool.indexOf(drop), 1);
    }
    return liveShuffle(pool);
  };
  // Pool défis physiques : 4 par mission (moins 2 si n est impair, équilibré étage/RDC)
  const buildPhysPool = () => {
    const pool = physIds.flatMap(id => [id, id, id, id]);
    if (pool.length > 2 * n) {
      const et = liveShuffle(physIds.filter(id => floorOf(id) === 'etage'));
      const rdc = liveShuffle(physIds.filter(id => floorOf(id) === 'rdc'));
      const drops = et.length > rdc.length ? [et[0], et[1] ?? rdc[0]]
        : rdc.length > et.length ? [rdc[0], rdc[1] ?? et[0]]
        : [et[0], rdc[0]];
      drops.forEach(d => {
        const idx = pool.indexOf(d);
        if (idx >= 0) pool.splice(idx, 1);
      });
    }
    return liveShuffle(pool);
  };

  const cardCost = c => {
    let k = 0;
    if (c[0] === c[1] || c[0] === c[2] || c[1] === c[2]) k += 1000;
    const fl = c.map(floorOf);
    if (!fl.includes('etage') || !fl.includes('rdc')) k += 1000;
    const rm = c.map(roomOf);
    if (rm[0] === rm[1] || rm[0] === rm[2] || rm[1] === rm[2]) k += 1000;
    return k;
  };
  const cost = cards => {
    let k = 0;
    for (let i = 0; i < n; i++) {
      k += cardCost(cards[i]);
      for (let j = i + 1; j < n; j++) {
        const s = (cards[i][0] === cards[j][0] ? 1 : 0)
          + (cards[i][1] === cards[j][1] || cards[i][1] === cards[j][2] ? 1 : 0)
          + (cards[i][2] === cards[j][1] || cards[i][2] === cards[j][2] ? 1 : 0);
        if (impFlags[i] && impFlags[j]) k += 50 * s;
        if (s > 1) k += 10 * (s - 1);
      }
    }
    return k;
  };

  let best = null, bestCost = Infinity;
  for (let restart = 0; restart < 16 && bestCost > 0; restart++) {
    const mgPool = buildMgPool();
    const physPool = buildPhysPool();
    // Colonne 0 = mini-jeu, colonnes 1-2 = défis physiques : l'invariant 1+2 est garanti par construction
    const cards = Array.from({ length: n }, (_, i) => [mgPool[i], physPool[i * 2], physPool[i * 2 + 1]]);
    let cur = cost(cards);
    if (cur < bestCost) { bestCost = cur; best = cards.map(c => [...c].sort((x, y) => x - y)); }
    for (let it = 0; it < 4000 && bestCost > 0; it++) {
      const a = Math.floor(Math.random() * n), b = Math.floor(Math.random() * n);
      if (a === b) continue;
      let i, j;
      if (Math.random() < 0.34) { i = 0; j = 0; }
      else { i = 1 + Math.floor(Math.random() * 2); j = 1 + Math.floor(Math.random() * 2); }
      [cards[a][i], cards[b][j]] = [cards[b][j], cards[a][i]];
      const next = cost(cards);
      if (next <= cur || Math.random() < 0.002) cur = next;
      else [cards[a][i], cards[b][j]] = [cards[b][j], cards[a][i]];
      if (cur < bestCost) { bestCost = cur; best = cards.map(c => [...c].sort((x, y) => x - y)); }
    }
  }
  return best;
}

// ═══════════════════════════════════════════════════
// BASE DE DONNÉES (Firebase, chargé à la demande)
// Les tests remplacent cette base par une base en mémoire (window.__LIVE_BACKEND__).
// ═══════════════════════════════════════════════════
let liveBackendPromise = null;
function liveBackend() {
  if (!liveBackendPromise) {
    const factory = window.__LIVE_BACKEND__ || liveFirebaseBackend;
    liveBackendPromise = factory().catch(err => { liveBackendPromise = null; throw err; });
  }
  return liveBackendPromise;
}
async function liveFirebaseBackend() {
  if (!LIVE_FIREBASE.apiKey) throw new Error('config');
  const [appMod, authMod, dbMod] = await Promise.all(['app', 'auth', 'database'].map(m => import(`${LIVE_SDK}firebase-${m}.js`)));
  const app = appMod.initializeApp(LIVE_FIREBASE);
  const auth = authMod.getAuth(app);
  await auth.authStateReady();
  const user = auth.currentUser || (await authMod.signInAnonymously(auth)).user;
  const db = dbMod.getDatabase(app);
  const ref = p => dbMod.ref(db, p);
  let offset = 0;
  dbMod.onValue(ref('.info/serverTimeOffset'), s => { offset = s.val() || 0; });
  return {
    uid: user.uid,
    now: () => Date.now() + offset,
    get: async p => (await dbMod.get(ref(p))).val(),
    set: (p, v) => dbMod.set(ref(p), v),
    update: (p, v) => dbMod.update(ref(p), v),
    remove: p => dbMod.remove(ref(p)),
    on: (p, cb) => dbMod.onValue(ref(p), s => cb(s.val()), err => console.warn('Among Us (salon) :', p, err.message)),
  };
}

// ═══════════════════════════════════════════════════
// CHIFFREMENT DES PRÉNOMS (AES-GCM 128 bits, Web Crypto)
// Le prénom est complété à 48 octets, chiffré avec un vecteur aléatoire et
// lié à l'identifiant du joueur (on ne peut pas recopier celui d'un autre).
// Résultat stocké : 102 caractères base64url (12 + 48 + 16 octets).
// ═══════════════════════════════════════════════════
const liveB64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const liveUnB64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0));
const liveNewKey = () => liveB64(crypto.getRandomValues(new Uint8Array(16)));
const liveImportKey = b64 => crypto.subtle.importKey('raw', liveUnB64(b64), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function liveSealName(name, uid) {
  if (live.key && live.key.__devFallback && typeof devFallbackSeal === 'function') return devFallbackSeal(name, uid);
  const plain = new Uint8Array(LIVE_NAME_BYTES);
  plain.set(new TextEncoder().encode(name).slice(0, LIVE_NAME_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(uid) }, live.key, plain));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv); out.set(ct, iv.length);
  return liveB64(out);
}
async function liveOpenName(sealed, uid) {
  if (!live.key || typeof sealed !== 'string') return '?';
  if (live.key.__devFallback && typeof devFallbackOpen === 'function') return devFallbackOpen(sealed, uid);
  try {
    const raw = liveUnB64(sealed);
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12), additionalData: new TextEncoder().encode(uid) }, live.key, raw.slice(12)));
    let end = plain.length;
    while (end && plain[end - 1] === 0) end--;
    return new TextDecoder().decode(plain.slice(0, end)) || '?';
  } catch { return '?'; }
}
// Les joueurs arrivent avec leur prénom chiffré : on le déchiffre (avec un
// cache) avant d'afficher. Un numéro de passage écarte les réponses en retard.
let livePlayersSeq = 0;
function liveReceivePlayers(raw, after) {
  const seq = ++livePlayersSeq, role = live.role, code = live.code;
  Promise.all(Object.entries(raw || {}).map(async ([uid, p]) => {
    const k = uid + '|' + p.name;
    if (!live.names.has(k)) live.names.set(k, await liveOpenName(p.name, uid));
    return [uid, { ...p, name: live.names.get(k) }];
  })).then(entries => {
    if (seq !== livePlayersSeq || live.role !== role || live.code !== code) return;
    live.players = Object.fromEntries(entries);
    after();
  });
}
// Clé du salon : sur la tablette (localStorage, avec le code) et sur le
// téléphone (sessionStorage : oubliée quand l'onglet est fermé)
function liveHostRecord() {
  try { const r = JSON.parse(localStorage.getItem(LIVE_HOST_KEY) || 'null'); return r && r.code ? r : null; }
  catch { return null; }
}
function livePlayerKey(code) { try { return sessionStorage.getItem(LIVE_PLAYER_KEY + code); } catch { return null; } }
function liveForgetPlayerKey(code) { try { sessionStorage.removeItem(LIVE_PLAYER_KEY + code); } catch {} }

// ═══════════════════════════════════════════════════
// ÉTAT ET NAVIGATION
// ═══════════════════════════════════════════════════
const live = { role: null, code: null, db: null, unsubs: [] };
function liveReset(role) {
  liveUnsubAll();
  if (typeof mgClose === 'function') mgClose();
  liveHideQR();
  document.body.classList.remove('in-live-game', 'in-live-lobby');
  clearInterval(live.timerLoop);
  clearInterval(live.ghostLoop);
  clearInterval(live.buzzCdLoop);
  clearInterval(live.repairLoop);
  clearInterval(live.delayLoop);
  liveHideRepairOverlay();
  liveCloseShot();
  liveHideNotice();
  Object.assign(live, {
    role, code: null, timerLoop: null, ghostLoop: null, buzzCdLoop: null, repairLoop: null, repairAlerted: null, delayLoop: null, lastSabotageAction: null, lastShot: null, busyShot: false, shotSent: null, shotList: false, shotAlert: null, ending: false, key: null, keyB64: null, names: new Map(),
    meta: undefined, players: undefined, secrets: {}, progress: {}, actions: {},
    showRoles: false, busySabotage: false, busyMeeting: false,
    mySecret: null, myProgress: {}, reveal: null,
    revealed: false, powerSent: false, sabotageAt: 0, lastUntick: null,
    lastMeetingAt: 0, meetingDismissedAt: 0,
  });
  liveHideMeetingOverlay();
}
function liveUnsubAll() {
  livePlayersSeq++;   // un déchiffrement en cours n'affichera plus rien
  (live.unsubs || []).forEach(u => { try { u(); } catch {} });
  live.unsubs = [];
}
function liveEnter(kind) {
  document.body.classList.remove('in-game', 'in-live', 'in-live-game', 'in-live-lobby', 'in-player', 'on-accueil');
  document.body.classList.add(kind === 'host' ? 'in-live' : 'in-player');
  showTab(kind === 'host' ? 'live' : 'player');
}
function liveLeave() {
  liveReset(null);
  releaseWakeLock();
  document.body.classList.remove('in-live', 'in-live-game', 'in-live-lobby', 'in-player');
  liveSetURL('');
  showTab('accueil');
}
function liveErrorText(err) {
  return err && err.message === 'config'
    ? "Le mode Téléphones n'est pas encore configuré : la clé Firebase manque dans live.js."
    : 'Connexion impossible. Vérifiez le réseau, puis réessayez.';
}
function liveRenderHostMsg(text, back = false) {
  document.body.classList.remove('in-live-game', 'in-live-lobby');
  document.getElementById('tab-live').innerHTML = `<div class="live-shell"><div class="live-panel live-msg">
    <p>${text}</p>${back ? `<button type="button" class="btn-chunky small" onclick="liveLeave()">Retour à l'accueil</button>` : ''}
  </div></div>`;
}

// ═══════════════════════════════════════════════════
// MAÎTRE DU JEU : SALON
// ═══════════════════════════════════════════════════
async function liveCreateRoom() {
  closePlayModal();
  liveReset('host');
  liveEnter('host');
  liveRenderHostMsg('Création du salon…');
  let db;
  try { db = await liveBackend(); }
  catch (e) { return liveRenderHostMsg(liveErrorText(e), true); }
  live.db = db;
  // Le salon précédent de cet appareil est effacé, prénoms compris. S'il a encore
  // des joueurs (appli relancée depuis l'accueil, onglet fermé), on propose
  // d'abord de le reprendre : rien ne s'efface sans toucher « Effacer ».
  const prev = liveHostRecord();
  if (prev) {
    let meta = null, joueurs = 0;
    try {
      meta = await db.get(`rooms/${prev.code}/meta`);
      if (meta && meta.hostUid === db.uid) joueurs = Object.keys((await db.get(`rooms/${prev.code}/players`)) || {}).length;
    } catch (e) { return liveRenderHostMsg(liveErrorText(e), true); }
    if (joueurs && prev.key) {
      liveRenderHostMsg('Un salon est resté ouvert sur cet appareil.');
      const etat = meta.status === 'playing' ? 'Une partie est en cours dans le salon' : 'Encore ouvert : le salon';
      const reprendre = await appDialog({ title: 'Reprendre le salon ?', message: `${etat} ${prev.code} (${joueurs}\u00a0joueur${joueurs > 1 ? 's' : ''}).`, okLabel: 'Reprendre', cancelLabel: 'Nouveau salon' });
      if (reprendre) { unlockAlarm(); return liveHostResume(prev.code); }
      const effacer = await appDialog({ title: `Effacer le salon ${prev.code} ?`, message: 'Le salon et les prénoms sont effacés. Les téléphones sont déconnectés.', accent: 'red', okLabel: 'Effacer', cancelLabel: 'Annuler' });
      if (!effacer) return liveLeave();
      liveRenderHostMsg('Création du salon…');
    }
    try { await db.remove(`rooms/${prev.code}`); } catch {}
    localStorage.removeItem(LIVE_HOST_KEY);
  }
  try { live.keyB64 = liveNewKey(); live.key = await liveImportKey(live.keyB64); }
  catch { return liveRenderHostMsg('Ce navigateur ne sait pas chiffrer les prénoms. Ouvrez le site en https, dans un navigateur à jour.', true); }
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = liveRandomCode();
    try {
      if (await db.get(`rooms/${code}/meta`)) continue;
      await db.set(`rooms/${code}/meta`, { hostUid: db.uid, status: 'lobby', createdAt: db.now() });
      localStorage.setItem(LIVE_HOST_KEY, JSON.stringify({ code, key: live.keyB64 }));
      return liveHostOpen(code);
    } catch { /* code pris entre-temps : on en tire un autre */ }
  }
  liveRenderHostMsg('Impossible de créer le salon. Réessayez.', true);
}

// Reprise du salon : tablette rechargée (?salon=CODE dans l'adresse) ou
// « Reprendre » proposé par liveCreateRoom
async function liveHostResume(code) {
  liveReset('host');
  liveEnter('host');
  liveRenderHostMsg('Reconnexion au salon…');
  let db, meta = null;
  try { db = await liveBackend(); meta = await db.get(`rooms/${code}/meta`); }
  catch (e) { return liveRenderHostMsg(liveErrorText(e), true); }
  live.db = db;
  if (!meta || meta.hostUid !== db.uid) return liveRenderHostMsg("Ce salon n'existe plus.", true);
  const rec = liveHostRecord();
  if (rec && rec.code === code && rec.key) {
    try { live.keyB64 = rec.key; live.key = await liveImportKey(rec.key); } catch {}
  }
  if (!live.key) return liveRenderHostMsg('Ce salon ne peut plus être repris sur cet appareil.', true);
  requestWakeLock();   // la tablette ne doit pas se mettre en veille : c'est elle qui traite les Buzz et Report
  liveHostOpen(code);
}

function liveHostOpen(code) {
  const db = live.db;
  live.code = code;
  liveSetURL('salon=' + code);
  const base = `rooms/${code}`;
  live.unsubs.push(
    db.on(`${base}/meta`, v => { live.meta = v; liveHostOnChange(); }),
    db.on(`${base}/players`, v => liveReceivePlayers(v, liveHostOnChange)),
    db.on(`${base}/secrets`, v => { live.secrets = v || {}; liveHostOnChange(); }),
    db.on(`${base}/progress`, v => { live.progress = v || {}; liveHostOnChange(); }),
    db.on(`${base}/actions`, v => { live.actions = v || {}; liveHostOnChange(); }),
  );
}

function liveHostOnChange() {
  if (live.role !== 'host' || live.meta === undefined || live.players === undefined) return;
  const m = live.meta;
  if (!m) { liveLeave(); liveToast('Le salon est fermé.'); return; }
  if (m.status !== 'playing') liveHideQR();
  if (m.status === 'lobby') {
    live.ending = false;
    liveStopTimerLoop();
    liveAssignColors();
    liveRenderHostLobby();
  } else if (m.status === 'playing') {
    // Ces deux appels peuvent écrire dans la base (sabotage, fin de partie) :
    // Firebase rappelle alors cette fonction tout de suite avec le nouvel état,
    // qui est déjà affiché. Il ne faut pas le recouvrir avec l'ancien.
    liveHostProcessActions();
    liveHostCheckMissions();
    if (live.meta !== m) return;
    liveRenderHostGame();
    if (live.meta === m) liveStartTimerLoop();
  } else {
    liveStopTimerLoop();
    liveRenderHostEnd();
  }
}

// Joueurs triés par ordre d'arrivée, avec leur uid
function livePlayerList() {
  return Object.entries(live.players || {})
    .map(([uid, p]) => ({ uid, ...p }))
    .sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
}

// Le MJ attribue les couleurs (une seule source : pas de doublon possible)
function liveAssignColors() {
  const list = livePlayerList();
  const used = new Set(list.map(p => p.color).filter(c => c != null));
  const updates = {};
  list.filter(p => p.color == null).forEach(p => {
    const free = LIVE_COLORS.map((_, i) => i).filter(i => !used.has(i));
    if (!free.length) return;   // au-delà de 16, les suivants attendent
    const c = free[Math.floor(Math.random() * free.length)];
    used.add(c);
    updates[`${p.uid}/color`] = c;
  });
  if (Object.keys(updates).length) live.db.update(`rooms/${live.code}/players`, updates).catch(() => {});
}

// Réglages : base 16 joueurs à l'ouverture du salon, puis valeurs conseillées
// selon l'effectif connecté (toujours modifiables par le MJ).
const liveMaxImp = n => Math.max(1, Math.floor(n / 4));
function liveDefaults(n) {
  const eff = n < LIVE_MIN ? LIVE_MAX : n;
  return {
    imp: eff <= 8 ? 1 : eff <= 12 ? 2 : 3,
    durationMin: eff <= 8 ? 20 : eff <= 12 ? 30 : 40,
    sheriff: eff >= 10, engineer: eff >= 14, angel: false, vampire: false,
  };
}
function liveSettings(n) {
  const eff = n < LIVE_MIN ? LIVE_MAX : n;
  const out = liveDefaults(n), s = (live.meta && live.meta.settings) || {};
  Object.keys(out).forEach(k => { if (s[k] != null) out[k] = s[k]; });
  out.imp = Math.max(1, Math.min(out.imp, liveMaxImp(eff)));
  return out;
}
function liveSpecialCount(s) { return (s.sheriff ? 1 : 0) + (s.engineer ? 1 : 0) + (s.angel ? 1 : 0); }
function liveComposition(n, s) {
  const crew = n - s.imp - liveSpecialCount(s);
  const parts = [`${crew} Crewmate${crew > 1 ? 's' : ''}`, `${s.imp} Impostor${s.imp > 1 ? 's' : ''}${s.vampire ? (s.imp > 1 ? ' dont le Vampire' : ' (le Vampire)') : ''}`];
  if (s.sheriff) parts.push('Sheriff');
  if (s.engineer) parts.push('Ingénieur');
  if (s.angel) parts.push('Ange gardien');
  return parts.join(', ');
}
function liveStartProblem(n, s) {
  if (n < LIVE_MIN) return `Il faut au moins ${LIVE_MIN} joueurs (encore ${LIVE_MIN - n}).`;
  if (n > LIVE_MAX) return `${LIVE_MAX} joueurs au plus : retirez-en ${n - LIVE_MAX}.`;
  if (n - s.imp - liveSpecialCount(s) < 1) return 'Trop de rôles spéciaux pour ce nombre de joueurs.';
  return '';
}
function liveStep(key, delta) {
  const n = livePlayerList().length;
  const eff = n < LIVE_MIN ? LIVE_MAX : n;
  const s = liveSettings(n);
  let v;
  if (key === 'imp') v = Math.max(1, Math.min(s.imp + delta, liveMaxImp(eff)));
  else v = Math.max(10, Math.min(s.durationMin + delta * 5, 60));
  live.db.update(`rooms/${live.code}/meta/settings`, { [key]: v }).catch(() => {});
}
function liveSetOption(key, on) {
  live.db.update(`rooms/${live.code}/meta/settings`, { [key]: !!on }).catch(() => {});
}
async function liveKick(uid) {
  const p = live.players[uid];
  const ok = await appDialog({ title: 'Retirer ce joueur ?', message: `${p ? p.name : 'Ce joueur'} quittera le salon.`, accent: 'red', okLabel: 'Retirer', cancelLabel: 'Annuler' });
  if (ok) live.db.remove(`rooms/${live.code}/players/${uid}`).catch(() => {});
}
async function liveCloseRoom() {
  const ok = await appDialog({ title: 'Fermer le salon ?', message: 'Le salon et les prénoms sont effacés. Les téléphones sont déconnectés.', accent: 'red', okLabel: 'Fermer', cancelLabel: 'Annuler' });
  if (!ok) return;
  const code = live.code;
  try { await live.db.remove(`rooms/${code}`); } catch {}
  if (!(typeof IS_DEV_FRAME !== 'undefined' && IS_DEV_FRAME) && (liveHostRecord() || {}).code === code) localStorage.removeItem(LIVE_HOST_KEY);
  liveLeave();
}

function liveChipHTML(p, kick) {
  const c = liveColor(p.color);
  return `<span class="live-chip">${crewSVGc(c.hex, 'crewmate', 6)}<span>${liveEsc(p.name)}</span>${kick ? `<button type="button" class="live-chip-kick" onclick="liveKick('${p.uid}')" aria-label="Retirer ${liveEsc(p.name)}">×</button>` : ''}</span>`;
}

async function liveCopyJoinLink() {
  if (!live.code || !live.keyB64) return;
  const url = liveJoinURL(live.code);
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(url);
    } else {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    liveToast('Lien du salon copié.');
  } catch {
    liveToast('Impossible de copier le lien.');
  }
}

// QR code en cours de partie : un joueur qui a fermé sa page le rescanne avec le
// même téléphone et retrouve sa place. Hors de #tab-live : les mises à jour de
// la partie ne le referment pas.
function liveShowQR() {
  if (!live.code || !live.keyB64) return;
  let m = document.getElementById('live-qr-modal');
  if (!m) {
    m = document.createElement('div');
    m.id = 'live-qr-modal';
    m.className = 'live-qr-modal';
    m.addEventListener('click', e => { if (e.target === m) liveHideQR(); });
    document.body.appendChild(m);
  }
  m.innerHTML = `<div class="live-qr-card" role="dialog" aria-modal="true" aria-label="QR code du salon">
      <div class="live-qr-box">${liveQRSvg(liveJoinURL(live.code))}</div>
      <div class="live-qr-hint">Page fermée ? Rescanne avec le même téléphone.</div>
      <button type="button" class="btn-chunky small" onclick="liveCopyJoinLink()">Copier le lien</button>
      <button type="button" class="btn-chunky small red" onclick="liveHideQR()">Fermer</button>
    </div>`;
  m.hidden = false;
}
function liveHideQR() {
  const m = document.getElementById('live-qr-modal');
  if (m) { m.hidden = true; m.innerHTML = ''; }
}

function liveRenderHostLobby() {
  document.body.classList.remove('in-live-game');
  document.body.classList.add('in-live-lobby');
  const list = livePlayerList();
  const n = list.length;
  const s = liveSettings(n);
  const problem = liveStartProblem(n, s);
  const url = liveJoinURL(live.code);
  const toggle = (key, label) => `<label class="live-toggle"><input type="checkbox"${s[key] ? ' checked' : ''} onchange="liveSetOption('${key}', this.checked)">${label}</label>`;
  document.getElementById('tab-live').innerHTML = `
    <div class="live-shell live-lobby">
      <div class="game-head">
        <h2 class="game-title">Salon</h2>
        <div class="game-actions">
          ${themeToggleHTML()}
          <button type="button" class="btn-chunky small" onclick="liveCloseRoom()">Fermer le salon</button>
        </div>
      </div>
      <div class="live-lobby-grid">
        <div class="live-qr-card">
          <div class="live-qr-box">${liveQRSvg(url)}</div>
          <div class="live-qr-hint">Scannez avec l'appareil photo</div>
          <button type="button" class="btn-chunky small live-copy-btn" onclick="liveCopyJoinLink()">Copier le lien</button>
        </div>
        <div class="live-lobby-main">
          <div class="live-panel">
            <div class="live-panel-head">
              <span class="live-panel-title">Joueurs</span>
              <span class="live-count-pill">${n} / ${LIVE_MAX}</span>
            </div>
            <div class="live-players-chips">${n ? list.map(p => liveChipHTML(p, true)).join('') : '<span class="live-empty-hint">Scannez le QR code pour rejoindre le salon.</span>'}</div>
          </div>
          <div class="live-panel">
            <div class="live-panel-head"><span class="live-panel-title">Réglages</span></div>
            <div class="live-settings-grid">
              <div class="live-setting">
                <label>Impostors</label>
                <div class="live-stepper">
                  <button type="button" onclick="liveStep('imp', -1)" aria-label="Un Impostor de moins">−</button>
                  <span>${s.imp}</span>
                  <button type="button" onclick="liveStep('imp', 1)" aria-label="Un Impostor de plus">+</button>
                </div>
              </div>
              <div class="live-setting">
                <label>Durée</label>
                <div class="live-stepper">
                  <button type="button" onclick="liveStep('durationMin', -1)" aria-label="5 minutes de moins">−</button>
                  <span>${s.durationMin} min</span>
                  <button type="button" onclick="liveStep('durationMin', 1)" aria-label="5 minutes de plus">+</button>
                </div>
              </div>
            </div>
            <div class="live-toggles">
              ${toggle('sheriff', 'Sheriff')}
              ${toggle('engineer', 'Ingénieur')}
              ${toggle('angel', 'Ange gardien')}
              ${toggle('vampire', 'Vampire')}
            </div>
          </div>
          <div class="live-start-row">
            <span class="live-start-summary">${problem || `${n} joueurs : ${liveComposition(n, s)}`}</span>
            <button type="button" class="btn-chunky red" onclick="liveStartGame()"${problem ? ' disabled' : ''}>Lancer la partie</button>
          </div>
        </div>
      </div>
    </div>`;
}

// ═══════════════════════════════════════════════════
// MAÎTRE DU JEU : PARTIE
// ═══════════════════════════════════════════════════
async function liveStartGame() {
  const list = livePlayerList();
  const n = list.length;
  const s = liveSettings(n);
  if (liveStartProblem(n, s)) return;
  if (list.some(p => p.color == null)) return liveToast('Un joueur attend encore sa couleur : réessayez dans un instant.');
  const roles = [];
  for (let i = 0; i < s.imp; i++) roles.push(i === 0 && s.vampire ? 'vampire' : 'impostor');
  if (s.sheriff) roles.push('sheriff');
  if (s.engineer) roles.push('engineer');
  if (s.angel) roles.push('angel');
  while (roles.length < n) roles.push('crewmate');
  const cards = liveDealMissions(n, roles.map(isImpostorRole));
  const uids = liveShuffle(list.map(p => p.uid));
  const secrets = {};
  uids.forEach((uid, i) => { secrets[uid] = { role: roles[i], missions: cards[i] }; });
  const imps = uids.filter(uid => isImpostorRole(secrets[uid].role));
  imps.forEach(uid => { const allies = imps.filter(u => u !== uid); if (allies.length) secrets[uid].allies = allies; });
  const now = live.db.now();
  unlockAlarm();
  requestWakeLock();
  const upd = {
    secrets, progress: null, actions: null, reveal: null,
    'meta/status': 'playing',
    'meta/game': { n, missions: liveMissionCount(n), missionIds: liveActiveMissionIds(n), imp: s.imp, sheriff: s.sheriff, engineer: s.engineer, angel: s.angel, vampire: s.vampire, durationMin: s.durationMin, startedAt: now },
    'meta/crewProgress': { done: 0, target: (n - s.imp) * 3 },
    'meta/timer': { endAt: now + s.durationMin * 60000 },
    'meta/trackers': null, 'meta/sabotage': null, 'meta/sabotageMiss': null, 'meta/angelUsed': null,
    'meta/meeting': null, 'meta/buzzBy': null, 'meta/buzzCooldownUntil': null, 'meta/result': null,
  };
  list.forEach(p => { upd[`players/${p.uid}/alive`] = true; upd[`players/${p.uid}/deadAt`] = null; });
  liveClearRepair();
  await live.db.update(`rooms/${live.code}`, upd);
}

// ═══════════════════════════════════════════════════
// SABOTAGE RÉPARABLE PAR L'INGÉNIEUR
// meta/repair = { at, open, done: { m7: true } }. Une entrée à part, écrite
// séparément : si les règles de la base la refusaient, le sabotage resterait
// comme avant (chacun refait les siennes), sans rien bloquer.
// Alerte à at + 1 min, fin à at + 4 min ; les meetings figent le compte à rebours.
// ═══════════════════════════════════════════════════
function liveRepairElapsed() {
  const r = live.meta && live.meta.repair;
  if (!r) return 0;
  const mt = live.meta.meeting;
  return ((mt && mt.at) || live.db.now()) - r.at;
}
const liveRepairWindow = () => Boolean(live.meta && live.meta.repair && live.meta.repair.open) && liveRepairElapsed() < LIVE_REPAIR_DELAY_MS + LIVE_REPAIR_MS;
const liveRepairOpen = () => liveRepairWindow() && Boolean(live.meta.sabotage);
const liveRepairDone = m => Boolean(live.meta && live.meta.repair && live.meta.repair.done && live.meta.repair.done['m' + m]);
const liveRepairSeconds = () => Math.max(0, Math.ceil((LIVE_REPAIR_DELAY_MS + LIVE_REPAIR_MS - liveRepairElapsed()) / 1000));
function liveRepairPhase() {
  if (!liveRepairOpen()) return 'fermee';
  return liveRepairElapsed() < LIVE_REPAIR_DELAY_MS ? 'attente' : 'alerte';
}

// Tablette : l'Ingénieur vivant (lui seul peut réparer)
function liveEngineerAlive() {
  return Object.keys(live.secrets).find(uid => live.secrets[uid].role === 'engineer' && (live.players[uid] || {}).alive !== false) || null;
}
// Qui avait quoi : gardé sur la tablette seulement, pour ne rien dévoiler aux téléphones
function liveSaveTargets(list) {
  try { localStorage.setItem(LIVE_TARGETS_KEY, JSON.stringify({ code: live.code, game: live.meta.game.startedAt, list: list.map(({ uid, m }) => ({ uid, m })) })); } catch {}
}
function liveTargets() {
  try {
    const r = JSON.parse(localStorage.getItem(LIVE_TARGETS_KEY) || 'null');
    return r && r.code === live.code && r.game === (live.meta.game || {}).startedAt ? r.list : [];
  } catch { return []; }
}
// Rendre les missions refaites par l'Ingénieur ; libérer les joueurs s'il échoue ou meurt
function liveHostRepair() {
  if (live.busySabotage || !live.meta || live.meta.status !== 'playing' || !live.meta.repair || !live.meta.repair.open || !live.meta.sabotage) return;
  const base = `rooms/${live.code}`;
  const inge = liveEngineerAlive();
  const missions = live.meta.sabotage.missions || [];
  const fresh = inge && liveRepairOpen() ? missions.filter(m => !liveRepairDone(m) && liveTicked(live.progress[inge], m)) : [];
  if (fresh.length) {
    live.db.update(`${base}/meta`, Object.fromEntries(fresh.map(m => [`repair/done/m${m}`, true]))).catch(() => {});
    liveTargets().filter(t => fresh.includes(t.m))
      .forEach(t => live.db.update(`${base}/progress/${t.uid}`, { ['m' + t.m]: true }).catch(() => {}));
  }
  const reste = missions.some(m => !liveRepairDone(m) && !fresh.includes(m));
  if (reste && (!inge || !liveRepairOpen())) live.db.update(`${base}/meta`, { 'repair/open': false }).catch(() => {});
}
function liveRepairStatus() {
  const missions = (live.meta.sabotage || {}).missions || [];
  if (missions.every(liveRepairDone)) return "Réparé par l'Ingénieur";
  if (!liveRepairOpen()) return 'Pas réparé : chacun refait';
  return liveRepairPhase() === 'attente'
    ? `Ingénieur alerté dans ${Math.ceil((LIVE_REPAIR_DELAY_MS - liveRepairElapsed()) / 1000)} s`
    : `Ingénieur : ${liveRepairSeconds()} s`;
}

// Téléphone : le sabotage reste secret, seul l'Ingénieur le sait. Tant qu'il peut
// réparer, le joueur voit sa mission faite ; il ne l'apprend que si l'Ingénieur échoue.
// Gardé le temps de l'onglet : list = mes cases effacées, off = celles que j'ai
// décochées à l'écran entre-temps (sans rien écrire dans la base).
const liveStoreKey = prefixe => `${prefixe}${live.code}:${live.db.uid}`;
function liveStored(prefixe) {
  try {
    const r = JSON.parse(sessionStorage.getItem(liveStoreKey(prefixe)) || 'null');
    return r && r.game === (live.meta.game || {}).startedAt ? r : {};
  } catch { return {}; }
}
function liveStore(prefixe, data) {
  try { sessionStorage.setItem(liveStoreKey(prefixe), JSON.stringify({ game: (live.meta.game || {}).startedAt, ...data })); } catch {}
}
const liveRepairId = () => (live.meta.repair || {}).id;
const liveSabotees = () => {
  const r = liveStored(LIVE_SABOTEES_KEY);
  return r.id === liveRepairId() ? { list: r.list || [], off: r.off || [] } : { list: [], off: [] };
};
const liveMissionMasked = m => liveRepairWindow() && !liveRepairDone(m) && liveSabotees().list.includes(m);
const liveMaskedDone = m => liveMissionMasked(m) && !liveSabotees().off.includes(m);
function liveSetMasked(m, faite) {
  const { list, off } = liveSabotees();
  liveStore(LIVE_SABOTEES_KEY, { id: liveRepairId(), list, off: faite ? off.filter(x => x !== m) : [...new Set([...off, m])] });
}
// Réparée : la case revient sans rien dire. Temps écoulé ou Ingénieur éliminé : le joueur l'apprend.
function livePlayerRepairSync() {
  const r = liveStored(LIVE_SABOTEES_KEY);
  // Sabotage sans réparation possible : le joueur a déjà été prévenu
  if (!r.list || !r.list.length || (!live.meta.repair && r.id === undefined)) return;
  const actuel = r.id === liveRepairId();   // sinon : sabotage précédent, déjà terminé
  const rendues = actuel ? r.list.filter(liveRepairDone) : [];
  const perdues = actuel && liveRepairWindow() ? [] : r.list.filter(m => !rendues.includes(m));
  if (!rendues.length && !perdues.length) return;
  const reste = r.list.filter(m => !rendues.includes(m) && !perdues.includes(m));
  liveStore(LIVE_SABOTEES_KEY, { id: r.id, list: reste, off: (r.off || []).filter(m => reste.includes(m)) });
  rendues.filter(m => !liveTicked(live.myProgress, m))
    .forEach(m => live.db.set(`rooms/${live.code}/progress/${live.db.uid}/m${m}`, true).catch(() => {}));
  const aRefaire = perdues.filter(m => !liveTicked(live.myProgress, m));
  if (aRefaire.length) liveToast(`Sabotage ! Refais la mission ${aRefaire.map(m => 'N°' + pad2(m)).join(', ')}.`);
}

// Écran de l'Ingénieur : compte à rebours et missions à refaire (avec leur étage)
function liveRepairParts() {
  const missions = live.meta.sabotage.missions || [];
  const fait = m => liveRepairDone(m) || liveTicked(live.myProgress, m);
  const bandeau = missions.every(fait)
    ? '<div class="player-repair ok"><strong>Sabotage réparé !</strong></div>'
    : `<div class="player-repair${liveRepairSeconds() <= 30 ? ' urgent' : ''}"><strong>SABOTAGE</strong><span class="player-repair-time"><b id="live-repair-count">${liveRepairSeconds()}</b> s</span></div>`;
  const dis = live.meta.meeting ? ' disabled' : '';
  const cartes = missions.map(m => {
    const mg = typeof liveMinigameFor === 'function' ? liveMinigameFor(m) : null;
    const floor = MISSION_FLOOR_BY_ID[m];
    const btn = fait(m) ? '<span class="player-repair-ok">✓</span>'
      : mg ? `<button type="button" class="player-mission-btn mg-play-btn" onclick="liveOpenMinigame(${m})"${dis}>Jouer</button>`
      : `<button type="button" class="player-mission-btn" onclick="liveRepair(${m})"${dis}>Fait</button>`;
    return `<div class="player-mission-card repair${fait(m) ? ' done' : ''}" data-repair="${m}">
        <div class="player-mission-num ${mg ? '' : floor}">N°${pad2(m)}</div>
        <div class="player-mission-info">
          <div class="player-mission-floor">${mg ? 'Sur ton téléphone' : floor === 'etage' ? 'Étage' : 'RDC'}</div>
          <div class="player-mission-state">${mg ? mg.title : fait(m) ? 'Réparée' : 'À refaire'}</div>
        </div>
        ${btn}
      </div>`;
  }).join('');
  return { bandeau, cartes };
}
function liveRepair(m) {
  unlockAlarm();
  if (!liveRepairOpen() || live.meta.meeting) return;
  live.db.set(`rooms/${live.code}/progress/${live.db.uid}/m${m}`, true).catch(() => liveToast('Réparation impossible.'));
}
function liveShowRepairOverlay() {
  let el = document.getElementById('repair-overlay');
  if (!el) {
    el = document.createElement('div');
    el.id = 'repair-overlay';
    el.className = 'meeting-overlay sabotage';
    document.body.appendChild(el);
  }
  el.innerHTML = `<div class="meeting-card" role="alertdialog" aria-modal="true">
      <div class="meeting-kicker">INGÉNIEUR</div>
      <div class="meeting-big-title">SABOTAGE !</div>
      <p class="repair-text">Refais les missions sabotées avant la fin du compte à rebours.</p>
      <button type="button" class="btn-chunky meeting-ok-btn" onclick="liveHideRepairOverlay()">J'y vais</button>
    </div>`;
  el.hidden = false;
}
function liveHideRepairOverlay() {
  const el = document.getElementById('repair-overlay');
  if (el) { el.hidden = true; el.innerHTML = ''; }
}
// Alerte de l'Ingénieur et mise à jour du compte à rebours
function liveSyncRepair(me) {
  clearInterval(live.repairLoop);
  live.repairLoop = null;
  const phase = liveRepairPhase();
  const inge = live.mySecret && live.mySecret.role === 'engineer' && me && me.alive !== false;
  const fini = phase === 'alerte' && (live.meta.sabotage.missions || []).every(m => liveRepairDone(m) || liveTicked(live.myProgress, m));
  if (!inge || phase !== 'alerte' || fini || live.meta.meeting) liveHideRepairOverlay();
  else if (live.repairAlerted !== (liveRepairId() || live.meta.game.startedAt)) {
    live.repairAlerted = liveRepairId() || live.meta.game.startedAt;
    if (typeof mgClose === 'function') mgClose();
    liveShowRepairOverlay();
    livePlayMeetingSound('sabotage');
  }
  if (phase === 'fermee') return;
  live.repairLoop = setInterval(() => {
    if (liveRepairPhase() !== phase) return livePlayerRender();
    const el = document.getElementById('live-repair-count');
    if (!el) return;
    el.textContent = liveRepairSeconds();
    el.closest('.player-repair').classList.toggle('urgent', liveRepairSeconds() <= 30);
  }, 250);
}

// ═══════════════════════════════════════════════════
// SABOTAGES : SABOTAGE_MAX (2) par partie, un seul par joueur, un à la fois.
// La tablette tient le compte ; meta/sabotages = { n, by } le publie aux téléphones.
// ═══════════════════════════════════════════════════
function liveSabotageLog() {
  try {
    const r = JSON.parse(localStorage.getItem(LIVE_SABOTAGE_KEY) || 'null');
    if (r && r.code === live.code && r.game === (live.meta.game || {}).startedAt) return r;
  } catch {}
  const s = (live.meta && live.meta.sabotages) || {};
  return { code: live.code, game: (live.meta.game || {}).startedAt, n: s.n || (live.meta.sabotage ? 1 : 0), by: Object.keys(s.by || {}) };
}
const liveSabotageCount = () => (live.meta.sabotages || {}).n || (live.meta.sabotage ? 1 : 0);
// Le suivant attend que l'Ingénieur ait fini, ou échoué
const liveSabotageBusy = () => liveRepairWindow() && ((live.meta.sabotage || {}).missions || []).some(m => !liveRepairDone(m));

// ═══════════════════════════════════════════════════
// DÉLAI ENTRE DEUX MISSIONS : 3 min de jeu après une mission validée. Compté sur le
// minuteur de la partie, il s'arrête donc pendant les meetings et les pauses. Gardé
// sur le téléphone (survit à un onglet fermé). Les réparations de l'Ingénieur en
// sont exemptées : sinon il ne pourrait pas refaire 3 missions en 3 minutes.
// ═══════════════════════════════════════════════════
const liveDelayKey = () => `${LIVE_DELAY_KEY}${live.code}:${live.db.uid}`;
function liveDelayRecord() {
  try {
    const r = JSON.parse(localStorage.getItem(liveDelayKey()) || 'null');
    return r && r.game === (live.meta.game || {}).startedAt ? r : null;
  } catch { return null; }
}
function liveDelayMs() {
  const r = liveDelayRecord();
  return r ? Math.max(0, LIVE_MISSION_DELAY_MS - (r.reste - liveRemaining())) : 0;
}
function liveStartDelay(m) {
  try { localStorage.setItem(liveDelayKey(), JSON.stringify({ game: live.meta.game.startedAt, m, reste: liveRemaining() })); } catch {}
}
// « Annuler » la mission qui a lancé le délai (touchée par erreur) annule aussi le délai
function liveCancelDelay(m) {
  if ((liveDelayRecord() || {}).m !== m) return;
  try { localStorage.removeItem(liveDelayKey()); } catch {}
}
// Pendant le délai, seule la dernière mission validée reste annulable
const liveDelayBlocks = (m, faite) => liveDelayMs() > 0 && !(faite && liveDelayRecord().m === m);
function liveSyncDelayTimer() {
  clearInterval(live.delayLoop);
  live.delayLoop = null;
  if (liveDelayMs() <= 0) return;
  live.delayLoop = setInterval(() => {
    const ms = liveDelayMs();
    if (ms <= 0) {
      clearInterval(live.delayLoop);
      live.delayLoop = null;
      livePlayerRender();
      return;
    }
    const el = document.getElementById('live-delay-count');
    if (el) el.textContent = liveFmtTime(ms);
  }, 500);
}

// ═══════════════════════════════════════════════════
// SHERIFF : une balle. Sur un Impostor, il est éliminé et la balle est perdue. Sur un
// Crewmate, c'est le Sheriff qui meurt et la cible devient Sheriff (avec ses propres
// missions), et ainsi de suite. Le téléphone envoie la demande (actions/shot, à
// autoriser dans les règles de la base) ; seule la tablette, qui connaît les rôles,
// l'arbitre. Un Ingénieur ou un Ange visé garde son rôle et reçoit la balle en plus.
// ═══════════════════════════════════════════════════
const liveIsSheriff = sec => Boolean(sec && (sec.role === 'sheriff' || sec.sheriff));
const liveBulletUsed = () => Boolean(live.meta && live.meta.trackers && live.meta.trackers.sheriff);
async function liveDoShot({ by, target, at }) {
  const base = `rooms/${live.code}`;
  const tireur = live.secrets[by], vise = live.secrets[target];
  const enVie = uid => Boolean(live.players[uid]) && live.players[uid].alive !== false;
  const nom = uid => liveEsc((live.players[uid] || {}).name || '?');
  // Message privé : chaque joueur ne peut lire que sa propre fiche secrète
  const avis = (uid, type) => live.db.update(`${base}/secrets/${uid}`, { avis: { type, tir: at, at: live.db.now() } }).catch(() => {});
  const valide = tireur && vise && by !== target && liveIsSheriff(tireur) && !liveBulletUsed()
    && !live.meta.meeting && enVie(by) && enVie(target);
  if (!valide) {
    await live.db.remove(`${base}/actions/shot`).catch(() => {});
    if (tireur) await avis(by, 'refuse');
    return;
  }
  const touche = isImpostorRole(vise.role);
  const mort = touche ? target : by;
  const upd = { [`players/${mort}/alive`]: false, [`players/${mort}/deadAt`]: live.db.now() };
  if (touche) upd['meta/trackers/sheriff'] = true;
  else {
    if (vise.role === 'crewmate') upd[`secrets/${target}/role`] = 'sheriff';
    if (tireur.role === 'sheriff') upd[`secrets/${by}/role`] = 'crewmate';
  }
  await live.db.update(base, upd);   // tout ou rien
  if (!touche) {
    if (vise.role !== 'crewmate' && vise.role !== 'sheriff') await live.db.update(`${base}/secrets/${target}`, { sheriff: true })
      .catch(() => liveToast('La base a refusé de transmettre la balle.'));
    if (tireur.sheriff) await live.db.remove(`${base}/secrets/${by}/sheriff`).catch(() => {});
  }
  await avis(mort, touche ? 'abattu' : 'rate');
  if (touche) await avis(by, 'touche'); else await avis(target, 'sheriff');
  await live.db.remove(`${base}/actions/shot`).catch(() => {});
  // Le nouveau Sheriff n'est pas nommé : il reste secret même si la tablette est vue
  live.shotAlert = touche
    ? `Tir du Sheriff : <strong>${nom(target)}</strong> était un Impostor, éliminé.`
    : `Tir du Sheriff raté : <strong>${nom(by)}</strong> meurt à sa place.`;
  liveHideQR();
  if (live.meta && live.meta.status === 'playing') liveRenderHostGame();
  const fin = liveOutcome(uid => uid !== mort && (live.players[uid] || {}).alive !== false);
  if (fin) liveEndGame(fin.winner, fin.reason);
}
function liveShotSeen() {
  live.shotAlert = null;
  liveRenderHostGame();
}

// ═══════════════════════════════════════════════════
// SHERIFF : côté téléphone
// ═══════════════════════════════════════════════════
function liveCanShoot() {
  const me = live.players && live.db ? live.players[live.db.uid] : null;
  return Boolean(live.meta && live.meta.status === 'playing' && !live.meta.meeting && me && me.alive !== false
    && liveIsSheriff(live.mySecret) && !liveBulletUsed() && !live.shotSent);
}
function liveOpenShot() {
  unlockAlarm();
  if (!liveCanShoot()) return;
  live.shotList = true;
  liveRenderShot();
}
// Liste des joueurs vivants, tenue à jour tant qu'elle est ouverte
function liveRenderShot() {
  if (!live.shotList) return;
  if (!liveCanShoot()) return liveCloseShot();
  let el = document.getElementById('shot-overlay');
  if (!el) {
    el = document.createElement('div');
    el.id = 'shot-overlay';
    el.className = 'meeting-overlay tir';
    document.body.appendChild(el);
  }
  const cibles = Object.entries(live.players)
    .filter(([uid, p]) => uid !== live.db.uid && p.alive !== false && p.name)
    .sort((a, b) => String(a[1].name).localeCompare(String(b[1].name), 'fr'));
  // Ne reconstruire que si les cibles changent : sinon la liste clignote à chaque mise à jour
  const cle = cibles.map(([uid, p]) => uid + p.name).join('|');
  if (!el.hidden && el.dataset.cle === cle) return;
  el.dataset.cle = cle;
  el.innerHTML = `<div class="meeting-card" role="dialog" aria-modal="true">
      <div class="meeting-kicker">SHERIFF</div>
      <div class="meeting-big-title">Ta balle</div>
      <div class="shot-grid">${cibles.map(([uid, p]) => `<button type="button" class="player-bless-btn" onclick="liveShoot('${uid}')">${liveEsc(p.name)}</button>`).join('')}</div>
      <button type="button" class="btn-chunky small" onclick="liveCloseShot()">Annuler</button>
    </div>`;
  el.hidden = false;
}
function liveCloseShot() {
  live.shotList = false;
  const el = document.getElementById('shot-overlay');
  if (el) { el.hidden = true; el.innerHTML = ''; delete el.dataset.cle; }
}
async function liveShoot(uid) {
  const p = live.players[uid];
  if (!p || !liveCanShoot()) return;
  const ok = await appDialog({ title: `Tirer sur ${p.name} ?`, message: '', accent: 'red', okLabel: 'Tirer', cancelLabel: 'Annuler' });
  if (!ok || !liveCanShoot()) return;
  liveCloseShot();
  const at = live.db.now();
  live.shotSent = at;
  try { await live.db.set(`rooms/${live.code}/actions/shot`, { by: live.db.uid, target: uid, at }); }
  catch { live.shotSent = null; liveToast('Tir refusé par la base : préviens le maître du jeu.'); }
  livePlayerRender();
}
// Avis reçus sur sa fiche secrète, chacun signalé une fois
const liveNoticeRead = avis => liveStored(LIVE_NOTICE_KEY).tir === avis.tir;
const liveMarkNotice = avis => liveStore(LIVE_NOTICE_KEY, { tir: avis.tir });
function liveSyncShot() {
  const avis = live.mySecret && live.mySecret.avis;
  if (!avis) return;
  if (avis.tir === live.shotSent) live.shotSent = null;
  if (liveNoticeRead(avis)) return;
  if (avis.type === 'abattu' || avis.type === 'rate') {
    if (document.getElementById('notice-overlay')?.dataset.tir === String(avis.tir)) return;
    liveShowNotice(avis);
    livePlayMeetingSound('tir');
  } else if (avis.type === 'sheriff') {
    // Discret : rien en plein écran ni de son, la carte se referme et affiche « Nouveau »
    if (live.avisVu !== avis.tir) {
      live.avisVu = avis.tir;
      live.revealed = false;
      try { if (navigator.vibrate) navigator.vibrate(120); } catch {}
      liveToast('Ta carte Rôle a changé.');
      livePlayerRender();
    }
  } else {
    liveMarkNotice(avis);
    liveToast(avis.type === 'touche' ? 'Touché : c’était un Impostor. Plus de balle.' : 'Tir refusé : réessaie.');
  }
}
function liveShowNotice(avis) {
  let el = document.getElementById('notice-overlay');
  if (!el) {
    el = document.createElement('div');
    el.id = 'notice-overlay';
    el.className = 'meeting-overlay mort';
    document.body.appendChild(el);
  }
  el.dataset.tir = avis.tir;
  el.innerHTML = `<div class="meeting-card" role="alertdialog" aria-modal="true">
      <div class="meeting-kicker">${avis.type === 'rate' ? 'TIR RATÉ' : 'COUP DE FEU'}</div>
      <div class="meeting-big-title">${avis.type === 'rate' ? 'Raté !' : 'Abattu !'}</div>
      <p class="repair-text">${avis.type === 'rate' ? 'C’était un Crewmate : tu meurs à sa place.' : 'Le Sheriff t’a éliminé.'} Reste sur place jusqu’à ce qu’on te trouve.</p>
      <button type="button" class="btn-chunky meeting-ok-btn" onclick="liveHideNotice(true)">Compris</button>
    </div>`;
  el.hidden = false;
}
function liveHideNotice(lu) {
  const el = document.getElementById('notice-overlay');
  if (!el) return;
  if (lu && live.mySecret && live.mySecret.avis) liveMarkNotice(live.mySecret.avis);
  el.hidden = true;
  el.innerHTML = '';
  delete el.dataset.tir;
}

// Joueurs de la partie (ceux qui ont reçu un rôle), triés par prénom
function liveGamePlayers() {
  return Object.keys(live.secrets)
    .map(uid => ({ uid, ...(live.players[uid] || { name: '?' }), secret: live.secrets[uid] }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'fr'));
}
const liveTicked = (prog, m) => !!(prog && prog['m' + m]);
// masque : pour la barre des téléphones, qui ne doit pas trahir le sabotage
function liveCrewProgress(masque = false) {
  const cachees = masque && liveRepairWindow() ? liveTargets().filter(t => !liveRepairDone(t.m)) : [];
  let done = 0, target = 0;
  Object.entries(live.secrets).forEach(([uid, sec]) => {
    if (isImpostorRole(sec.role)) return;
    const ms = sec.missions || [];
    target += ms.length;
    done += ms.filter(m => liveTicked(live.progress[uid], m) || cachees.some(t => t.uid === uid && t.m === m)).length;
  });
  return { done, target };
}
function liveOutcome(aliveOf) {
  let imps = 0, aliveImps = 0, aliveOthers = 0;
  Object.entries(live.secrets).forEach(([uid, sec]) => {
    const alive = aliveOf(uid);
    if (isImpostorRole(sec.role)) { imps++; if (alive) aliveImps++; }
    else if (alive) aliveOthers++;
  });
  if (imps && !aliveImps) return { winner: 'crew', reason: 'impostors-down' };
  if (aliveImps && aliveImps >= aliveOthers) return { winner: 'impostors', reason: 'parity' };
  return null;
}
// La barre de progression sur les téléphones n'est mise à jour qu'après chaque
// meeting (liveEndMeeting) pour empêcher de piéger un Impostor en direct ;
// la victoire par missions reste instantanée dès la dernière vraie mission.
function liveHostCheckMissions() {
  if (live.ending || !Object.keys(live.secrets).length) return;
  const { done, target } = liveCrewProgress();
  if (target > 0 && done >= target) liveEndGame('crew', 'missions');
}

async function liveEndGame(winner, reason) {
  if (live.ending || !live.meta || live.meta.status !== 'playing') return;
  live.ending = true;
  const reveal = {};
  Object.entries(live.secrets).forEach(([uid, sec]) => { reveal[uid] = sec.role; });
  try {
    await live.db.update(`rooms/${live.code}`, { reveal, 'meta/status': 'ended', 'meta/crewProgress': liveCrewProgress(), 'meta/result': { winner, reason }, 'meta/timer': null, 'meta/meeting': null });
  } catch { live.ending = false; return; }
  releaseWakeLock();
  if (reason === 'time') playAlarm();
}
async function liveStopGame() {
  const ok = await appDialog({ title: 'Arrêter la partie ?', message: 'Les Impostors seront révélés à tous les joueurs.', accent: 'red', okLabel: 'Arrêter', cancelLabel: 'Annuler' });
  if (ok) liveEndGame(null, 'stopped');
}
function liveClearRepair() {
  live.shotAlert = null;
  try { localStorage.removeItem(LIVE_TARGETS_KEY); localStorage.removeItem(LIVE_SABOTAGE_KEY); } catch {}
  live.db.remove(`rooms/${live.code}/meta/repair`).catch(() => {});
  live.db.remove(`rooms/${live.code}/meta/sabotages`).catch(() => {});
}
async function liveReplay() {
  const upd = {
    secrets: null, progress: null, actions: null, reveal: null,
    'meta/status': 'lobby', 'meta/game': null, 'meta/crewProgress': null, 'meta/timer': null, 'meta/trackers': null,
    'meta/sabotage': null, 'meta/sabotageMiss': null, 'meta/angelUsed': null,
    'meta/meeting': null, 'meta/buzzBy': null, 'meta/buzzCooldownUntil': null, 'meta/result': null,
  };
  Object.keys(live.players || {}).forEach(uid => { upd[`players/${uid}/alive`] = true; upd[`players/${uid}/deadAt`] = null; });
  liveClearRepair();
  await live.db.update(`rooms/${live.code}`, upd);
}

async function liveTogglePlayer(uid) {
  if (!live.meta || live.meta.status !== 'playing' || !live.players[uid]) return;
  const alive = live.players[uid].alive === false;   // nouvel état : on ranime un éliminé
  const ending = liveOutcome(u => (u === uid ? alive : live.players[u] ? live.players[u].alive !== false : false));
  if (ending) {
    const ok = await confirmGameEnd(ending.winner === 'crew' ? 'Victoire des Crewmates' : 'Victoire des Impostors', ending.winner === 'crew' ? 'green' : 'red');
    if (!ok) return;
  }
  await live.db.update(`rooms/${live.code}/players/${uid}`, { alive, deadAt: alive ? null : live.db.now() });
  if (ending) liveEndGame(ending.winner, ending.reason);
}
function liveToggleTracker(key) {
  const tr = (live.meta && live.meta.trackers) || {};
  live.db.update(`rooms/${live.code}/meta/trackers`, { [key]: tr[key] ? null : true }).catch(() => {});
}
function liveToggleRoles() {
  live.showRoles = !live.showRoles;
  liveRenderHostGame();
}

// Sabotage : efface jusqu'à 3 cases cochées par des Crewmates, sur 3 missions
// différentes si possible. Demandé par un Impostor fantôme (téléphone) ou par
// le bouton de la tablette.
async function liveDoSabotage(fromPhone) {
  const base = `rooms/${live.code}`;
  const by = fromPhone ? ((live.actions || {}).sabotage || {}).by : null;
  const log = liveSabotageLog();
  // Refusé : deux déjà faits, joueur qui a déjà saboté, ou réparation en cours
  const refus = log.n >= SABOTAGE_MAX || Boolean(by && log.by.includes(by)) || liveSabotageBusy();
  const ticks = [];
  if (!refus) Object.entries(live.secrets).forEach(([uid, sec]) => {
    if (isImpostorRole(sec.role)) return;
    (sec.missions || []).forEach(m => { if (liveTicked(live.progress[uid], m)) ticks.push({ uid, m }); });
  });
  if (!ticks.length) {
    if (fromPhone) await live.db.update(base, { 'actions/sabotage': null, 'meta/sabotageMiss': live.db.now() });
    else await appDialog({ title: 'Sabotage impossible', message: 'Aucune mission validée à saboter pour le moment.', accent: 'orange', okLabel: 'Compris' });
    return;
  }
  // L'Ingénieur vivant pourra refaire les missions sabotées : le sabotage épargne
  // ses propres numéros, pour distinguer ce qu'il répare de ses missions
  const inge = liveEngineerAlive();
  const siennes = inge ? live.secrets[inge].missions || [] : [];
  const reparables = ticks.filter(t => !siennes.includes(t.m));
  const cibles = reparables.length ? reparables : ticks;
  const byMission = {};
  cibles.forEach(t => { (byMission[t.m] = byMission[t.m] || []).push(t); });
  const chosen = [];
  liveShuffle(Object.keys(byMission)).forEach(m => {
    if (chosen.length < 3) chosen.push(byMission[m][Math.floor(Math.random() * byMission[m].length)]);
  });
  const rest = liveShuffle(cibles.filter(t => !chosen.includes(t)));
  while (chosen.length < 3 && rest.length) chosen.push(rest.pop());
  const missions = [...new Set(chosen.map(t => t.m))].sort((a, b) => a - b);
  const upd = { 'meta/sabotage': { missions } };
  chosen.forEach(t => { upd[`progress/${t.uid}/m${t.m}`] = null; });
  // L'Ingénieur garde la trace de ses réparations précédentes : à effacer, sinon une
  // mission sabotée une seconde fois compterait comme déjà réparée
  if (inge) missions.filter(m => !siennes.includes(m)).forEach(m => { upd[`progress/${inge}/m${m}`] = null; });
  const reparable = Boolean(inge && reparables.length);
  // La réparation d'abord, à part : les téléphones savent ainsi que la case effacée
  // reste secrète. Refusée par les règles de la base, le sabotage reste comme avant.
  if (reparable) {
    liveSaveTargets(chosen);
    const now = live.db.now();
    await live.db.update(`${base}/meta`, { repair: { at: now, open: true, id: now } }).catch(() => {});
  } else if (live.meta.repair) {
    await live.db.remove(`${base}/meta/repair`).catch(() => {});
  }
  await live.db.update(base, upd);
  log.n += 1;
  if (by) log.by.push(by);
  try { localStorage.setItem(LIVE_SABOTAGE_KEY, JSON.stringify(log)); } catch {}
  // Écritures à part, pour la même raison ; la dernière libère la place pour le suivant
  await live.db.update(`${base}/meta`, { sabotages: { n: log.n, by: Object.fromEntries(log.by.map(u => [u, true])) } }).catch(() => {});
  if (fromPhone) await live.db.remove(`${base}/actions/sabotage`).catch(() => {});
  liveToast(`Sabotage ${log.n}/${SABOTAGE_MAX} : ${missions.map(m => 'N°' + pad2(m)).join(', ')} ${reparable ? 'annulées, Ingénieur alerté dans 1 min' : 'à refaire'}.`);
}
async function liveMJSabotage() {
  const impossible = () => live.busySabotage || liveSabotageLog().n >= SABOTAGE_MAX || liveSabotageBusy();
  if (impossible()) return;
  const ok = await appDialog({ title: 'Déclencher le sabotage ?', message: '', accent: 'red', okLabel: 'Saboter', cancelLabel: 'Annuler' });
  if (!ok || impossible()) return;
  live.busySabotage = true;
  try { await liveDoSabotage(false); } finally { live.busySabotage = false; }
}
async function liveHostProcessActions() {
  const a = live.actions || {};
  const sa = a.sabotage;
  if (sa && !live.busySabotage && sa.at !== live.lastSabotageAction && sa.by !== live.db.uid) {
    live.busySabotage = true;
    live.lastSabotageAction = sa.at;
    // En cas d'échec (réseau), l'action reste dans la base et sera retentée
    try { await liveDoSabotage(true); } catch { live.lastSabotageAction = null; } finally { live.busySabotage = false; }
  }
  if (a.shot && !live.busyShot && a.shot.at !== live.lastShot) {
    live.busyShot = true;
    live.lastShot = a.shot.at;
    try { await liveDoShot(a.shot); } catch { live.lastShot = null; } finally { live.busyShot = false; }
  }
  if (a.angelBlessing && !live.meta.angelUsed) {
    live.db.update(`rooms/${live.code}/meta`, { angelUsed: true, 'trackers/angel': true }).catch(() => {});
  }
  if (a.meeting && !live.meta.meeting && !live.busyMeeting) {
    live.busyMeeting = true;
    const req = a.meeting;
    const tr = (live.meta && live.meta.trackers) || {};
    const buzzBy = (live.meta && live.meta.buzzBy) || {};
    const freeBuzz = ['buzz-1', 'buzz-2', 'buzz-3'].find(k => !tr[k]);
    const cdOk = !live.meta.buzzCooldownUntil || live.db.now() >= live.meta.buzzCooldownUntil;
    const validBuzz = req.type === 'buzz' && !buzzBy[req.by] && Boolean(freeBuzz) && cdOk;
    const valid = req.type === 'report' || validBuzz;
    const upd = { 'actions/meeting': null };
    if (valid) {
      // Heure de la tablette : le meeting commence quand l'alerte part (le minuteur s'y fige)
      upd['meta/meeting'] = { type: req.type, by: req.by, at: live.db.now() };
      if (req.type === 'buzz') {
        upd[`meta/buzzBy/${req.by}`] = true;
        upd[`meta/trackers/${freeBuzz}`] = true;
      }
      liveHideQR();   // l'alerte du meeting doit être visible
      livePlayMeetingSound(req.type);
    }
    try { await live.db.update(`rooms/${live.code}`, upd); }
    catch {}
    finally { live.busyMeeting = false; }
  }
}
function liveAngelSeen() {
  live.db.update(`rooms/${live.code}/actions`, { angelSeen: true }).catch(() => {});
}
function liveEndMeeting() {
  const mt = live.meta && live.meta.meeting;
  const upd = { 'meta/meeting': null, 'actions/meeting': null, 'meta/crewProgress': liveCrewProgress(true) };
  // Le minuteur était figé : l'échéance est repoussée de la durée du meeting
  const t = live.meta && live.meta.timer;
  if (mt && mt.at && t && t.endAt) upd['meta/timer'] = { endAt: t.endAt + Math.max(0, live.db.now() - mt.at) };
  if (mt && mt.type === 'buzz') upd['meta/buzzCooldownUntil'] = live.db.now() + LIVE_BUZZ_COOLDOWN_MS;
  const r = live.meta && live.meta.repair;
  if (mt && mt.at && r && r.open) live.db.update(`rooms/${live.code}/meta`, { 'repair/at': r.at + Math.max(0, live.db.now() - Math.max(mt.at, r.at)) }).catch(() => {});
  live.db.update(`rooms/${live.code}`, upd).catch(() => {});
}
function livePlayMeetingSound(type) {
  try { if (navigator.vibrate) navigator.vibrate(type === 'buzz' ? [260, 90, 260, 90, 380] : type === 'sabotage' ? [400, 100, 400, 100, 400] : type === 'tir' ? [600] : [200, 80, 320]); } catch {}
  try {
    // Le contexte audio débloqué par un toucher (unlockAlarm, app.js) : un contexte
    // créé ici, hors de tout geste, reste muet sur iPhone et iPad
    unlockAlarm();
    const ctx = alarmCtx;
    if (!ctx) return;
    const notes = type === 'buzz' ? [740, 520, 740, 520] : type === 'sabotage' ? [880, 587, 880, 587, 880, 587] : type === 'tir' ? [180, 110] : [620, 880, 620];
    const jouer = () => notes.forEach((freq, i) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      const t = ctx.currentTime + i * 0.16;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.14, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.15);
    });
    if (ctx.state === 'running') return jouer();
    // Contexte en sommeil : jouer seulement s'il repart tout de suite, jamais en retard
    const demande = Date.now();
    ctx.resume().then(() => { if (Date.now() - demande < 1500) jouer(); }).catch(() => {});
  } catch {}
}

// Minuteur partagé : fin à une heure donnée (heure du serveur), ou temps restant
// en pause. Pendant un meeting il est figé à l'heure du meeting (rien de plus à
// écrire dans la base) ; liveEndMeeting repousse ensuite l'échéance d'autant.
function liveRemaining() {
  const t = live.meta && live.meta.timer;
  if (!t) return 0;
  if (!t.endAt) return t.remaining || 0;
  const mt = live.meta.meeting;
  return Math.max(0, t.endAt - ((mt && mt.at) || live.db.now()));
}
function liveToggleTimer() {
  if (live.meta && live.meta.meeting) return;
  const t = (live.meta && live.meta.timer) || {};
  unlockAlarm();
  const timer = t.endAt ? { remaining: liveRemaining() } : { endAt: live.db.now() + (t.remaining || 0) };
  live.db.update(`rooms/${live.code}/meta`, { timer }).catch(() => {});
}
function liveTimerTick() {
  const ms = liveRemaining();
  const meeting = !!(live.meta && live.meta.meeting);
  const running = !meeting && !!(live.meta && live.meta.timer && live.meta.timer.endAt);
  document.querySelectorAll('#tab-live .live-timer-display').forEach(el => {
    el.textContent = liveFmtTime(ms);
    el.classList.toggle('finished', ms <= 0);
    el.classList.toggle('critical', ms > 0 && ms <= 60000);
    el.classList.toggle('warning', ms > 60000 && ms <= 300000);
  });
  document.querySelectorAll('#tab-live .live-timer-btn').forEach(b => {
    b.classList.toggle('is-running', running);
    b.disabled = meeting;
    b.setAttribute('aria-label', meeting ? 'Minuteur en pause pendant le meeting' : running ? 'Mettre le minuteur en pause' : 'Relancer le minuteur');
  });
  if (running && ms <= 0) liveEndGame('impostors', 'time');
  liveHostRepair();
  const reparation = document.getElementById('live-repair-status');
  if (reparation && live.meta && live.meta.sabotage) reparation.textContent = liveRepairStatus();
}
function liveStartTimerLoop() {
  if (!live.timerLoop) live.timerLoop = setInterval(liveTimerTick, 250);
  liveTimerTick();
}
function liveStopTimerLoop() {
  clearInterval(live.timerLoop);
  live.timerLoop = null;
}

function liveRenderHostGame() {
  document.body.classList.remove('in-live-lobby');
  document.body.classList.add('in-live-game');
  const g = live.meta.game || {};
  const list = liveGamePlayers();
  const { done, target } = liveCrewProgress();
  const pct = target ? Math.round(done / target * 100) : 0;
  const aliveCount = list.filter(p => p.alive !== false).length;
  const tr = live.meta.trackers || {};

  // Missions : un point par joueur qui l'a, plein quand il l'a cochée (bluff compris)
  const holders = {};
  Object.entries(live.secrets).forEach(([uid, sec]) => (sec.missions || []).forEach(m => { (holders[m] = holders[m] || []).push(uid); }));
  const missionIds = Array.isArray(g.missionIds) && g.missionIds.length
    ? g.missionIds
    : Array.from({ length: g.missions || 0 }, (_, i) => i + 1);
  const pills = missionIds.map(m => {
    const ticks = (holders[m] || []).map(uid => liveTicked(live.progress[uid], m)).sort((a, b) => b - a);
    const full = ticks.length > 0 && ticks.every(Boolean);
    return `<div class="live-m-pill${full ? ' done' : ''}" data-mission="${m}">
      <span class="live-m-num ${MISSION_FLOOR_BY_ID[m]}">${pad2(m)}</span>
      <span class="live-m-dots">${ticks.map(t => `<i class="${t ? 'on' : ''}"></i>`).join('')}</span>
    </div>`;
  }).join('');

  const circle = (key, label) => `<div class="tracker-circle${tr[key] ? ' used' : ''}" role="button" tabindex="0" aria-label="${label}" onclick="liveToggleTracker('${key}')"></div>`;
  const tool = (cls, icon, title, body) => `<div class="tracker-card ${cls}">${icon}<div class="tracker-body"><div class="tracker-title">${title}</div>${body}</div></div>`;
  const sab = live.meta.sabotage;
  const restants = Math.max(0, SABOTAGE_MAX - liveSabotageLog().n);
  const dernier = sab ? `<span class="sabotage-used-missions">${(sab.missions || []).map(m => `<span class="sabotage-mission-pill">N°${pad2(m)}</span>`).join('')}</span>
        ${live.meta.repair ? `<span class="sabotage-repair" id="live-repair-status">${liveRepairStatus()}</span>` : ''}` : '';
  const sabotageHTML = g.imp > 1 ? (restants && !liveSabotageBusy()
    ? `<button type="button" class="tracker-card sabotage-card" onclick="liveMJSabotage()"><span class="tracker-body"><span class="tracker-title">Sabotage</span><span class="tracker-sub">${restants} restant${restants > 1 ? 's' : ''}</span>${dernier}</span></button>`
    : `<div class="tracker-card sabotage-card used"><div class="tracker-body"><div class="tracker-title">${restants ? 'Sabotage en cours' : 'Sabotages utilisés'}</div>${dernier}</div></div>`) : '';

  const a = live.actions || {};
  let meetingAlert = '';
  if (live.meta.meeting) {
    const mt = live.meta.meeting;
    const caller = live.players[mt.by];
    const who = caller ? `${liveEsc(caller.name)} (${liveColor(caller.color).name})` : 'Un joueur';
    const isBuzz = mt.type === 'buzz';
    meetingAlert = `<div class="live-meeting-alert ${isBuzz ? 'buzz' : 'report'}">
      <div class="live-meeting-alert-txt">
        <strong>${isBuzz ? 'EMERGENCY MEETING (BUZZ)' : 'REPORT · CORPS SIGNALÉ'}</strong>
        <span>Déclenché par ${who}. Tous les téléphones ont reçu l'alerte.</span>
      </div>
      <button type="button" class="btn-chunky small" onclick="liveEndMeeting()">Terminer le meeting</button>
    </div>`;
  }
  const angelBlessed = !!(a.angelBlessing || live.meta.angelUsed || tr.angel);
  const angelTarget = a.angelBlessing && live.players[a.angelBlessing.target];
  const angelToolHTML = g.angel ? tool('tool-angel', ICON_HALO, "Bénédiction de l'Ange",
    `<div class="tracker-circles"><div class="tracker-circle${angelBlessed ? ' used' : ''}"${a.angelBlessing ? ' aria-label="Bénédiction validée"' : ` role="button" tabindex="0" aria-label="Bénédiction de l'Ange" onclick="liveToggleTracker('angel')"`}></div></div>${angelTarget ? `<div class="angel-blessed-tag">Protège ${liveEsc(angelTarget.name)}</div>` : ''}`) : '';
  let angelAlert = '';
  if (a.angelBlessing && !a.angelSeen) {
    const t = live.players[a.angelBlessing.target];
    angelAlert = `<div class="live-angel-alert"><span>Bénédiction de l'Ange : <strong>${t ? liveEsc(t.name) : '?'}</strong>${t ? ` (${liveColor(t.color).name})` : ''} est protégé au prochain vote.</span>
      <button type="button" class="btn-chunky small" onclick="liveAngelSeen()">Vu</button></div>`;
  }

  const shotAlert = live.shotAlert
    ? `<div class="live-shot-alert"><span>${live.shotAlert}</span><button type="button" class="btn-chunky small" onclick="liveShotSeen()">Vu</button></div>` : '';

  const cardsHTML = list.map((p, i) => {
    const dead = p.alive === false;
    const c = liveColor(p.color);
    const role = p.secret.role;
    const sub = dead ? '<span class="player-card-state">Éliminé</span>'
      : live.showRoles && p.secret.sheriff ? '<span class="player-card-state">+ Sheriff</span>' : '';
    const roleCls = live.showRoles ? ` role-${role}` : '';
    return `<button type="button" class="player-card${dead ? ' dead' : ''}" onclick="liveTogglePlayer('${p.uid}')" aria-label="${liveEsc(p.name)}${dead ? ', éliminé' : ', toucher pour éliminer'}">
      <span class="player-card-svg">${crewSVGc(c.hex, live.showRoles ? role : 'crewmate', 6)}</span>
      <span class="player-card-text"><span class="player-card-name${roleCls}">${liveEsc(p.name)}</span>${sub}</span>
      ${pulseSVG(dead, i)}
    </button>`;
  }).join('');

  document.getElementById('tab-live').innerHTML = `
    <div class="live-shell live-game">
      <div class="game-head">
        <h2 class="game-title">Partie en cours</h2>
        <div class="game-actions">
          ${themeToggleHTML()}
          <button type="button" class="btn-chunky small" onclick="openMemoModal()">Aide</button>
          <button type="button" class="btn-chunky small" onclick="liveToggleRoles()">${live.showRoles ? 'Masquer les rôles' : 'Voir les rôles'}</button>
          <button type="button" class="btn-chunky small" onclick="liveStopGame()">Arrêter</button>
        </div>
        <div class="quest-timer-bar">
          <span class="quest-timer-label">${live.meta.meeting ? 'En pause' : 'Temps restant'}</span>
          <span class="live-timer-display">${liveFmtTime(liveRemaining())}</span>
          <button type="button" class="live-timer-btn" onclick="liveToggleTimer()"></button>
        </div>
      </div>
      <div class="live-status-banner">
        <span class="live-status-code">Salon <b>${live.code}</b><button type="button" class="live-qr-open" onclick="liveShowQR()">QR code</button></span>
        <span class="live-start-summary">${list.length} joueurs : ${liveComposition(list.length, g)}</span>
      </div>
      <div class="quest-progress">
        <span class="quest-progress-title">Missions de l'équipage</span>
        <div class="quest-progress-bar"><div class="quest-progress-bar-fill" style="width:${pct}%"></div></div>
        <span class="quest-progress-text">${done} / ${target}</span>
      </div>
      ${meetingAlert}
      ${angelAlert}
      ${shotAlert}
      <div class="live-game-body">
        <div class="live-left-col">
          <div class="live-missions-grid">${pills}</div>
          <div class="tracker-row">
            ${tool('tool-buzz', ICON_BUZZ, 'Buzz', `<div class="tracker-circles">${circle('buzz-1', 'Buzz 1')}${circle('buzz-2', 'Buzz 2')}${circle('buzz-3', 'Buzz 3')}</div>`)}
            ${g.sheriff ? tool('tool-sheriff', ICON_BULLET, 'Balle du Sheriff', `<div class="tracker-circles">${circle('sheriff', 'Balle du Sheriff')}</div>`) : ''}
            ${angelToolHTML}
            ${sabotageHTML}
          </div>
        </div>
        <div class="players-panel">
          <div class="players-panel-header">
            <span class="players-panel-title">Équipage</span>
            <span class="players-panel-count">${aliveCount} / ${list.length} en vie</span>
          </div>
          <div class="players-list" style="--rows:${Math.max(1, Math.ceil(list.length / 2))}">${cardsHTML}</div>
        </div>
      </div>
    </div>`;
  liveTimerTick();
}

// Fin de partie : résultat et rôles de chacun (tablette et téléphones)
const LIVE_RESULT = {
  missions: 'Toutes les missions ont été terminées',
  'impostors-down': 'Tous les Impostors ont été éliminés',
  parity: 'Les Impostors sont aussi nombreux que les autres',
  time: 'Le temps est écoulé',
  stopped: 'Le maître du jeu a arrêté la partie',
};
function liveResultHTML(result) {
  const r = result || {};
  if (r.winner === 'crew') return `<div class="quest-victory-title">CREWMATES WIN</div><div class="quest-victory-sub">${LIVE_RESULT[r.reason] || ''}</div>`;
  if (r.winner === 'impostors') return `<div class="quest-defeat-title">IMPOSTORS WIN</div><div class="quest-defeat-sub">${LIVE_RESULT[r.reason] || ''}</div>`;
  return `<div class="quest-victory-title">PARTIE ARRÊTÉE</div><div class="quest-victory-sub">${LIVE_RESULT.stopped}</div>`;
}
const liveResultClass = result => (result && result.winner === 'crew' ? 'win' : result && result.winner === 'impostors' ? 'lose' : 'stop');
function liveRevealHTML(reveal) {
  const items = Object.entries(reveal || {})
    .filter(([, role]) => isImpostorRole(role))
    .map(([uid, role]) => ({ uid, role, p: (live.players || {})[uid] || { name: '?' } }))
    .sort((a, b) => LIVE_ROLE_ORDER.indexOf(a.role) - LIVE_ROLE_ORDER.indexOf(b.role) || String(a.p.name).localeCompare(String(b.p.name), 'fr'));
  if (!items.length) return '';
  return `<div class="live-reveal-head">${items.length > 1 ? 'Les Impostors' : "L'Impostor"}</div>
    <div class="live-reveal-list">${items.map(({ role, p }) => `<div class="live-reveal-item">
      <i style="background:${liveColor(p.color).hex}"></i><span>${liveEsc(p.name)}</span>
      <span class="live-reveal-role ${role}">${LIVE_ROLE_NAME[role] || ''}</span></div>`).join('')}</div>`;
}
function liveRenderHostEnd() {
  document.body.classList.remove('in-live-game', 'in-live-lobby');
  const reveal = {};
  Object.entries(live.secrets).forEach(([uid, sec]) => { reveal[uid] = sec.role; });
  document.getElementById('tab-live').innerHTML = `
    <div class="live-shell live-end">
      <div class="end-card ${liveResultClass(live.meta.result)}">
        ${liveResultHTML(live.meta.result)}
        ${liveRevealHTML(reveal)}
        <div class="end-actions">
          <button type="button" class="btn-chunky red" onclick="liveReplay()">Rejouer</button>
          <button type="button" class="btn-chunky" onclick="liveCloseRoom()">Fermer le salon</button>
        </div>
      </div>
    </div>`;
}

// ═══════════════════════════════════════════════════
// JOUEUR (téléphone)
// ═══════════════════════════════════════════════════
function livePlayerShell(body) {
  const me = live.players && live.db ? live.players[live.db.uid] : null;
  const chip = me && me.color != null ? liveChipHTML({ ...me, uid: live.db.uid }, false) : '';
  document.getElementById('tab-player').innerHTML = `<div class="player-shell">
    <div class="player-topbar">${chip}${themeToggleHTML()}</div>
    ${body}
  </div>`;
}
// Aucun écran joueur ne mène au menu : ils scannent le QR code et restent dans le salon
function livePlayerMsg(text, retry = false) {
  livePlayerShell(`<div class="player-card-box live-msg"><p>${text}</p>${retry ? '<button type="button" class="btn-chunky small" onclick="location.reload()">Réessayer</button>' : ''}</div>`);
}

// Le code vient du QR code (?join=CODE) et la clé du salon de la partie #k=
// de la même adresse, gardée par liveBoot. Sans clé, on ne peut pas rejoindre.
async function livePlayerOpen(code) {
  liveReset('player');
  liveEnter('player');
  code = liveCleanCode(code);
  const keyB64 = code.length === 4 ? livePlayerKey(code) : null;
  if (!keyB64) { liveSetURL(''); return livePlayerMsg(LIVE_SCAN_TEXT); }
  livePlayerMsg('Connexion au salon…');
  try { live.db = await liveBackend(); }
  catch (e) { return livePlayerMsg(liveErrorText(e), true); }
  try { live.keyB64 = keyB64; live.key = await liveImportKey(keyB64); }
  catch { liveForgetPlayerKey(code); liveSetURL(''); return livePlayerMsg(LIVE_SCAN_TEXT); }
  live.code = code;
  liveSetURL('join=' + code);
  let meta = null, me = null;
  try { meta = await live.db.get(`rooms/${code}/meta`); } catch {}
  if (!meta) { liveForgetPlayerKey(code); return livePlayerMsg("Ce salon n'existe plus. " + LIVE_SCAN_TEXT); }
  try { me = await live.db.get(`rooms/${code}/players/${live.db.uid}`); } catch {}
  if (me) return livePlayerSubscribe(code);
  if (meta.status !== 'lobby') return liveRenderJoinForm('La partie a déjà commencé. Attends la suivante.');
  liveRenderJoinForm('');
}

function liveRenderJoinForm(error) {
  liveUnsubAll();
  live.players = undefined;
  livePlayerShell(`<form class="player-card-box player-form" onsubmit="liveJoinSubmit(event)">
      <div class="live-form-room">Salon <span>${liveEsc(live.code)}</span></div>
      <label for="live-name-input">Prénom</label>
      <input id="live-name-input" class="player-input" maxlength="${LIVE_NAME_MAX}" autocomplete="off" placeholder="Ton prénom">
      <p class="live-form-hint">Ton prénom seulement, sans ton nom de famille.</p>
      <p class="live-form-error" id="live-join-error"${error ? '' : ' hidden'}>${liveEsc(error)}</p>
      <button type="submit" class="btn-chunky red">Rejoindre</button>
    </form>`);
  const input = document.getElementById('live-name-input');
  if (input && matchMedia('(hover: hover)').matches) input.focus();
}

async function liveJoinSubmit(ev) {
  if (ev) ev.preventDefault();
  const errEl = document.getElementById('live-join-error');
  const fail = msg => { if (errEl) { errEl.textContent = msg; errEl.hidden = false; } };
  const code = live.code;
  const name = liveCleanName(document.getElementById('live-name-input').value);
  if (!name) return fail('Écris ton prénom.');
  const db = live.db;
  let meta = null, players = {};
  try { meta = await db.get(`rooms/${code}/meta`); players = (await db.get(`rooms/${code}/players`)) || {}; }
  catch { return fail('Connexion impossible. Réessaie.'); }
  if (!meta) return fail("Ce salon n'existe plus.");
  if (players[db.uid]) return livePlayerSubscribe(code);
  if (meta.status !== 'lobby') return fail('La partie a déjà commencé. Attends la suivante.');
  if (Object.keys(players).length >= LIVE_MAX) return fail(`Le salon est complet (${LIVE_MAX} joueurs).`);
  const taken = await Promise.all(Object.entries(players).map(([uid, p]) => liveOpenName(p.name, uid)));
  if (taken.some(n => n.toLowerCase() === name.toLowerCase())) return fail('Ce prénom est déjà pris : ajoute une initiale.');
  let sealed;
  try { sealed = await liveSealName(name, db.uid); }
  catch { return fail('Ce navigateur ne sait pas chiffrer le prénom. Essaie avec un navigateur à jour.'); }
  try { await db.update(`rooms/${code}/players/${db.uid}`, { name: sealed, alive: true, joinedAt: db.now() }); }
  catch { return fail('Impossible de rejoindre ce salon.'); }
  livePlayerSubscribe(code);
}

function livePlayerSubscribe(code) {
  const db = live.db;
  liveUnsubAll();
  Object.assign(live, { code, meta: undefined, players: undefined, mySecret: null, myProgress: {}, reveal: null });
  liveSetURL('join=' + code);
  const base = `rooms/${code}`;
  live.unsubs.push(
    db.on(`${base}/meta`, v => { const prev = live.meta; live.meta = v; livePlayerOnMeta(prev); livePlayerRender(); }),
    db.on(`${base}/players`, v => liveReceivePlayers(v, livePlayerRender)),
    db.on(`${base}/secrets/${db.uid}`, v => { live.mySecret = v; livePlayerRender(); }),
    db.on(`${base}/progress/${db.uid}`, v => { const prev = live.myProgress; live.myProgress = v || {}; livePlayerCheckSabotaged(prev); livePlayerRender(); }),
  );
}
function livePlayerOnMeta(prev) {
  const st = live.meta ? live.meta.status : null;
  const was = prev ? prev.status : null;
  if (st === 'ended' && was !== 'ended') {
    const code = live.code;
    live.db.get(`rooms/${code}/reveal`).then(v => {
      if (live.role === 'player' && live.code === code && live.meta && live.meta.status === 'ended') {
        live.reveal = v;
        livePlayerRender();
      }
    }).catch(() => {});
  }
  if (st !== 'ended' && live.reveal) live.reveal = null;
  if (st === 'playing' && was !== 'playing') { live.revealed = false; live.powerSent = false; live.shotSent = null; live.avisVu = null; live.lastMeetingAt = 0; live.meetingDismissedAt = 0; requestWakeLock(); }
  if (st !== 'playing' && was === 'playing') {
    releaseWakeLock();
    if (typeof mgClose === 'function') mgClose();
    liveHideMeetingOverlay();
    clearInterval(live.repairLoop);
    live.repairLoop = null;
    liveHideRepairOverlay();
  }
  const mt = live.meta && live.meta.meeting;
  if (st === 'playing' && mt && mt.at && mt.at !== live.lastMeetingAt) {
    live.lastMeetingAt = mt.at;
    live.meetingDismissedAt = 0;
    if (typeof mgClose === 'function') mgClose();
    livePlayMeetingSound(mt.type);
  }
  if (!mt) liveHideMeetingOverlay();
  const miss = live.meta && live.meta.sabotageMiss;
  if (miss && live.sabotageAt && miss > live.sabotageAt) {
    live.sabotageAt = 0;
    live.powerSent = false;
    liveToast(liveSabotageBusy() ? 'Un sabotage est déjà en cours.'
      : liveSabotageCount() >= SABOTAGE_MAX ? 'Les deux sabotages sont déjà utilisés.'
      : 'Sabotage impossible : aucune mission validée pour le moment.');
  }
}
// Une case effacée sans que le joueur l'ait décochée : c'est un sabotage
function livePlayerCheckSabotaged(prev) {
  if (!live.meta || live.meta.status !== 'playing' || !live.mySecret) return;
  // Page rechargée : comparer à la dernière progression vue dans cet onglet
  const avant = Object.keys(prev || {}).length ? prev : liveStored('among-us:vu:').ticks || {};
  liveStore('among-us:vu:', { ticks: live.myProgress });
  const lost = (live.mySecret.missions || []).filter(m => liveTicked(avant, m) && !liveTicked(live.myProgress, m) && live.lastUntick !== m);
  live.lastUntick = null;
  if (!lost.length) return;
  const { list, off } = liveSabotees();
  liveStore(LIVE_SABOTEES_KEY, { id: liveRepairId(), list: [...new Set([...list, ...lost])], off });
  if (!liveRepairWindow()) liveToast(`Sabotage ! Mission ${lost.map(m => 'N°' + pad2(m)).join(', ')} à refaire.`);
}

function livePlayerRender() {
  if (live.role !== 'player') return;
  const m = live.meta;
  if (m === undefined || live.players === undefined) return livePlayerMsg('Connexion au salon…');
  if (m === null) { liveUnsubAll(); liveForgetPlayerKey(live.code); return livePlayerMsg('Le salon est fermé. Merci d\'avoir joué.<br>Pour une nouvelle partie, scanne le nouveau QR\u00a0code.'); }
  const me = live.players[live.db.uid];
  if (!me) return liveRenderJoinForm('Tu ne fais plus partie de ce salon.');
  if (m.status === 'lobby') return livePlayerShell(livePlayerLobbyHTML(me));
  if (m.status === 'playing') {
    if (!live.mySecret) return livePlayerMsg('Une partie est en cours sans toi. Attends la suivante.');
    livePlayerRepairSync();
    livePlayerShell(livePlayerGameHTML(me));
    liveSyncMeetingOverlay();
    liveSyncRepair(me);
    liveSyncGhostTimer(me);
    liveSyncBuzzCdTimer(me);
    liveSyncDelayTimer();
    liveRenderShot();
    liveSyncShot();
    return;
  }
  clearInterval(live.ghostLoop); live.ghostLoop = null;
  clearInterval(live.buzzCdLoop); live.buzzCdLoop = null;
  clearInterval(live.repairLoop); live.repairLoop = null;
  clearInterval(live.delayLoop); live.delayLoop = null;
  liveHideRepairOverlay();
  liveCloseShot();
  liveHideNotice();
  liveHideMeetingOverlay();
  livePlayerShell(livePlayerEndHTML());
}

function liveBuzzCooldownMs() {
  const until = live.meta && live.meta.buzzCooldownUntil;
  if (!until) return 0;
  return Math.max(0, until - (live.db ? live.db.now() : Date.now()));
}
function liveSyncBuzzCdTimer(me) {
  clearInterval(live.buzzCdLoop);
  live.buzzCdLoop = null;
  if (!me || me.alive === false || (live.meta && live.meta.meeting)) return;
  if (liveBuzzCooldownMs() <= 0) return;
  live.buzzCdLoop = setInterval(() => {
    const ms = liveBuzzCooldownMs();
    if (ms <= 0) {
      clearInterval(live.buzzCdLoop);
      live.buzzCdLoop = null;
      livePlayerRender();
      return;
    }
    const el = document.getElementById('live-buzz-cd');
    if (el) el.textContent = liveFmtTime(ms);
  }, 500);
}

function liveGhostWaitMs(me) {
  if (!me || me.alive !== false || !me.deadAt) return 0;
  return Math.max(0, me.deadAt + LIVE_GHOST_WAIT_MS - (live.db ? live.db.now() : Date.now()));
}
function liveSyncGhostTimer(me) {
  clearInterval(live.ghostLoop);
  live.ghostLoop = null;
  if (liveGhostWaitMs(me) <= 0) return;
  live.ghostLoop = setInterval(() => {
    const cur = live.players && live.db ? live.players[live.db.uid] : null;
    const ms = liveGhostWaitMs(cur);
    if (ms <= 0) {
      clearInterval(live.ghostLoop);
      live.ghostLoop = null;
      livePlayerRender();
      return;
    }
    const el = document.getElementById('live-ghost-countdown');
    if (el) el.textContent = liveFmtTime(ms);
  }, 500);
}

function liveHideMeetingOverlay() {
  const el = document.getElementById('meeting-overlay');
  if (el) { el.classList.remove('open', 'buzz', 'report'); el.hidden = true; el.innerHTML = ''; }
}
function liveDismissMeetingOverlay() {
  if (live.meta && live.meta.meeting) live.meetingDismissedAt = live.meta.meeting.at || 1;
  liveHideMeetingOverlay();
}
function liveSyncMeetingOverlay() {
  const el = document.getElementById('meeting-overlay');
  if (!el) return;
  const mt = live.meta && live.meta.status === 'playing' ? live.meta.meeting : null;
  if (!mt || (mt.at && live.meetingDismissedAt === mt.at)) { liveHideMeetingOverlay(); return; }
  const isBuzz = mt.type === 'buzz';
  const caller = live.players && live.players[mt.by];
  const col = liveColor(caller ? caller.color : null);
  const who = caller ? liveEsc(caller.name) : 'Un joueur';
  el.hidden = false;
  el.className = `meeting-overlay open ${isBuzz ? 'buzz' : 'report'}`;
  el.innerHTML = `
    <div class="meeting-card" role="alertdialog" aria-modal="true">
      <div class="meeting-kicker">${isBuzz ? 'EMERGENCY MEETING' : 'CORPS SIGNALÉ'}</div>
      <div class="meeting-big-title">${isBuzz ? 'BUZZ !' : 'REPORT !'}</div>
      <div class="meeting-caller">
        ${crewSVGc(col.hex, 'crewmate', 6)}
        <div>
          <div class="meeting-caller-lbl">Déclenché par</div>
          <div class="meeting-caller-name">${who}</div>
        </div>
      </div>
      <button type="button" class="btn-chunky meeting-ok-btn" onclick="liveDismissMeetingOverlay()">Compris</button>
    </div>`;
}

function livePlayerLobbyHTML(me) {
  const c = liveColor(me.color);
  const n = Object.keys(live.players).length;
  return `<div class="player-card-box live-wait">
      <div class="secret-role-hero">${crewSVGc(c.hex, 'crewmate', 6)}
        <div><div class="live-wait-label">Ta couleur</div><div class="live-wait-color">${me.color != null ? c.name : 'Attribution…'}</div><div class="live-wait-name">${liveEsc(me.name)}</div></div>
      </div>
      <p class="secret-role-desc">En attente du lancement par le maître du jeu. ${n} joueur${n > 1 ? 's' : ''} dans le salon.</p>
      <button type="button" class="btn-chunky small" onclick="livePlayerQuit()">Quitter le salon</button>
    </div>`;
}

function livePlayerGameHTML(me) {
  const sec = live.mySecret;
  const role = sec.role;
  const c = liveColor(me.color);
  const dead = me.alive === false;
  const g = live.meta.game || {};
  const allies = (sec.allies || []).map(uid => {
    const p = live.players[uid];
    return p ? liveEsc(p.name) : '?';
  });
  const nouveau = sec.avis && sec.avis.type === 'sheriff' && !liveNoticeRead(sec.avis);
  // La balle est dans la carte Rôle : affichée à l'écran, elle désignerait le Sheriff
  const balle = !liveIsSheriff(sec) || dead ? '' : `<div class="shot-box" onclick="event.stopPropagation()">${liveBulletUsed()
    ? '<div class="secret-role-desc"><strong>Tu n’as plus de balle.</strong></div>'
    : live.shotSent ? '<div class="secret-role-desc"><strong>Tir envoyé…</strong></div>'
    : `<div class="secret-role-desc">Une balle. Sur un Impostor, il meurt. Sur un Crewmate, c’est toi qui meurs et il devient Sheriff.</div>
       <button type="button" class="btn-chunky small red" onclick="liveOpenShot()"${live.meta.meeting ? ' disabled' : ''}>Utiliser ma balle</button>`}</div>`;
  const secretCard = `<div class="secret-role-card${live.revealed ? ' revealed' : ''}" onclick="liveToggleSecret()" role="button" tabindex="0">
      <div class="secret-role-cover">
        <strong>Rôle</strong>
        <span class="secret-role-pill${nouveau ? ' nouveau' : ''}">${live.revealed ? 'Cacher' : nouveau ? 'Nouveau' : 'Voir'}</span>
      </div>
      <div class="secret-role-body">
        <div class="secret-role-hero">${crewSVGc(c.hex, role, 6)}<span class="secret-role-badge ${role}">${ROLE_LABEL[role]}</span>${sec.sheriff && role !== 'sheriff' ? `<span class="secret-role-badge sheriff">${ROLE_LABEL.sheriff}</span>` : ''}</div>
        ${allies.length ? `<div class="secret-allies">Complice${allies.length > 1 ? 's' : ''} : ${allies.join(', ')}</div>` : ''}
        ${balle}
      </div>
    </div>`;

  const mt = live.meta.meeting;
  const inMeeting = !!mt;
  const ghostWait = liveGhostWaitMs(me);
  const waitingGhost = dead && ghostWait > 0;
  const isGhost = dead && !waitingGhost;

  let power = '';
  if (isGhost && isImpostorRole(role) && g.imp > 1) {
    const s = live.meta.sabotages || {};
    const etat = s.by && s.by[live.db.uid] ? 'Tu as utilisé ton sabotage.'
      : liveSabotageCount() >= SABOTAGE_MAX ? 'Les deux sabotages ont été utilisés.'
      : live.powerSent ? 'Sabotage envoyé.'
      : liveSabotageBusy() ? 'Un sabotage est déjà en cours.' : '';
    power = `<div class="player-power-box">
        <div class="player-power-title">Sabotage</div>
        ${etat ? `<div class="secret-role-desc"><strong>${etat}</strong></div>`
          : `<button type="button" class="btn-chunky small red" onclick="livePlayerSabotage()"${inMeeting ? ' disabled' : ''}>Saboter</button>`}
      </div>`;
  }
  if (dead && role === 'angel') {
    const others = Object.entries(live.players)
      .filter(([uid, p]) => uid !== live.db.uid && p.alive !== false)
      .sort((a, b) => String(a[1].name).localeCompare(String(b[1].name), 'fr'));
    power = `<div class="player-power-box${waitingGhost ? ' angel-full' : ''}">
        <div class="player-power-title">Bénédiction de l'Ange</div>
        ${live.meta.angelUsed || live.powerSent ? '<div class="secret-role-desc"><strong>Bénédiction envoyée.</strong></div>'
          : `<div class="player-bless-grid">${others.map(([uid, p]) => `<button type="button" class="player-bless-btn" onclick="livePlayerBless('${uid}')">${liveEsc(p.name)}</button>`).join('')}</div>`}
      </div>`;
  }

  const missionIds = sec.missions || [];
  const faite = mi => liveTicked(live.myProgress, mi) || liveMaskedDone(mi);
  const doneCount = missionIds.filter(faite).length;
  const missions = missionIds.map(mi => {
    const done = faite(mi);
    // Le lieu n'est pas indiqué : à chacun de trouver ses défis
    const mg = typeof liveMinigameFor === 'function' ? liveMinigameFor(mi) : null;
    const stateLabel = mg ? mg.title : (done ? 'Faite' : 'À faire');
    const dis = inMeeting || liveDelayBlocks(mi, done) ? ' disabled' : '';
    const btn = mg && !done
      ? `<button type="button" class="player-mission-btn mg-play-btn" onclick="liveOpenMinigame(${mi})"${dis}>Jouer</button>`
      : `<button type="button" class="player-mission-btn" onclick="livePlayerTick(${mi})"${dis}>${done ? 'Annuler' : 'Fait'}</button>`;
    return `<div class="player-mission-card${done ? ' done' : ''}${mg ? ' is-mg' : ''}" data-mission="${mi}">
        <div class="player-mission-num">N°${pad2(mi)}</div>
        <div class="player-mission-info">
          <div class="player-mission-state">${stateLabel}</div>
        </div>
        ${btn}
      </div>`;
  }).join('');

  let meetingBar = '';
  if (mt) {
    const caller = live.players[mt.by];
    const who = caller ? liveEsc(caller.name) : 'un joueur';
    meetingBar = `<div class="player-meeting-active ${mt.type === 'buzz' ? 'buzz' : 'report'}">
      <strong>${mt.type === 'buzz' ? 'BUZZ' : 'REPORT'}</strong>
      <span>${who}</span>
    </div>`;
  } else if (!dead) {
    const tr = live.meta.trackers || {};
    const buzzLeft = ['buzz-1', 'buzz-2', 'buzz-3'].filter(k => !tr[k]).length;
    const iBuzzed = !!(live.meta.buzzBy && live.meta.buzzBy[live.db.uid]);
    const buzzCd = liveBuzzCooldownMs();
    const buzzDisabled = iBuzzed || buzzLeft <= 0 || buzzCd > 0;
    const buzzText = !iBuzzed && buzzLeft > 0 && buzzCd > 0
      ? `BUZZ · <b id="live-buzz-cd">${liveFmtTime(buzzCd)}</b>`
      : 'BUZZ';
    meetingBar = `<div class="player-meeting-bar">
      <div class="meeting-action">
        <button type="button" class="btn-chunky small player-report-btn" onclick="livePlayerMeeting('report')" aria-label="Report">${LIVE_ICON_MEGAPHONE}</button>
        <span class="meeting-action-lbl">REPORT</span>
      </div>
      <div class="meeting-action">
        <button type="button" class="btn-chunky small player-buzz-btn" onclick="livePlayerMeeting('buzz')" aria-label="Buzz"${buzzDisabled ? ' disabled' : ''}>${ICON_BUZZ}</button>
        <span class="meeting-action-lbl">${buzzText}</span>
      </div>
    </div>`;
  }

  const deadBanner = waitingGhost
    ? `<div class="player-dead-wait"><strong>Éliminé</strong><span class="dead-wait-timer">Fantôme dans <b id="live-ghost-countdown">${liveFmtTime(ghostWait)}</b></span></div>`
    : (isGhost ? '<div class="player-ghost-banner"><strong>Fantôme</strong></div>' : '');

  const cp = live.meta.crewProgress || { done: 0, target: Math.max(0, ((g.n || 0) - (g.imp || 0)) * 3) };
  const cpPct = cp.target ? Math.min(100, Math.round(cp.done / cp.target * 100)) : 0;
  const crewBar = cp.target ? `<div class="player-crew-progress">
      <div class="player-crew-head"><span>Équipage <small>· MAJ après meeting</small></span><b>${cp.done} / ${cp.target}</b></div>
      <div class="player-crew-bar"><div class="player-crew-fill" style="width:${cpPct}%"></div></div>
    </div>` : '';

  const repair = role === 'engineer' && !dead && liveRepairPhase() === 'alerte' ? liveRepairParts() : null;
  const attente = doneCount < missionIds.length ? liveDelayMs() : 0;
  const delai = attente ? `<div class="player-delay">Prochaine mission dans <b id="live-delay-count">${liveFmtTime(attente)}</b></div>` : '';

  return `${secretCard}
    ${crewBar}
    ${repair ? repair.bandeau : ''}
    ${deadBanner}
    ${power}
    ${waitingGhost ? '' : `<div class="player-missions${inMeeting ? ' meeting-locked' : ''}">${repair ? repair.cartes : ''}<div class="player-missions-head"><span>Missions</span><span>${doneCount} / ${missionIds.length}</span></div>${delai}${missions}</div>`}
    ${meetingBar}`;
}

function livePlayerEndHTML() {
  const r = live.meta.result;
  return `<div class="end-card ${liveResultClass(r)}">
      ${liveResultHTML(r)}
      ${live.reveal ? liveRevealHTML(live.reveal) : ''}
      <p class="secret-role-desc live-wait-note">En attente du maître du jeu.</p>
    </div>
    <button type="button" class="btn-chunky small" onclick="livePlayerQuit()">Quitter le salon</button>`;
}

function liveToggleSecret() {
  unlockAlarm();
  live.revealed = !live.revealed;
  const avis = live.mySecret && live.mySecret.avis;
  if (live.revealed && avis && avis.type === 'sheriff') liveMarkNotice(avis);
  livePlayerRender();
}
function livePlayerTick(m) {
  unlockAlarm();
  const me = live.players && live.db ? live.players[live.db.uid] : null;
  if (!live.meta || live.meta.status !== 'playing' || live.meta.meeting || liveGhostWaitMs(me) > 0) return;
  const faite = liveTicked(live.myProgress, m) || liveMaskedDone(m);
  if (liveDelayBlocks(m, faite)) return;
  if (faite) liveCancelDelay(m); else liveStartDelay(m);   // avant d'écrire : la base répond aussitôt
  if (liveMissionMasked(m)) { liveSetMasked(m, !faite); return livePlayerRender(); }
  const path = `rooms/${live.code}/progress/${live.db.uid}/m${m}`;
  if (liveTicked(live.myProgress, m)) { live.lastUntick = m; live.db.remove(path).catch(() => {}); }
  else live.db.set(path, true).catch(() => {});
}
async function livePlayerMeeting(type) {
  unlockAlarm();
  if (!live.meta || live.meta.status !== 'playing' || live.meta.meeting) return;
  const isBuzz = type === 'buzz';
  if (isBuzz && liveBuzzCooldownMs() > 0) return;
  const ok = await appDialog({
    title: isBuzz ? 'Déclencher un BUZZ ?' : 'Déclencher un REPORT ?',
    message: '',
    accent: isBuzz ? 'red' : 'orange',
    okLabel: isBuzz ? 'BUZZ' : 'REPORT',
    cancelLabel: 'Annuler',
  });
  if (!ok || !live.meta || live.meta.status !== 'playing' || live.meta.meeting) return;
  try {
    await live.db.set(`rooms/${live.code}/actions/meeting`, { type, by: live.db.uid, at: live.db.now() });
  } catch {
    liveToast(isBuzz ? 'Buzz impossible.' : 'Meeting déjà en cours.');
  }
}
// Une de mes missions (et non une réparation de l'Ingénieur)
const liveMyMission = m => ((live.mySecret || {}).missions || []).includes(m);
function liveOpenMinigame(m) {
  const me = live.players && live.db ? live.players[live.db.uid] : null;
  if (!live.meta || live.meta.status !== 'playing' || live.meta.meeting || liveGhostWaitMs(me) > 0 || typeof mgOpen !== 'function') return;
  if (liveMyMission(m) && liveDelayMs() > 0) return;
  mgOpen(m, () => liveCompleteMinigame(m));
}
function liveCompleteMinigame(m) {
  const me = live.players && live.db ? live.players[live.db.uid] : null;
  if (!live.meta || live.meta.status !== 'playing' || live.meta.meeting || liveGhostWaitMs(me) > 0) return;
  const mienne = liveMyMission(m);
  if (mienne) liveStartDelay(m);
  if (liveMissionMasked(m)) {
    liveSetMasked(m, true);
    liveToast(`Mission N°${pad2(m)} validée !`);
    return livePlayerRender();
  }
  live.db.set(`rooms/${live.code}/progress/${live.db.uid}/m${m}`, true).catch(() => {});
  liveToast(`Mission N°${pad2(m)} ${mienne ? 'validée' : 'réparée'} !`);
}
async function livePlayerSabotage() {
  if (!live.meta || live.meta.status !== 'playing' || live.meta.meeting) return;
  const ok = await appDialog({ title: 'Saboter ?', message: '', accent: 'red', okLabel: 'Saboter', cancelLabel: 'Annuler' });
  if (!ok || live.meta.meeting) return;
  live.sabotageAt = live.db.now();
  try {
    await live.db.set(`rooms/${live.code}/actions/sabotage`, { by: live.db.uid, at: live.sabotageAt });
    live.powerSent = true;
  } catch { live.sabotageAt = 0; liveToast('Sabotage impossible pour le moment.'); }
  livePlayerRender();
}
async function livePlayerBless(uid) {
  const p = live.players[uid];
  const ok = await appDialog({ title: `Bénir ${p ? p.name : 'ce joueur'} ?`, message: '', accent: 'purple', okLabel: 'Bénir', cancelLabel: 'Annuler' });
  if (!ok) return;
  try {
    await live.db.set(`rooms/${live.code}/actions/angelBlessing`, { by: live.db.uid, target: uid, at: live.db.now() });
    live.powerSent = true;
  } catch { liveToast('Bénédiction déjà utilisée.'); }
  livePlayerRender();
}
async function livePlayerQuit() {
  const ok = await appDialog({ title: 'Quitter le salon ?', message: 'Ton prénom est retiré du salon.', accent: 'red', okLabel: 'Quitter', cancelLabel: 'Annuler' });
  if (!ok) return;
  const path = `rooms/${live.code}/players/${live.db.uid}`;
  liveUnsubAll();
  liveForgetPlayerKey(live.code);
  try { await live.db.remove(path); } catch {}
  liveReset('player');
  releaseWakeLock();
  livePlayerMsg('Tu as quitté le salon.<br>Pour revenir, scanne à nouveau le QR\u00a0code.');
}

// ═══════════════════════════════════════════════════
// DÉMARRAGE : ?join=CODE#k=CLÉ (téléphone) ou ?salon=CODE (tablette rechargée)
// ═══════════════════════════════════════════════════
(function liveBoot() {
  if (IS_PRINT_FRAME || (typeof IS_DEV_FRAME !== 'undefined' && IS_DEV_FRAME)) return;
  let join = URL_PARAMS.get('join');
  const salon = URL_PARAMS.get('salon');
  // La clé du salon est gardée pour cet onglet, puis retirée de l'adresse
  const hk = /^#k=([A-Za-z0-9_-]{22})$/.exec(location.hash);
  if (hk) {
    if (join && liveCleanCode(join).length === 4) { try { sessionStorage.setItem(LIVE_PLAYER_KEY + liveCleanCode(join), hk[1]); } catch {} }
    try { history.replaceState(null, '', location.pathname + location.search); } catch {}
  }
  if (join === null) { try { join = sessionStorage.getItem(LIVE_JOINED_KEY); } catch {} }
  if (join !== null) livePlayerOpen(join);
  else if (salon) liveHostResume(String(salon).toUpperCase());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && live.meta && live.meta.status === 'playing') requestWakeLock();
  });
})();
