// ═══════════════════════════════════════════════════
// DATA
// ═══════════════════════════════════════════════════
// 16 players: 11 crewmates, 1 sheriff, 1 engineer, 3 impostors
// Missions are distributed so each is covered ~3 times across all players
// 16 missions total

// Les missions de chaque carte sont dans MISSIONS_BY_MODE (une table par mode).
const crewmatesData = [
  { color: { name: 'Violet',     hex: '#9B59B6' } },
  { color: { name: 'Jaune',      hex: '#F1C40F' } },
  { color: { name: 'Cyan',       hex: '#1ABC9C' } },
  { color: { name: 'Noir',       hex: '#555566' } },
  { color: { name: 'Gris',       hex: '#95A5A6' } },
  { color: { name: 'Bleu',       hex: '#2980B9' } },
  { color: { name: 'Marron',     hex: '#A04000' } },
  { color: { name: 'Lilas',      hex: '#AF7AC5' } },
  { color: { name: 'Saumon',     hex: '#FA8072' } },
  { color: { name: 'Vert foncé', hex: '#1a6b3a' } },
  { color: { name: 'Bleu nuit',  hex: '#1a3a6b' } },
];

const impostorsData = [
  { color: { name: 'Bordeaux', hex: '#8B1A1A' } },
  { color: { name: 'Cramoisi', hex: '#B22222' } },
  { color: { name: 'Écarlate', hex: '#CC1100' } },
];

const sheriffData  = { color: { name: 'Caramel', hex: '#C68642' } };
const engineerData = { color: { name: 'Acier',   hex: '#4A90D9' } };

// Ange gardien (option a 16 joueurs, regles fixees avec Fabrice le 2026-11-03) :
// il remplace la carte du Crewmate Gris et garde ses missions, mais il est Blanc.
// En mourant, il benit un joueur, protege au prochain vote (une fois par partie).
const angelData = { color: { name: 'Blanc', hex: '#F4F6FB' } };
const ANGEL_REPLACES = 4;   // rang du Crewmate Gris dans crewmatesData
const ANGEL_MODE = 16;

// Vampire (option a 16 joueurs) : il remplace la carte de l'Impostor Ecarlate
// et garde ses missions, en couleur Pourpre. Peut eliminer jusqu'a 2 joueurs
// entre chaque meeting (contre 1 pour un Impostor classique).
const vampireData = { color: { name: 'Pourpre', hex: '#7E1E54' } };
const VAMPIRE_REPLACES = 2;   // rang d'Ecarlate dans impostorsData
const VAMPIRE_MODE = 16;
const isImpostorRole = type => type === 'impostor' || type === 'vampire';

// Missions de chaque carte, par mode, dans l'ordre de distribution des cartes :
// Crewmates, puis Impostors, puis Sheriff, puis Ingenieur (cf. populateGrids).
// Tables calculees le 2026-11-03 (avec Fabrice) pour respecter, dans chaque mode :
//   - 3 missions differentes par carte, chaque mission sur exactement 3 cartes ;
//   - aucune mission commune entre deux Impostors (sinon ils se devinent) ;
//   - au moins une mission a l'etage et une au RDC par carte ;
//   - jamais deux missions de la meme salle sur une carte ;
//   - deux cartes n'ont jamais plus d'une mission en commun.
const MISSIONS_BY_MODE = {
  8: [
    [3, 7, 8], [1, 4, 5], [2, 3, 4], [5, 6, 8], [2, 5, 7], [1, 3, 6], [4, 6, 7],   // Crewmates
    [1, 2, 8],                                                                    // Impostor
  ],
  12: [
    [2, 3, 7], [6, 10, 11], [2, 5, 8], [1, 4, 9], [4, 6, 7], [1, 3, 8], [5, 11, 12], [9, 10, 12], [6, 8, 9], // Crewmates
    [1, 2, 12], [5, 7, 10],                                                       // Impostors
    [3, 4, 11],                                                                   // Sheriff
  ],
  16: [
    [8, 13, 14], [2, 15, 16], [9, 10, 15], [1, 3, 6], [5, 6, 7], [2, 4, 5], [12, 13, 16], [7, 10, 11],
    [2, 3, 12], [1, 4, 14], [5, 8, 11],                                           // Crewmates
    [9, 11, 12], [1, 7, 8], [3, 10, 16],                                          // Impostors
    [6, 14, 15],                                                                  // Sheriff
    [4, 9, 13],                                                                   // Ingenieur
  ],
};

// Couleur assombrie (ombre des personnages)
function darken(hex, amount) {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHex(
    Math.max(0, Math.floor(r * (1 - amount))),
    Math.max(0, Math.floor(g * (1 - amount))),
    Math.max(0, Math.floor(b * (1 - amount)))
  );
}
function hexToRgb(hex) {
  hex = hex.replace('#', '');
  return [parseInt(hex.substr(0,2),16), parseInt(hex.substr(2,2),16), parseInt(hex.substr(4,2),16)];
}
function rgbToHex(r, g, b) {
  return '#' + [r,g,b].map(x => x.toString(16).padStart(2,'0')).join('');
}

// ═══════════════════════════════════════════════════
// STYLE DES VISUELS : « Reunion d'urgence » (dessin anime), a l'ecran et a l'impression
// ═══════════════════════════════════════════════════
// L'ecran utilise theme-c.css. Les impressions s'affichent dans un apercu :
// cette meme page chargee dans une iframe avec ?apercu=<sous-onglet>&mode=<n>,
// qui n'active que print-c.css. L'apercu imprime exactement ce qu'il montre, et
// rien d'autre. (Le style neon d'origine a ete retire le 2026-11-03.)
const URL_PARAMS = new URLSearchParams(location.search);
const IS_PRINT_FRAME = URL_PARAMS.has('apercu');
const IS_DEV_FRAME = URL_PARAMS.has('dev');
const INK = '#141a26';
const pad2 = n => String(n).padStart(2, '0');

// Personnage du style C : a plat, contour epais (silhouette du jeu).
// role = crewmate | impostor (sans accessoire) | vampire | sheriff | engineer | angel
// Pas de clipPath : le livret recopie les cartes, et un clipPath recopie
// pointerait vers l'original masque (l'ombre debordait alors en rectangle).
function crewSVGc(hex, role = 'crewmate', stroke = 5) {
  const shade = darken(hex, 0.28);
  const body = 'M22 44 C22 22 36 12 51 12 C66 12 80 22 80 44 L80 108 C80 113 77 116 72 116 L62 116 C58 116 56 113 56 109 L56 104 L46 104 L46 109 C46 113 44 116 40 116 L30 116 C25 116 22 113 22 108 Z';
  // Ombre du bas du corps : meme contour que le corps sous une courbe
  const lower = 'M22 80 C34 94 58 98 80 90 L80 108 C80 113 77 116 72 116 L62 116 C58 116 56 113 56 109 L56 104 L46 104 L46 109 C46 113 44 116 40 116 L30 116 C25 116 22 113 22 108 Z';
  let viewBox = '0 0 100 124', behind = '', front = '';
  if (role === 'sheriff') {
    viewBox = '0 -14 104 140';
    front = `
      <ellipse cx="51" cy="15" rx="36" ry="6.5" fill="#8a4b1f" stroke="${INK}" stroke-width="4"/>
      <path d="M32 14 C31 -1 40 -5 51 1 C62 -5 71 -1 70 14 Z" fill="#a85c25" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
      <rect x="33" y="8" width="36" height="5" fill="#3b1d08"/>
      <path d="M51 70 l3.5 7 7.5 1 -5.5 5 1.5 7.5 -7 -3.5 -7 3.5 1.5 -7.5 -5.5 -5 7.5 -1 Z" fill="#ffd84d" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>`;
  } else if (role === 'engineer') {
    viewBox = '0 -14 104 140';
    front = `
      <path d="M25 20 C25 -1 77 -1 77 20 Z" fill="#ffc21a" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
      <rect x="18" y="17" width="66" height="8" rx="4" fill="#ffb000" stroke="${INK}" stroke-width="4"/>
      <rect x="46" y="1" width="10" height="17" rx="4" fill="#ffd95a" stroke="${INK}" stroke-width="3"/>
      <rect x="22" y="78" width="58" height="8" fill="#5c3a1a" stroke="${INK}" stroke-width="3"/>`;
  } else if (role === 'angel') {
    viewBox = '-24 -12 128 138';
    behind = `
      <path d="M26 42 C16 22 -6 16 -20 28 C-13 32 -13 37 -18 41 C-9 44 -9 49 -14 54 C-5 57 -5 62 -9 67 C2 70 14 72 26 72 Z" fill="#fff" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>
      <path d="M-11 37 C0 37 10 40 18 46 M-7 50 C3 50 11 53 18 57 M-3 62 C5 62 12 64 18 66" fill="none" stroke="#c9d3e0" stroke-width="3" stroke-linecap="round"/>`;
    front = `
      <ellipse cx="51" cy="1" rx="21" ry="6" fill="none" stroke="${INK}" stroke-width="10"/>
      <ellipse cx="51" cy="1" rx="21" ry="6" fill="none" stroke="#ffd84d" stroke-width="5"/>`;
  } else if (role === 'vampire') {
    viewBox = '-16 -12 132 138';
    behind = `
      <path d="M-4 -4 L26 18 L51 10 L76 18 L106 -4 L108 108 Q94 98 80 112 Q66 100 51 112 Q36 100 22 112 Q8 98 -8 108 Z" fill="#23192d" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>
      <path d="M2 5 L28 24 L51 16 L74 24 L100 5 L94 46 L8 46 Z" fill="#c92144" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`;
    front = `
      <path d="M26 59 L51 69 L76 59" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M51 69 L37 62 L37 76 Z M51 69 L65 62 L65 76 Z" fill="#c92144" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
      <circle cx="51" cy="69" r="5" fill="#ffd84d" stroke="${INK}" stroke-width="2.8"/>`;
  }
  return `<svg viewBox="${viewBox}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    ${behind}
    <path d="M24 50 L15 50 C10.5 50 8 53 8 58 L8 88 C8 93 10.5 96 15 96 L24 96 Z" fill="${shade}" stroke="${INK}" stroke-width="${stroke}" stroke-linejoin="round"/>
    <path d="${body}" fill="${hex}"/>
    <path d="${lower}" fill="${shade}"/>
    <path d="${body}" fill="none" stroke="${INK}" stroke-width="${stroke}" stroke-linejoin="round"/>
    <rect x="44" y="25" width="44" height="25" rx="12.5" fill="#98d3e6" stroke="${INK}" stroke-width="${stroke}"/>
    <rect x="47" y="38" width="38" height="9" rx="4.5" fill="#5b9fb8"/>
    <rect x="62" y="29.5" width="15" height="6" rx="3" fill="#fff" opacity=".92"/>
    ${front}
  </svg>`;
}

// ═══════════════════════════════════════════════════
// BUILD CARDS
// ═══════════════════════════════════════════════════
const ROLE_LABEL = { crewmate: 'CREWMATE', impostor: 'IMPOSTOR', vampire: 'VAMPIRE', sheriff: 'SHERIFF', engineer: 'INGÉNIEUR', angel: 'ANGE GARDIEN' };

// Explication courte affichee au dos de la carte (apparait au flip).
// Formulee a la 3e personne, sans pronom personnel.
function getRoleExplanation(type) {
  switch (type) {
    case 'crewmate':
      return `Doit terminer toutes les <strong>missions</strong> dans le temps imparti, ou démasquer tous les Impostors.`;
    case 'impostor':
      return `Doit <strong>éliminer</strong> tous les joueurs sans se faire repérer en touchant leur épaule (<strong>1 kill max</strong> entre chaque meeting). Gagne aussi si le minuteur arrive à zéro. Peut cocher ses missions au bluff sur la tablette (non comptabilisé).`;
    case 'vampire':
      return `Impostor spécial (option 16 j). Peut éliminer jusqu'à <strong>2 joueurs</strong> entre chaque meeting, contre 1 pour un Impostor classique. Peut cocher ses missions au bluff sur la tablette (non comptabilisé).`;
    case 'sheriff':
      return `Possède un <strong>fusil avec une seule balle</strong>. Au moindre soupçon il peut l'utiliser.`;
    case 'engineer':
      return `Peut <strong>réparer</strong> une pièce sabotée et <strong>valider une mission</strong> à la place d'un Crewmate mort.`;
    case 'angel':
      return `Crewmate. En mourant, <strong>bénit un joueur</strong> : il sera protégé au prochain vote.`;
    default:
      return '';
  }
}

// Sans missions : carte « vitrine » de l'onglet Cartes, le personnage seul (ni nom
// de couleur ni missions). Les joueurs voient l'ecran : elle ne devoile rien.
function buildCard(type, colorObj, missions, mode) {
  const label = ROLE_LABEL[type];
  const vitrine = !missions;
  const explain = `
      <div class="card-face card-explain">
        <div class="card-explain-title">${label}</div>
        <div class="card-explain-text">${getRoleExplanation(type)}</div>
      </div>`;

  // Style C : bandeau du role, personnage, couleur et missions (rouge = etage, bleu = RDC)
  const numsHTML = vitrine ? '' : missions.map(m => `<span class="mission-num ${MISSION_FLOOR_BY_ID[m]}">${pad2(m)}</span>`).join('');
  return `<div class="card ${type} style-c${vitrine ? ' vitrine' : ''}">
    <div class="card-inner">
      <div class="card-face card-front">
        <div class="card-band">${label}</div>
        <div class="card-art">${crewSVGc(colorObj.hex, type)}</div>
        ${vitrine ? '' : `<div class="card-foot">
          <div class="card-name"><i style="background:${colorObj.hex}"></i>${colorObj.name}</div>
          <div class="card-lbl"><span>Missions</span>${mode ? `<span class="card-mode-tag">${mode}</span>` : ''}</div>
          <div class="missions-nums">${numsHTML}</div>
        </div>`}
      </div>${explain}
    </div>
  </div>`;
}

// Jeu de cartes d'un mode, dans l'ordre de distribution (cf. MISSIONS_BY_MODE).
// A 16 joueurs, les cartes Ange gardien (17e, remplace Gris) et Vampire (18e,
// remplace Ecarlate) s'ajoutent avec exactement les missions de la carte remplacee.
function getCardSet(mode) {
  const cfg = getModeConfig(mode);
  const T = MISSIONS_BY_MODE[mode];
  const out = [];
  let g = 0;
  crewmatesData.slice(0, cfg.crew).forEach(c => out.push({ type: 'crewmate', color: c.color, missions: T[g++] }));
  impostorsData.slice(0, cfg.imp).forEach(c => out.push({ type: 'impostor', color: c.color, missions: T[g++] }));
  if (cfg.sheriff)  out.push({ type: 'sheriff',  color: sheriffData.color,  missions: T[g++] });
  if (cfg.engineer) out.push({ type: 'engineer', color: engineerData.color, missions: T[g++] });
  if (mode === ANGEL_MODE)   out.push({ type: 'angel',   color: angelData.color,   missions: T[ANGEL_REPLACES] });
  if (mode === VAMPIRE_MODE) out.push({ type: 'vampire', color: vampireData.color, missions: T[cfg.crew + VAMPIRE_REPLACES] });
  return out;
}

// ═══════════════════════════════════════════════════
// POPULATE GRIDS
// ═══════════════════════════════════════════════════
function populateGrids() {
  // Onglet Cartes : une carte par role, sans missions, avec le nombre de cartes du
  // role (choix de Fabrice). Impostor en rouge, Crewmate d'une couleur au hasard,
  // les autres dans leur couleur. Le detail est dans le livret (« Qui a quoi »).
  const look = {
    crewmate: crewmatesData.filter(c => !['Noir', 'Bleu nuit'].includes(c.color.name))[Math.floor(Math.random() * (crewmatesData.length - 2))].color,
    impostor: impostorsData.find(c => c.color.name === 'Écarlate').color,
    vampire:  vampireData.color,
    sheriff:  sheriffData.color,
    engineer: engineerData.color,
    angel:    angelData.color,
  };
  document.getElementById('all-grid').innerHTML = rolesOf(getCurrentMode()).map(r => `<div class="role-slot">${buildCard(r.type, look[r.type])}
    <div class="role-count">${r.type === 'angel' || r.type === 'vampire' ? 'Option' : '× ' + r.n}</div></div>`).join('');
  fitCardsGrid();
}

// Roles d'un mode, dans l'ordre de l'onglet Cartes, avec leur nombre de cartes
const ROLE_ORDER = ['crewmate', 'impostor', 'vampire', 'sheriff', 'engineer', 'angel'];
function rolesOf(mode) {
  const cards = getCardSet(mode);
  return ROLE_ORDER.map(type => ({ type, n: cards.filter(c => c.type === type).length })).filter(r => r.n);
}

// Presentation des cartes sans defilement (demande de Fabrice) : on essaie chaque
// nombre de colonnes et on garde la plus grande taille de carte qui tient sous le
// titre. Meme taille dans les trois modes (a 8 joueurs, elles etaient enormes) :
// elle est calculee pour le mode qui a le plus de roles (16 joueurs, 5 cartes),
// puis les cartes sont centrees dans la place libre.
const CARD_RATIO = 60 / 88;
const CARD_MAX_W = 400;
function fitCardsGrid() {
  const sect = document.getElementById('tab-all');
  const grid = document.getElementById('all-grid');
  if (IS_PRINT_FRAME || !sect || !grid || !sect.classList.contains('active')) return;
  const n = Math.max(...MODE_NUMBERS.map(m => rolesOf(m).length));
  if (!grid.children.length) return;
  grid.style.paddingTop = '0px';
  const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
  const width = grid.clientWidth;
  // Sous chaque carte : le nombre de cartes du role
  const label = grid.querySelector('.role-count');
  const extra = label ? label.offsetHeight + parseFloat(getComputedStyle(label).marginTop) : 0;
  // 6 px : l'ombre sous la derniere rangee de cartes
  const height = window.innerHeight - grid.getBoundingClientRect().top
    - parseFloat(getComputedStyle(sect).paddingBottom) - 6;
  let best = 0;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    best = Math.max(best, Math.min((width - gap * (cols - 1)) / cols, ((height - gap * (rows - 1)) / rows - extra) * CARD_RATIO, CARD_MAX_W));
  }
  grid.style.setProperty('--card-w', Math.floor(best) + 'px');
  // Centrage vertical : la moitie de la place libre au-dessus des cartes. Un
  // padding et non une marge, qui fusionnerait avec celle de la phrase au-dessus.
  grid.style.paddingTop = Math.max(0, Math.floor((height - grid.offsetHeight) / 2)) + 'px';
}

// Dos de carte : personnage gris dans un medaillon (le fond raye est porte par la page)
function backCardHTML() {
  return `<div class="card-back style-c">
    <div class="back-medal">${crewSVGc('#d5dde6')}</div>
    <div class="back-title">AMONG US</div>
    <div class="back-sub">SHHHHHH</div>
  </div>`;
}

// ═══════════════════════════════════════════════════
// IMPRESSION RECTO/VERSO — pages alternées pour duplex
// ═══════════════════════════════════════════════════
function buildPrintPages() {
  const container = document.getElementById('print-pages-container');
  if (!container) return;

  // Cartes (recto) du mode courant, Ange gardien et Vampire compris a 16 joueurs
  const mode = getCurrentMode();
  const allCards = getCardSet(mode).map(c => buildCard(c.type, c.color, c.missions, mode));

  const PER_PAGE = 9;
  let html = '';
  let pageNum = 1;

  for (let i = 0; i < allCards.length; i += PER_PAGE) {
    const chunk = allCards.slice(i, i + PER_PAGE);
    // Le verso est toujours rempli (9 dos par page) meme si la derniere page recto
    // n'a que 7 cartes — pour que les bonhommes + SHHHHHH soient presents partout
    const backsForChunk = Array.from({ length: PER_PAGE }, backCardHTML).join('');

    // Recto
    html += `
      <div class="print-page recto">
        <div class="print-page-label">RECTO — PAGE ${pageNum} (${chunk.length} cartes)</div>
        <div class="print-grid">${chunk.join('')}</div>
      </div>
    `;
    pageNum++;

    // Verso (toujours 9 dos pour un fond uniforme et des bonhommes partout)
    html += `
      <div class="print-page verso">
        <div class="print-page-label">VERSO — PAGE ${pageNum} (${PER_PAGE} dos)</div>
        <div class="print-grid">${backsForChunk}</div>
      </div>
    `;
    pageNum++;
  }

  container.innerHTML = html;
}

// ═══════════════════════════════════════════════════
// FICHE QUESTS — construction des lignes
// ═══════════════════════════════════════════════════
// Etage de chaque salle (verifie avec Fabrice le 2026-11-02). C'est la
// SOURCE DE VERITE : la couleur des defis (rouge = etage, bleu = RDC) en
// est derivee, une salle ne peut donc plus etre aux deux etages a la fois.
const ROOM_FLOOR = {
  "Salle de danse":      "etage",
  "Couloir du Haut":     "etage",
  "Salle des 3 marches": "etage",
  "Salle Hublot":        "etage",
  "Couloir du Bas":      "rdc",
  "Grande Salle":        "rdc",
  "Cuisine":             "rdc",
  "Info Jeunes":         "rdc",
  "Salle d'attente":     "rdc",
};

// Emplacement physique de chaque mission. Numeros impairs a l'etage, pairs au
// RDC : chaque mode se joue sur les deux niveaux, 4 + 4 a 8 joueurs, 6 + 6 a 12,
// 8 + 8 a 16 (demande de Fabrice : 8 defis par etage).
const MISSIONS_DATA = [
  { id:1,  room:"Salle de danse"      },
  { id:2,  room:"Couloir du Bas"      },
  { id:3,  room:"Couloir du Haut"     },
  { id:4,  room:"Grande Salle"        },
  { id:5,  room:"Salle des 3 marches" },
  { id:6,  room:"Cuisine"             },
  { id:7,  room:"Salle Hublot"        },
  { id:8,  room:"Info Jeunes"         },
  { id:9,  room:"Couloir du Haut"     },
  { id:10, room:"Salle d'attente"     },
  { id:11, room:"Salle de danse"      },
  { id:12, room:"Grande Salle"        },
  { id:13, room:"Salle Hublot"        },
  { id:14, room:"Salle d'attente"     },
  { id:15, room:"Salle des 3 marches" },
  { id:16, room:"Cuisine"             },
];

// Etat persiste des cases cochees de la fiche quests, indexe par mode.
// Une case = `${mode}|${missionId}|${idx}` ou idx 0..2 = joueur.
const QUEST_PROGRESS_KEY = 'among-us:quest-progress:v1';
function loadQuestProgress() {
  try { return JSON.parse(localStorage.getItem(QUEST_PROGRESS_KEY) || '{}'); }
  catch { return {}; }
}
function saveQuestProgress(state) {
  localStorage.setItem(QUEST_PROGRESS_KEY, JSON.stringify(state));
}
function questCheckKey(mode, missionId, idx) {
  return `${mode}|${missionId}|${idx}`;
}

// Roster + etat des joueurs vivants/morts en partie, indexe par mode.
// Clef = `${mode}|${rosterId}`. rosterId = identifiant stable de chaque
// personnage (crewmate-i, impostor-i, sheriff, engineer).
const PLAYERS_STATE_KEY = 'among-us:players:v1';
function loadPlayersState() {
  try { return JSON.parse(localStorage.getItem(PLAYERS_STATE_KEY) || '{}'); }
  catch { return {}; }
}
function savePlayersState(state) {
  localStorage.setItem(PLAYERS_STATE_KEY, JSON.stringify(state));
}
function playerKey(mode, id) { return `${mode}|${id}`; }

// Options 16 joueurs de la partie en cours (cases cochees au lancement) :
// Ange gardien (remplace Gris) et Vampire (remplace Ecarlate).
const ANGEL_KEY = 'among-us:angel:v1';
function isAngelGame() {
  if (IS_PRINT_FRAME || getCurrentMode() !== ANGEL_MODE) return false;
  try { return localStorage.getItem(ANGEL_KEY) === '1'; } catch { return false; }
}
const VAMPIRE_KEY = 'among-us:vampire:v1';
function isVampireGame() {
  if (IS_PRINT_FRAME || getCurrentMode() !== VAMPIRE_MODE) return false;
  try { return localStorage.getItem(VAMPIRE_KEY) === '1'; } catch { return false; }
}

// Liste ordonnee des personnages du mode courant (couleur + role + id).
// Ange remplace Crewmate Gris (crewmate-4), Vampire remplace Impostor Ecarlate (impostor-2).
function getCurrentRoster() {
  const cfg = getModeConfig(getCurrentMode());
  const angel = isAngelGame();
  const vampire = isVampireGame();
  const r = [];
  crewmatesData.slice(0, cfg.crew).forEach((c, i) => r.push(angel && i === ANGEL_REPLACES
    ? { id: `crewmate-${i}`, color: angelData.color, type: 'angel' }
    : { id: `crewmate-${i}`, color: c.color, type: 'crewmate' }));
  impostorsData.slice(0, cfg.imp).forEach((c, i) => r.push(vampire && i === VAMPIRE_REPLACES
    ? { id: `impostor-${i}`, color: vampireData.color, type: 'vampire' }
    : { id: `impostor-${i}`, color: c.color, type: 'impostor' }));
  if (cfg.sheriff) r.push({ id: 'sheriff', color: sheriffData.color, type: 'sheriff' });
  if (cfg.engineer) r.push({ id: 'engineer', color: engineerData.color, type: 'engineer' });
  return r;
}

// Icones des outils de partie (meme trait que les personnages)
const ICON_BUZZ = `<svg class="tool-icon" viewBox="0 0 62 50" aria-hidden="true"><rect x="4" y="30" width="54" height="16" rx="5" fill="#8fa3bf" stroke="${INK}" stroke-width="4"/><path d="M11 31 C11 8 51 8 51 31 Z" fill="#ff4d5e" stroke="${INK}" stroke-width="4"/><path d="M20 21 C23 16 28 15 33 15" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none"/></svg>`;
const ICON_BULLET = `<svg class="tool-icon" viewBox="0 0 30 46" aria-hidden="true"><path d="M15 3 C23 10 25 18 25 24 L25 42 L5 42 L5 24 C5 18 7 10 15 3 Z" fill="#ffd84d" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><rect x="5" y="32" width="20" height="10" fill="#e0a92b" stroke="${INK}" stroke-width="4"/></svg>`;
const ICON_HALO = `<svg class="tool-icon" viewBox="0 0 60 30" aria-hidden="true"><ellipse cx="30" cy="15" rx="24" ry="9" fill="none" stroke="${INK}" stroke-width="11"/><ellipse cx="30" cy="15" rx="24" ry="9" fill="none" stroke="#ffd84d" stroke-width="5"/></svg>`;

// Outils de partie : BUZZ, balle du Sheriff (s'il y en a un), benediction de
// l'Ange (option), SABOTAGE. Chaque rond se coche au clic (cf. initTrackers).
function getTrackersHTML(mode) {
  const cfg = getModeConfig(mode);
  const sabotage = getSabotageForMode(mode);
  const circles = keys => `<div class="tracker-circles">${keys.map(k => `<div class="tracker-circle" data-tracker="${k}"></div>`).join('')}</div>`;
  const tool = (cls, icon, title, body) =>
    `<div class="tracker-card ${cls}">${icon}<div class="tracker-body"><div class="tracker-title">${title}</div>${body}</div></div>`;
  const restants = SABOTAGE_MAX - sabotage.n;
  const effacees = sabotage.missions.length
    ? `<span class="sabotage-used-missions">${sabotage.missions.map(n => `<span class="sabotage-mission-pill">N°${pad2(n)}</span>`).join('')}</span>` : '';
  const sabotageHTML = restants <= 0
    ? `<div class="tracker-card sabotage-card used">
        <div class="tracker-body">
          <div class="tracker-title">Sabotages utilisés</div>
          ${effacees}
        </div>
      </div>`
    : `<button type="button" class="tracker-card sabotage-card" onclick="triggerSabotage()">
        <span class="tracker-body"><span class="tracker-title">Sabotage</span><span class="tracker-sub">Déclencher · ${restants} restant${restants > 1 ? 's' : ''}</span>${effacees}</span>
      </button>`;
  return `
    <div class="tracker-row">
      ${tool('tool-buzz', ICON_BUZZ, 'Buzz', circles(['buzz-1', 'buzz-2', 'buzz-3']))}
      ${cfg.sheriff ? tool('tool-sheriff', ICON_BULLET, 'Balle du Sheriff', circles(['sheriff'])) : ''}
      ${isAngelGame() ? tool('tool-angel', ICON_HALO, "Bénédiction de l'Ange", circles(['angel'])) : ''}
      ${cfg.imp > 1 ? sabotageHTML : ''}
    </div>
  `;
}

// Pouls d'un joueur : un battement (decale d'un joueur a l'autre), ligne plate s'il est elimine
function pulseSVG(dead, i) {
  if (dead) return '<svg class="pulse flat" viewBox="0 0 58 26" aria-hidden="true"><path d="M2 13 H56"/></svg>';
  const x = 14 + (i * 7) % 18;
  return `<svg class="pulse" viewBox="0 0 58 26" aria-hidden="true"><path d="M2 14 H${x} L${x + 4} 14 L${x + 8} 3 L${x + 13} 23 L${x + 17} 9 L${x + 20} 14 H56"/></svg>`;
}

// Panneau « Equipage » : un encart par joueur (personnage, nom, pouls).
// Les roles speciaux uniques (Sheriff, Ingenieur, Ange gardien) affichent
// directement leur nom et leur accessoire (chapeau, casque, ailes/aureole) pour
// eviter toute confusion de couleur (ex. Acier / Bleu). Crewmates et Impostors
// gardent uniquement leur couleur et un personnage neutre.
const SPECIAL_PLAYER_LABEL = {
  sheriff:  'Sheriff',
  engineer: 'Ingénieur',
  angel:    'Ange gardien',
  vampire:  'Vampire',
};
function renderPlayersPanel() {
  const mode = getCurrentMode();
  const state = loadPlayersState();
  const roster = getCurrentRoster()
    .map(p => ({
      ...p,
      label: SPECIAL_PLAYER_LABEL[p.type] || p.color.name,
      spriteRole: SPECIAL_PLAYER_LABEL[p.type] ? p.type : 'crewmate',
    }))
    .sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  const total = roster.length;
  const alive = roster.filter(p => !state[playerKey(mode, p.id)]).length;
  const slots = roster.map((p, i) => {
    const dead = !!state[playerKey(mode, p.id)];
    return `<button type="button"
        class="player-card${dead ? ' dead' : ''}"
        onclick="togglePlayer('${p.id}')"
        aria-label="${p.label}${dead ? ', éliminé' : ', toucher pour éliminer'}">
      <span class="player-card-svg">${crewSVGc(p.color.hex, p.spriteRole, 6)}</span>
      <span class="player-card-text">
        <span class="player-card-name">${p.label}</span>
        ${dead ? '<span class="player-card-state">Éliminé</span>' : ''}
      </span>
      ${pulseSVG(dead, i)}
    </button>`;
  }).join('');
  return `
    <div class="players-panel">
      <div class="players-panel-header">
        <span class="players-panel-title">Équipage</span>
        <span class="players-panel-count">${alive} / ${total} en vie</span>
      </div>
      <div class="players-list" style="--rows:${Math.max(1, Math.ceil(roster.length / 2))}">${slots}</div>
    </div>
  `;
}

// Toggle vivant <-> elimine pour un joueur, rebuild le panneau, et
// declenche la verification des deux conditions de fin de partie :
// parite Impostors (defaite) ou tous Impostors elimines (victoire).
async function togglePlayer(id) {
  const mode = getCurrentMode();
  const state = loadPlayersState();
  const key = playerKey(mode, id);
  if (state[key]) delete state[key];
  else state[key] = true;
  // Un clic qui termine la partie se confirme : l'ecran de fin ne propose
  // que "Nouvelle Partie", une erreur ferait tout perdre.
  const ending = getPlayersOutcome(mode, state);
  if (ending) {
    const ok = await confirmGameEnd(ending === 'defeat' ? 'Victoire des Impostors' : 'Victoire des Crewmates', ending === 'defeat' ? 'red' : 'green');
    if (!ok) return;
  }
  savePlayersState(state);
  const panel = document.querySelector('#quest-sheet-content .players-panel');
  if (panel) panel.outerHTML = renderPlayersPanel();
  if (ending === 'defeat') showDefeat('parity');
  if (ending === 'victory') showVictory('impostors-down');
}

// Issue de la partie selon les joueurs vivants, ou null si elle continue.
//   'victory' : tous les Impostors sont elimines.
//   'defeat'  : les Impostors sont aussi nombreux que les autres joueurs vivants.
function getPlayersOutcome(mode, state) {
  const roster = getCurrentRoster();
  const isAlive = p => !state[playerKey(mode, p.id)];
  const totalImps = roster.filter(p => isImpostorRole(p.type)).length;
  const aliveImps = roster.filter(p => isImpostorRole(p.type) && isAlive(p)).length;
  const aliveOthers = roster.filter(p => !isImpostorRole(p.type) && isAlive(p)).length;
  if (totalImps > 0 && aliveImps === 0) return 'victory';
  if (aliveImps > 0 && aliveImps >= aliveOthers) return 'defeat';
  return null;
}

function confirmGameEnd(result, accent = 'green') {
  return appDialog({
    title: result,
    message: 'Terminer la partie ?',
    accent,
    okLabel: 'Terminer',
    cancelLabel: 'Annuler',
  });
}

// Etat du sabotage global : 1 declenchement max par partie, 3 missions tirees
// aleatoirement et decoche des leurs cases joueurs.
const SABOTAGE_KEY = 'among-us:sabotage:v1';
function loadSabotage() {
  try { return JSON.parse(localStorage.getItem(SABOTAGE_KEY) || '{}'); }
  catch { return {}; }
}
function saveSabotage(state) {
  localStorage.setItem(SABOTAGE_KEY, JSON.stringify(state));
}
const SABOTAGE_MAX = 2;   // par partie, un seul par Impostor (aussi utilisé par live.js)
function getSabotageForMode(mode) {
  const s = loadSabotage()[mode] || {};
  // « used » : partie enregistrée par une version à un seul sabotage
  return { n: s.n != null ? s.n : (s.used ? 1 : 0), missions: s.missions || [] };
}
function setSabotageForMode(mode, value) {
  const all = loadSabotage();
  all[mode] = value;
  saveSabotage(all);
}

function buildQuestSheet() {
  const cfg = getModeConfig(getCurrentMode());
  const mode = getCurrentMode();
  // L'apercu d'impression clone une fiche vierge (livret), sans la partie en cours
  const state = IS_PRINT_FRAME ? {} : loadQuestProgress();
  const filtered = MISSIONS_DATA.filter(m => m.id <= cfg.missions);
  // Pagination par mode :
  //   8j  -> 1 page (8 missions)
  //   12j -> 2 pages de 6
  //   16j -> 2 pages de 8
  let page1, page2;
  if (filtered.length <= 8) {
    page1 = filtered;
    page2 = [];
  } else {
    const half = Math.ceil(filtered.length / 2);
    page1 = filtered.slice(0, half);
    page2 = filtered.slice(half);
  }

  const isChecked = (missionId, idx) => state[questCheckKey(mode, missionId, idx)] ? ' checked' : '';

  // Ligne de mission : numero (rouge = etage, bleu = RDC), etage en clair, salle
  // (masquee pendant la partie : les joueurs la decouvrent), 3 cases a cocher.
  const rowHTML = (m) => `
    <div class="quest-row" data-row-mission="${m.id}">
      <div class="quest-row-num ${MISSION_FLOOR_BY_ID[m.id]}">N°${pad2(m.id)}</div>
      <div class="quest-row-floor">${MISSION_FLOOR_BY_ID[m.id] === 'etage' ? 'Étage' : 'RDC'}</div>
      <div class="quest-row-room">${m.room}</div>
      <div class="quest-checkboxes">
        <div class="quest-checkbox${isChecked(m.id, 0)}" data-mission="${m.id}" data-idx="0" title="Joueur 1"></div>
        <div class="quest-checkbox${isChecked(m.id, 1)}" data-mission="${m.id}" data-idx="1" title="Joueur 2"></div>
        <div class="quest-checkbox${isChecked(m.id, 2)}" data-mission="${m.id}" data-idx="2" title="Joueur 3"></div>
      </div>
    </div>
  `;

  // Un bloc par page du livret (le livret clone ces .quest-floor-block)
  const pageBlockHTML = (rows) => `
    <div class="quest-floor-block">
      <div class="quest-page-header">
        <div class="quest-page-header-title">QUESTS</div>
        <div class="quest-page-header-meta">Cocher les missions au fur et à mesure</div>
      </div>
      <div class="quest-rows">${rows.map(rowHTML).join('')}</div>
    </div>
  `;

  const html = `
    <div class="game-head">
      <h2 class="game-title">Partie en cours</h2>
      <div class="game-actions">
        ${themeToggleHTML()}
        <button type="button" class="btn-chunky small" onclick="openMemoModal()">Aide</button>
        <button type="button" class="btn-chunky small" onclick="resetCurrentGame()">Recommencer</button>
        <button type="button" class="btn-chunky small" onclick="exitGame()">Quitter</button>
      </div>
      <div class="quest-timer-bar">
        <span class="quest-timer-label">Temps restant</span>
        <span class="quest-timer-display">40:00</span>
        <button type="button" class="quest-timer-btn" onclick="toggleQuestTimer()" aria-label="Lancer le minuteur"></button>
      </div>
    </div>
    <div class="quest-progress">
      <span class="quest-progress-title">Missions de l'équipage</span>
      <div class="quest-progress-bar"><div class="quest-progress-bar-fill" style="width:0%"></div></div>
      <span class="quest-progress-text">0 / 0</span>
    </div>
    <div class="quest-victory" style="display:none">
      <div class="end-card win">
        <div class="quest-victory-title">CREWMATES WIN</div>
        <div class="quest-victory-sub">Toutes les missions ont été terminées</div>
        <button type="button" class="quest-newgame-btn btn-chunky" onclick="newGame()">Nouvelle partie</button>
      </div>
    </div>
    <div class="quest-defeat" style="display:none">
      <div class="end-card lose">
        <div class="quest-defeat-title">IMPOSTORS WIN</div>
        <div class="quest-defeat-sub">Le temps est écoulé</div>
        <button type="button" class="quest-newgame-btn btn-chunky red" onclick="newGame()">Nouvelle partie</button>
      </div>
    </div>
    <div class="game-body">
      <div class="quest-main">
        <div class="quest-blocks">
          ${pageBlockHTML(page1)}
          ${page2.length > 0 ? pageBlockHTML(page2) : ''}
        </div>
        ${getTrackersHTML(mode)}
      </div>
      ${renderPlayersPanel()}
    </div>
  `;
  document.getElementById('quest-sheet-content').innerHTML = html;
  updateQuestProgress();
  // Les .tracker-circle (BUZZ, SHERIFF) sont dans le HTML regenere : on reattache
  // les listeners et on restaure l'etat coche depuis localStorage.
  if (typeof initTrackers === 'function') initTrackers();
  // Sync immediate du mini-timer apres rebuild (sinon il affiche 40:00 jusqu'au
  // prochain tick de l'interval).
  if (typeof renderTimer === 'function') {
    const remaining = timerEndAt ? Math.max(0, timerEndAt - Date.now())
                     : timerPausedRemaining != null ? timerPausedRemaining
                     : TIMER_DURATION_MS;
    renderTimer(remaining);
  }
  // L'apercu d'impression ne touche jamais a la partie en cours
  if (IS_PRINT_FRAME) return;
  // Si la partie de ce mode etait terminee avant un reload : reaffiche l'overlay
  if (isEndedForMode(TIMER_EXPIRED_KEY, mode)) {
    const reason = localStorage.getItem(DEFEAT_REASON_KEY) || 'time';
    showDefeat(reason);
  }
  if (isEndedForMode(VICTORY_KEY, mode)) {
    const reason = localStorage.getItem(VICTORY_REASON_KEY) || 'missions';
    showVictory(reason);
  }
}

// Nombre de cases a cocher pour la victoire "missions" : uniquement les
// missions des non-Impostors (3 par carte). Les Impostors font semblant
// mais ne cochent pas : la fiche garde 3 cases par mission, pour ne rien
// reveler, et certaines restent vides en fin de partie.
function getCrewMissionTarget(cfg) {
  return 3 * (cfg.crew + (cfg.sheriff ? 1 : 0) + (cfg.engineer ? 1 : 0));
}

// Nombre reel de non-Impostors qui possedent chaque mission dans ce mode
// (2 si un Impostor a cette mission, 3 sinon). Les 3 cases restent affichees
// au bluff sur toutes les lignes, mais seules les cases Crewmates comptent.
function getCrewMissionQuotas(mode) {
  const quotas = {};
  getCardSet(mode).forEach(c => {
    if (isImpostorRole(c.type) || c.type === 'angel') return;
    c.missions.forEach(m => { quotas[m] = (quotas[m] || 0) + 1; });
  });
  return quotas;
}

function countCheckedQuestBoxes(content, mode = getCurrentMode()) {
  const quotas = getCrewMissionQuotas(mode);
  let total = 0;
  for (const [missionId, maxCrew] of Object.entries(quotas)) {
    const checked = content.querySelectorAll(`.quest-checkbox[data-mission="${missionId}"].checked`).length;
    total += Math.min(checked, maxCrew);
  }
  return total;
}

// Met à jour la barre (texte + remplissage) selon les cases joueur cochees.
// Declenche la victoire "missions" quand les cases des Crewmates sont cochees.
// Une fois la victoire/defaite declenchee, l'overlay reste jusqu'au newGame().
function updateQuestProgress() {
  const content = document.getElementById('quest-sheet-content');
  if (!content) return;
  const target = getCrewMissionTarget(getModeConfig(getCurrentMode()));
  const done   = Math.min(countCheckedQuestBoxes(content), target);
  const pct    = target ? Math.round((done / target) * 100) : 0;
  const fill = content.querySelector('.quest-progress-bar-fill');
  const text = content.querySelector('.quest-progress-text');
  if (fill) fill.style.width = pct + '%';
  if (text) text.textContent = `${done} / ${target}`;

  if (target > 0 && done >= target && !isEndedForMode(VICTORY_KEY, getCurrentMode())) {
    showVictory('missions');
  }
}

// Nouvelle partie : reinitialise progression, sabotage, trackers (BUZZ/SHERIFF)
// et le timer pour le mode courant. Sans confirmation (declenche depuis l'ecran
// de victoire).
function newGame() {
  const mode = getCurrentMode();
  const prefix = `${mode}|`;
  const state = loadQuestProgress();
  Object.keys(state).forEach(k => { if (k.startsWith(prefix)) delete state[k]; });
  saveQuestProgress(state);
  setSabotageForMode(mode, { n: 0, missions: [] });
  // Trackers (BUZZ + balle SHERIFF + Ange) pour ce mode : remise a zero
  const trackers = loadTrackers();
  Object.keys(trackers).forEach(k => { if (k.startsWith(prefix) || !k.includes('|')) delete trackers[k]; });
  saveTrackers(trackers);
  // Joueurs vivants/morts pour ce mode : remise a zero
  const playersState = loadPlayersState();
  Object.keys(playersState).forEach(k => { if (k.startsWith(prefix)) delete playersState[k]; });
  savePlayersState(playersState);
  // Remet le timer a la duree initiale du mode (arrete s'il etait en cours)
  if (typeof resetTimer === 'function') resetTimer();
  if (isEndedForMode(TIMER_EXPIRED_KEY, mode)) {
    localStorage.removeItem(TIMER_EXPIRED_KEY);
    localStorage.removeItem(DEFEAT_REASON_KEY);
  }
  if (isEndedForMode(VICTORY_KEY, mode)) {
    localStorage.removeItem(VICTORY_KEY);
    localStorage.removeItem(VICTORY_REASON_KEY);
  }
  buildQuestSheet();
}

// Declenche le sabotage : decoche 3 cases joueurs au hasard parmi celles du mode
// courant (en privilegiant 3 missions distinctes), marque le sabotage comme utilise.
async function triggerSabotage() {
  const mode = getCurrentMode();
  if (getSabotageForMode(mode).n >= SABOTAGE_MAX) return;

  const cfg = getModeConfig(mode);
  let state = loadQuestProgress();
  // Seules les missions ayant au moins 1 case joueur cochee sont sabotables :
  // pas de sens de "saboter" une mission a laquelle personne n'a touche.
  let eligible = MISSIONS_DATA
    .filter(m => m.id <= cfg.missions)
    .map(m => m.id)
    .filter(id => [0, 1, 2].some(idx => state[questCheckKey(mode, id, idx)]));

  if (eligible.length === 0) {
    await appDialog({
      title: 'Sabotage impossible',
      message: 'Aucune mission validée à saboter. Au moins une case joueur doit être cochée.',
      accent: 'orange',
      okLabel: 'Compris',
    });
    return;
  }
  const confirmed = await appDialog({
    title: 'Déclencher le sabotage ?',
    message: '3 cases missions vont être effacées au hasard (2 sabotages par partie, un seul par Impostor).',
    accent: 'red',
    okLabel: 'Saboter',
    cancelLabel: 'Annuler',
  });
  if (!confirmed || getSabotageForMode(mode).n >= SABOTAGE_MAX) return;
  state = loadQuestProgress();
  eligible = MISSIONS_DATA
    .filter(m => m.id <= cfg.missions)
    .map(m => m.id)
    .filter(id => [0, 1, 2].some(idx => state[questCheckKey(mode, id, idx)]));
  if (eligible.length === 0) return;

  const affected = new Set();
  let removed = 0;

  // 1) D'abord jusqu'a 3 missions distinctes (1 case cochee tiree au hasard chacune)
  const pool = [...eligible];
  while (removed < 3 && pool.length > 0) {
    const missionId = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
    const checkedIdxs = [0, 1, 2].filter(idx => state[questCheckKey(mode, missionId, idx)]);
    if (checkedIdxs.length === 0) continue;
    const playerIdx = checkedIdxs[Math.floor(Math.random() * checkedIdxs.length)];
    delete state[questCheckKey(mode, missionId, playerIdx)];
    affected.add(missionId);
    removed++;
  }

  // 2) Si moins de 3 missions avaient des cases cochees, completer jusqu'a 3 cases
  while (removed < 3) {
    const rest = eligible.flatMap(id => [0, 1, 2]
      .filter(idx => state[questCheckKey(mode, id, idx)])
      .map(idx => ({ id, idx })));
    if (rest.length === 0) break;
    const pickBox = rest[Math.floor(Math.random() * rest.length)];
    delete state[questCheckKey(mode, pickBox.id, pickBox.idx)];
    affected.add(pickBox.id);
    removed++;
  }

  const picked = [...affected].sort((a, b) => a - b);
  saveQuestProgress(state);
  setSabotageForMode(mode, { n: getSabotageForMode(mode).n + 1, missions: picked });

  buildQuestSheet();

  // Flash visuel sur les 3 lignes touchees
  setTimeout(() => {
    picked.forEach(id => {
      document.querySelectorAll(`#quest-sheet-content .quest-row[data-row-mission="${id}"]`)
        .forEach(row => {
          row.classList.add('sabotage-flash');
          setTimeout(() => row.classList.remove('sabotage-flash'), 1800);
        });
    });
  }, 50);
}

// Listener delegue : un seul handler sur #quest-sheet-content, qui reagit aux clics
// sur n'importe quelle .quest-checkbox (les enfants sont remplaces a chaque rebuild).
function initQuestSheetListeners() {
  const content = document.getElementById('quest-sheet-content');
  if (!content || content._questListenerAttached) return;
  content.addEventListener('click', async (e) => {
    const box = e.target.closest('.quest-checkbox');
    if (!box || !content.contains(box)) return;
    const mission = box.dataset.mission;
    const idx = box.dataset.idx;
    if (mission == null || idx == null) return;
    // Case qui atteint le total des Crewmates = victoire : on confirme d'abord (cf. togglePlayer)
    if (!box.classList.contains('checked')) {
      const mode = getCurrentMode();
      const target = getCrewMissionTarget(getModeConfig(mode));
      const quotas = getCrewMissionQuotas(mode);
      const checkedOnMission = content.querySelectorAll(`.quest-checkbox[data-mission="${mission}"].checked`).length;
      const countsForCrew = checkedOnMission < (quotas[mission] || 0);
      const done = countCheckedQuestBoxes(content, mode);
      if (countsForCrew && done + 1 === target && !isEndedForMode(VICTORY_KEY, mode)) {
        const ok = await confirmGameEnd('Victoire des Crewmates', 'green');
        if (!ok || !box.isConnected || box.classList.contains('checked')) return;
      }
    }
    box.classList.toggle('checked');
    const state = loadQuestProgress();
    const key = questCheckKey(getCurrentMode(), mission, idx);
    if (box.classList.contains('checked')) state[key] = true;
    else delete state[key];
    saveQuestProgress(state);
    updateQuestProgress();
  });
  content._questListenerAttached = true;
}

// ═══════════════════════════════════════════════════
// TABS
// ═══════════════════════════════════════════════════
function showTab(name) {
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  const sect = document.getElementById('tab-' + name);
  if (sect) sect.classList.add('active');
  const btn = document.querySelector(`.tab-btn[onclick*="'${name}'"]`);
  if (btn) btn.classList.add('active');

  // Cache la nav quand on est sur l'accueil (apparait au clic sur un mode)
  document.body.classList.toggle('on-accueil', name === 'accueil');
  // L'apercu d'impression ne se charge qu'a l'ouverture de l'onglet
  if (name === 'impressions' && !IS_PRINT_FRAME) refreshPrintPreview();
  window.scrollTo(0, 0);
  if (name === 'all') fitCardsGrid();
}

// ═══════════════════════════════════════════════════
// THEME CLAIR / SOMBRE (bouton ; par defaut, celui de l'appareil)
// ═══════════════════════════════════════════════════
// Interrupteur clair / sombre comme celui de l'Atelier Instagram (demande de
// Fabrice) : la pastille glisse, soleil a gauche, lune a droite. L'ancien
// double bouton etait trompeur (le bouton actif etait sombre en mode clair).
const THEME_KEY = 'among-us:theme:v1';
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  syncThemeSwitches();
  try { localStorage.setItem(THEME_KEY, theme); } catch {}
  const printFrame = document.getElementById('print-frame');
  try { if (printFrame?.contentDocument) printFrame.contentDocument.documentElement.dataset.theme = theme; } catch {}
  if (typeof devSyncFramesTheme === 'function') devSyncFramesTheme();
}
function toggleTheme() {
  setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
}
function syncThemeSwitches() {
  const dark = document.documentElement.dataset.theme === 'dark';
  document.querySelectorAll('.theme-switch').forEach(b => b.setAttribute('aria-checked', String(dark)));
}
function themeToggleHTML() {
  return `<button type="button" class="theme-switch" role="switch" aria-checked="${document.documentElement.dataset.theme === 'dark'}" aria-label="Mode sombre" title="Mode sombre" onclick="toggleTheme()"><span class="ts-knob"><svg class="ts-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.2v2.4M12 19.4v2.4M2.2 12h2.4M19.4 12h2.4M5.1 5.1l1.7 1.7M17.2 17.2l1.7 1.7M5.1 18.9l1.7-1.7M17.2 6.8l1.7-1.7"/></svg><svg class="ts-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.4 14.7A8.6 8.6 0 0 1 9.3 3.6a8.6 8.6 0 1 0 11.1 11.1z"/></svg></span></button>`;
}
// Les interrupteurs fixes (navigation, accueil) sont poses au demarrage
function renderThemeSwitches() {
  document.querySelectorAll('[data-theme-switch]').forEach(el => { el.innerHTML = themeToggleHTML(); });
}

// ═══════════════════════════════════════════════════
// IMPRESSIONS : apercu fidele (ce qui s'affiche est ce qui s'imprime)
// ═══════════════════════════════════════════════════
const PRINT_SUBTABS = {
  'tab-print':            'printPages',
  'tab-defis-print':      'printPages',
  'tab-defis-live-print': 'printPages',
  'tab-pancartes-print':  'printPages',
  'tab-quests-print':     'printPages',
  'tab-livret-print':     'printPages',
};
let currentPrintSubtab = 'tab-print';

function updatePrintScopeUI() {
  const mode = getCurrentMode();
  const cartesBtn = document.querySelector('.subtab-btn[data-target="tab-print"]');
  if (cartesBtn) cartesBtn.textContent = `Cartes (${mode} j)`;
  const note = document.getElementById('print-scope-note');
  if (!note) return;
  const cardSheets = Math.ceil(getCardSet(mode).length / 9);
  const notes = {
    'tab-print':            `<strong>Mode Cartes · ${mode} joueurs</strong> — ${cardSheets} feuille${cardSheets > 1 ? 's' : ''} A4 recto/verso (${cardSheets * 2} pages). Changez le mode (8 / 12 / 16) en haut à droite pour un autre paquet.`,
    'tab-defis-print':      `<strong>Mode Cartes (8, 12 et 16 j)</strong> — les 16 défis muraux (8 Étage + 8 RDC) sur 8 feuilles A4 recto/verso (16 pages).`,
    'tab-defis-live-print': `<strong>Mode Téléphones (6 à 16 j)</strong> — uniquement les 8 défis muraux à accrocher (N° 02, 03, 04, 07, 08, 10, 11, 15) sur 4 feuilles A4 recto/verso (8 pages).`,
    'tab-pancartes-print':  `<strong>Commun à tous les modes</strong> — 1 feuille A4 recto/verso (2 pages : LIBRE / SABOTÉE, 2 pancartes par feuille).`,
    'tab-quests-print':     `<strong>Mode Cartes (secours sans tablette)</strong> — 3 pages A4 (une fiche pour 8, 12 et 16 joueurs).`,
    'tab-livret-print':     `<strong>Commun Cartes &amp; Téléphones</strong> — 14 pages A4 (7 feuilles recto/verso, aide-mémoire au dos).`,
  };
  note.innerHTML = notes[currentPrintSubtab] || '';
}

// Recharge l'apercu (iframe) pour le sous-onglet et le mode courants
function refreshPrintPreview() {
  const frame = document.getElementById('print-frame');
  if (!frame) return;
  document.querySelectorAll('.subtab-btn').forEach(b => b.classList.toggle('active', b.dataset.target === currentPrintSubtab));
  updatePrintScopeUI();
  const src = `./?apercu=${currentPrintSubtab}&mode=${getCurrentMode()}`;
  if (frame.dataset.src === src) return;
  frame.dataset.src = src;
  frame.style.height = '';
  frame.classList.add('loading');
  frame.src = src;
}

// Hauteur de l'iframe = hauteur de l'apercu (pas de double barre de defilement)
function fitPrintFrame() {
  const frame = document.getElementById('print-frame');
  if (!frame) return;
  // + epaisseur des bordures du cadre (la hauteur CSS les inclut)
  try {
    const doc = frame.contentDocument;
    const root = doc.getElementById('tab-impressions') || doc.body;
    const rectH = Math.ceil(root.getBoundingClientRect().height);
    const h = rectH > 0 ? rectH : doc.documentElement.scrollHeight;
    frame.style.height = (h + frame.offsetHeight - frame.clientHeight) + 'px';
  } catch {}
  frame.classList.remove('loading');
}

// Imprime le contenu de l'apercu, et seulement lui
function printCurrent() {
  const frame = document.getElementById('print-frame');
  const fn = PRINT_SUBTABS[currentPrintSubtab];
  try { frame.contentWindow[fn](); } catch { appDialog({ title: 'Aperçu en chargement', message: "L'aperçu n'est pas encore prêt. Réessayez dans un instant.", accent: 'blue', okLabel: 'Compris' }); }
}

// Sélection du mode de jeu depuis la page d'accueil
const GAME_MODE_KEY = 'among-us:game-mode:v1';

// ─── SOURCE UNIQUE des modes de jeu ────────────────────────────────────────
// Toute la chaîne (boutons accueil, boutons timer, durée, composition, accent
// de couleur de l'indicateur) dérive de cette constante. Ajouter un mode = une
// seule ligne ici.
//   8j  : 7 crewmates + 1 impostor                                = 8 joueurs
//   12j : 9 crewmates + 2 impostors + 1 sheriff                   = 12 joueurs
//   16j : 11 crewmates + 3 impostors + 1 sheriff + 1 ingenieur    = 16 joueurs
const MODES = {
  8:  { crew: 7,  imp: 1, sheriff: false, engineer: false, missions: 8,  durationMin: 20, accent: 'blue'   },
  12: { crew: 9,  imp: 2, sheriff: true,  engineer: false, missions: 12, durationMin: 30, accent: 'orange' },
  16: { crew: 11, imp: 3, sheriff: true,  engineer: true,  missions: 16, durationMin: 40, accent: 'pink'   },
};
const MODE_NUMBERS = Object.keys(MODES).map(Number);
const DEFAULT_MODE = 16;

function getCurrentMode() {
  // L'apercu d'impression recoit son mode dans l'adresse et ne lit/ecrit rien
  if (IS_PRINT_FRAME) {
    const m = parseInt(URL_PARAMS.get('mode') || '0', 10);
    return MODE_NUMBERS.includes(m) ? m : DEFAULT_MODE;
  }
  const stored = parseInt(localStorage.getItem(GAME_MODE_KEY) || '0', 10);
  return MODE_NUMBERS.includes(stored) ? stored : DEFAULT_MODE;
}

function getModeConfig(mode) {
  return MODES[mode] || MODES[DEFAULT_MODE];
}

// Génère les boutons de sélection de mode (accueil + timer + modal Jouer) depuis MODES.
function renderModeButtons() {
  // Modal "Combien de joueurs ?" au clic sur Jouer : memes visuels, mais
  // chaque bouton lance directement la partie via startGame().
  const playModal = document.getElementById('play-mode-options');
  if (playModal) {
    playModal.innerHTML = MODE_NUMBERS.map(n => {
      const m = MODES[n];
      return `<button class="accueil-mode ${m.accent}" onclick="startGame(${n})">
        <span class="amode-num">${n}</span>
        <span class="amode-label">joueurs</span>
        <span class="amode-meta">${m.durationMin} min</span>
      </button>`;
    }).join('');
  }
  renderSidebarModeSelector();
}

// Selecteur de mode dans la sidebar (visible hors accueil/partie) : permet
// d'explorer les cartes/defis/livret d'un mode different sans lancer la partie.
function renderSidebarModeSelector() {
  const el = document.getElementById('sidebar-mode-selector');
  if (!el) return;
  const current = getCurrentMode();
  el.innerHTML = `
    <span class="sidebar-mode-label">Mode</span>
    <div class="sidebar-mode-buttons">
      ${MODE_NUMBERS.map(n => {
        const m = MODES[n];
        return `<button type="button" class="sidebar-mode-btn ${m.accent}${n === current ? ' active' : ''}" onclick="setExplorationMode(${n})" aria-label="Mode ${n} joueurs">${n}</button>`;
      }).join('')}
    </div>
  `;
}

// Applique un mode sans naviguer ailleurs : persiste, sync timer, re-render
// le contenu mode-dependant. Brique commune a startGame et setExplorationMode.
function applyModeNoNav(mode) {
  if (!MODE_NUMBERS.includes(mode)) return false;
  localStorage.setItem(GAME_MODE_KEY, String(mode));
  const minutes = MODES[mode].durationMin;
  if (minutes) setTimerMode(minutes);
  applyGameMode();
  if (typeof renderSidebarModeSelector === 'function') renderSidebarModeSelector();
  if (document.getElementById('tab-impressions')?.classList.contains('active')) refreshPrintPreview();
  return true;
}

// Change le mode d'exploration depuis le selecteur de la sidebar (hors partie).
// L'utilisateur reste sur la page courante, juste les donnees affichees changent.
function setExplorationMode(mode) {
  applyModeNoNav(mode);
}

// Re-render le contenu mode-dependant + ajuste la nav (Sheriff/Ingenieur visibles ?)
function applyGameMode() {
  const mode = getCurrentMode();
  const cfg = getModeConfig(mode);

  // Classe mode-N sur le body pour les regles CSS specifiques au mode courant
  document.body.classList.remove('mode-8', 'mode-12', 'mode-16');
  document.body.classList.add(`mode-${mode}`);

  // Re-render des contenus dynamiques
  // Ordre important : populateGrids/buildQuestSheet/buildDefis avant buildLivret
  // (buildLivret clone depuis #all-grid, #tab-defis, #tab-quests qui doivent etre a jour)
  if (typeof populateGrids === 'function')        populateGrids();
  if (typeof buildQuestSheet === 'function')      buildQuestSheet();
  if (typeof buildDefis === 'function')           buildDefis();
  if (typeof buildLivret === 'function')          buildLivret();
  if (typeof buildPrintPages === 'function')          buildPrintPages();
  if (typeof buildDefisPrintPages === 'function')     buildDefisPrintPages();
  if (typeof buildDefisLivePrintPages === 'function') buildDefisLivePrintPages();
  if (typeof buildQuestsPrintPage === 'function')     buildQuestsPrintPage();

}

// Affiche un sous-onglet dans l'onglet Impressions (cartes / defis / pancartes / livret).
// Sur la page, il recharge l'apercu ; dans l'apercu, il affiche ce sous-onglet.
function showSubTab(id) {
  if (!IS_PRINT_FRAME) { currentPrintSubtab = id; refreshPrintPreview(); return; }
  const wrapper = document.getElementById('tab-impressions');
  if (!wrapper) return;
  wrapper.querySelectorAll('.subtab').forEach(s => s.classList.remove('active'));
  wrapper.querySelectorAll('.subtab-btn').forEach(b => b.classList.remove('active'));
  const target = document.getElementById(id);
  if (target) target.classList.add('active');
  const btn = wrapper.querySelector(`.subtab-btn[data-target="${id}"]`);
  if (btn) btn.classList.add('active');
}

// Pancarte du style C : personnage blanc + pastille (coche ou croix), mot en grand
function pancarteCHTML(kind) {
  const libre = kind === 'libre';
  const badge = libre
    ? `<circle cx="80" cy="96" r="21" fill="#4fd15a" stroke="${INK}" stroke-width="5"/><path d="M70 96 L77 103 L90 88" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`
    : `<circle cx="80" cy="96" r="21" fill="#ff4d5e" stroke="${INK}" stroke-width="5"/><path d="M72 88 L88 104 M88 88 L72 104" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/>`;
  const svg = crewSVGc('#ffffff')
    .replace('viewBox="0 0 100 124"', 'viewBox="0 0 106 124"')
    .replace(/<\/svg>\s*$/, badge + '</svg>');
  return `<div class="pancarte-c ${kind}">
    ${svg}
    <div class="pancarte-c-text">
      <b>${libre ? 'LIBRE' : 'SABOTÉE'}</b>
      <span>${libre ? 'Accès autorisé pour tous' : 'Ingénieur seulement'}</span>
    </div>
  </div>`;
}

// Génère les 2 pages d'impression des pancartes (recto + verso colore)
function buildPancartesPrintPages() {
  const container = document.getElementById('pancartes-print-container');
  if (!container) return;

  const libreHTML = pancarteCHTML('libre');
  const saboteeHTML = pancarteCHTML('sabotee');

  // Pancarte recto/verso : LIBRE (vert) au recto, SABOTEE (rouge) au dos.
  // 2 exemplaires par feuille -> 2 pancartes flippables (vert devant / rouge derriere).
  // Les 2 emplacements sont identiques, donc l'alignement marche en reliure bord long OU court.
  container.innerHTML = `
    <div class="print-page pancartes-recto">
      <div class="print-page-label">RECTO PANCARTES</div>
      <div class="pancartes-print-grid">
        ${libreHTML}
        ${libreHTML}
      </div>
    </div>
    <div class="print-page pancartes-verso">
      <div class="print-page-label">VERSO PANCARTES</div>
      <div class="pancartes-print-grid">
        ${saboteeHTML}
        ${saboteeHTML}
      </div>
    </div>
  `;
}

// Carte de defi au format paysage, pour
// l'accrocher au mur (bandeau de couleur, numero en grand, texte lisible de loin).
function defiCardHTML(d) {
  const floor = d.color === 'red' ? 'ÉTAGE' : 'RDC';
  const long = d.text.length > 140 ? ' long' : '';
  return `
    <div class="defi-card ${d.color} style-c${long}">
      <div class="defi-side"><small>DÉFI</small><b>${pad2(d.num)}</b><span>${floor}</span></div>
      <div class="defi-main">
        <div class="defi-text">${d.text}</div>
        <div class="defi-ft">${crewSVGc(d.color === 'red' ? '#f2545b' : '#3d8bfd', 'crewmate', 7)}${d.short}</div>
      </div>
    </div>`;
}

// Dos des defis : medaillon (les rayures de la couleur du defi sont portees par la page)
function defiBackHTML(color) {
  return `<div class="defi-back style-c ${color}"><div class="defi-back-medal">DÉFI</div></div>`;
}

// Les 8 defis physiques muraux conserves en mode Telephones (4 Etage + 4 RDC,
// 8 salles distinctes). Les 8 autres missions sont des mini-jeux sur telephone
// (cf. minigames.js et live.js).
const LIVE_PHYSICAL_DEFI_NUMS = [2, 3, 4, 7, 8, 10, 11, 15];
const LIVE_PHYSICAL_DEFI_SET = new Set(LIVE_PHYSICAL_DEFI_NUMS);

// Mini-jeux telephone du mode Telephones (resume pour le livret du MJ ;
// la logique jouable vit dans minigames.js, charge apres app.js).
const LIVE_MINIGAME_LIST = [
  { num:  1, title: 'Fils électriques',    desc: 'Relier chaque fil de gauche à sa couleur à droite.' },
  { num:  5, title: 'Suite 1 à 10',        desc: 'Toucher les nombres de 1 à 10 dans l’ordre.' },
  { num:  6, title: 'Séquence réacteur',   desc: 'Observer les cases allumées puis reproduire l’ordre.' },
  { num:  9, title: 'Scanner biométrique', desc: 'Maintenir le doigt sur le scanner jusqu’à 100 %.' },
  { num: 12, title: 'Code de sécurité',    desc: 'Recopier les 2 codes affichés sur le post-it.' },
  { num: 13, title: 'Débris spatiaux',     desc: 'Toucher 8 météorites pour dégager le radar.' },
  { num: 14, title: 'Calibrage moteur',    desc: 'Appuyer au moment où le curseur passe dans le vert.' },
  { num: 16, title: 'Propulseurs',         desc: 'Aligner les 4 curseurs dans la zone verte.' },
];

// Genere un jeu de pages A4 recto/verso (2 defis par page, rouge Etage puis bleu RDC)
function renderDefisPrintSet(defisList, containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const reds  = defisList.filter(d => d.color === 'red');
  const blues = defisList.filter(d => d.color === 'blue');
  const PER_PAGE = 2;

  let html = '';
  let pageNum = 1;

  function buildSet(items, colorClass) {
    let setHtml = '';
    for (let i = 0; i < items.length; i += PER_PAGE) {
      const chunk = items.slice(i, i + PER_PAGE);
      const cards = chunk.map(defiCardHTML).join('');
      // Toujours 2 dos par page (uniforme), peu importe le nb de cartes recto
      const backsHTML = Array.from({ length: PER_PAGE }, () => defiBackHTML(colorClass)).join('');

      setHtml += `
        <div class="print-page defi-recto">
          <div class="print-page-label">RECTO ${colorClass === 'red' ? 'ÉTAGE' : 'RDC'} — PAGE ${pageNum} (${chunk.length} défi${chunk.length > 1 ? 's' : ''})</div>
          <div class="defi-print-grid">${cards}</div>
        </div>
      `;
      pageNum++;

      setHtml += `
        <div class="print-page defi-verso defi-verso-${colorClass}">
          <div class="print-page-label">VERSO ${colorClass === 'red' ? 'ÉTAGE' : 'RDC'} — PAGE ${pageNum}</div>
          <div class="defi-print-grid">${backsHTML}</div>
        </div>
      `;
      pageNum++;
    }
    return setHtml;
  }

  html += buildSet(reds,  'red');
  html += buildSet(blues, 'blue');
  container.innerHTML = html;
}

// Génère les pages d'impression des défis : les 16 défis (8 étage + 8 RDC),
// 2 par feuille A4, chaque recto suivi de son verso. On imprime une seule fois
// tout le jeu, puis on accroche 01-08 (8 j), 01-12 (12 j) ou 01-16 (16 j).
function buildDefisPrintPages() {
  renderDefisPrintSet(DEFIS, 'defis-print-container');
}

// Génère les 4 feuilles recto/verso (8 pages) des 8 défis physiques utilisés
// en mode Téléphones (4 Étage + 4 RDC, une salle distincte par défi).
function buildDefisLivePrintPages() {
  renderDefisPrintSet(DEFIS.filter(d => LIVE_PHYSICAL_DEFI_SET.has(d.num)), 'defis-live-print-container');
}


// ═══════════════════════════════════════════════════
// DÉFIS
// ═══════════════════════════════════════════════════
// Le defi N se trouve dans la salle de la mission N. Sa couleur est derivee
// de l'etage de cette salle (ROOM_FLOOR) :
//   red  -> defi etage  -> N° rouge sur les cartes et la fiche Quests
//   blue -> defi RDC    -> N° bleu  sur les cartes et la fiche Quests
const DEFIS = [
  { num:  1, short: "Dancefloor", text: "Danse pendant 30 secondes sans t'arrêter." },
  { num:  2, short: "Le faux coupable", text: "Pour les 3 prochains joueurs que tu croises, fige-toi quelques secondes les deux mains en l'air, puis reprends ta route." },
  { num:  3, short: "Les lasers", text: "Traverse tout le Couloir du Haut comme un agent secret qui esquive des lasers invisibles." },
  { num:  4, short: "L'alibi suspect", text: "Va voir un joueur, regarde autour de toi d'un air méfiant, dis-lui « Je te jure que j'ai rien fait » et repars sans rien dire." },
  { num:  5, short: "Le podium", text: "Monte sur la plus haute des 3 marches, lève les deux bras en champion et salue un public imaginaire pendant 10 secondes." },
  { num:  6, short: "Le chef cuistot", text: "Mime la préparation d'un plat (couper, mélanger, goûter) pendant 20 secondes." },
  { num:  7, short: "La statue", text: "Fais une drôle de statue devant le Hublot pendant 30 secondes. Si quelqu'un te voit, reste figé jusqu'à ce qu'il te parle." },
  { num:  8, short: "Le mot de passe", text: "Demande à un joueur « C'est quoi le mot de passe ? ». Peu importe sa réponse, dis « Ok, tu peux passer » et pars sans rien dire." },
  { num:  9, short: "Fausse filature", text: "Fais 3 pas, retourne-toi brusquement comme si on te suivait, puis repars. À faire 3 fois." },
  { num: 10, short: "Le talkie-walkie", text: "Fais semblant de parler dans un talkie-walkie à chaque fois que tu t'adresses à quelqu'un, jusqu'au prochain meeting. N'oublie pas de dire « Terminé » à la fin de chaque phrase." },
  { num: 11, short: "Le suiveur", text: "Suis le joueur le plus proche de toi pendant 10 secondes sans lui expliquer pourquoi." },
  { num: 12, short: "Le garde du corps", text: "Protège un joueur en te mettant devant lui, en surveillant chaque entrée, sans lui expliquer pourquoi. Jusqu'au prochain meeting." },
  { num: 13, short: "Applaudissements", text: "Applaudis 3 fois dès que tu entres dans une pièce, jusqu'à ce que tu reviennes dans la Grande Salle." },
  { num: 14, short: "Patient pressé", text: "Assieds-toi dans la Salle d'attente, regarde ton poignet (même sans montre) et tape du pied d'un air impatient pendant 15 secondes avant de repartir en soufflant." },
  { num: 15, short: "L'inspecteur", text: "Observe 2 joueurs différents pendant 5 secondes chacun en plissant les yeux et en hochant la tête d'un air très sérieux." },
  { num: 16, short: "« Suspect » à 3 personnes", text: "Baisse les bras, marche les jambes écartées et dis « suspect » aux 3 prochaines personnes que tu croises." },
].map(d => ({ ...d, color: ROOM_FLOOR[MISSIONS_DATA[d.num - 1].room] === 'etage' ? 'red' : 'blue' }));

// Lookups dérivés : utilisés par les cartes, la fiche Quests et le livret.
const DEFI_COLOR_BY_NUM = Object.fromEntries(DEFIS.map(d => [d.num, d.color]));
const MISSION_FLOOR_BY_ID = Object.fromEntries(
  DEFIS.map(d => [d.num, d.color === 'red' ? 'etage' : 'rdc'])
);

function buildDefis() {
  const cfg = getModeConfig(getCurrentMode());
  const inMode = (item) => item.num <= cfg.missions;

  const reds  = DEFIS.filter(d => d.color === "red"  && inMode(d));
  const blues = DEFIS.filter(d => d.color === "blue" && inMode(d));

  document.getElementById("defis-red").innerHTML  = reds.map(defiCardHTML).join("");
  document.getElementById("defis-blue").innerHTML = blues.map(defiCardHTML).join("");
}

// ═══════════════════════════════════════════════════
// TIMER (40 min) — état persistant via localStorage
// ═══════════════════════════════════════════════════
const TIMER_KEY = 'among-us:timer:v1';
const TIMER_MODE_KEY = 'among-us:timer-mode:v1';
let TIMER_DURATION_MS = 40 * 60 * 1000;  // mis a jour par setTimerMode
let timerInterval = null;
let timerEndAt = null;          // timestamp où le timer atteindra zéro
let timerPausedRemaining = null; // ms restantes quand mis en pause

// Selecteur de mode (8 / 12 / 16 joueurs)
function setTimerMode(minutes) {
  // Pas de changement de mode pendant qu'un timer est en cours
  if (timerEndAt) return;

  TIMER_DURATION_MS = minutes * 60 * 1000;
  localStorage.setItem(TIMER_MODE_KEY, String(minutes));

  // Reset le compte a rebours et l'affichage
  timerPausedRemaining = null;
  saveTimerState();
  renderTimer(TIMER_DURATION_MS);
}

function loadTimerMode() {
  const stored = parseInt(localStorage.getItem(TIMER_MODE_KEY) || '40', 10);
  const minutes = [20, 30, 40].includes(stored) ? stored : 40;
  TIMER_DURATION_MS = minutes * 60 * 1000;
}

function loadTimerState() {
  try {
    const s = JSON.parse(localStorage.getItem(TIMER_KEY) || 'null');
    if (s && s.endAt && s.endAt > Date.now()) {
      timerEndAt = s.endAt;
      startTimerInterval();
      requestWakeLock();
    } else if (s && s.paused) {
      timerPausedRemaining = s.paused;
      renderTimer(timerPausedRemaining);
    } else {
      renderTimer(TIMER_DURATION_MS);
    }
  } catch { renderTimer(TIMER_DURATION_MS); }
}
function saveTimerState() {
  if (timerEndAt) localStorage.setItem(TIMER_KEY, JSON.stringify({ endAt: timerEndAt }));
  else if (timerPausedRemaining !== null) localStorage.setItem(TIMER_KEY, JSON.stringify({ paused: timerPausedRemaining }));
  else localStorage.removeItem(TIMER_KEY);
}
function startTimer() {
  unlockAlarm();
  const remaining = timerPausedRemaining ?? TIMER_DURATION_MS;
  timerEndAt = Date.now() + remaining;
  timerPausedRemaining = null;
  saveTimerState();
  startTimerInterval();
  requestWakeLock();
}
function pauseTimer() {
  if (!timerEndAt) return;
  timerPausedRemaining = Math.max(0, timerEndAt - Date.now());
  timerEndAt = null;
  clearInterval(timerInterval);
  timerInterval = null;
  saveTimerState();
  renderTimer(timerPausedRemaining);
  releaseWakeLock();
}
function resetTimer() {
  timerEndAt = null;
  timerPausedRemaining = null;
  clearInterval(timerInterval);
  timerInterval = null;
  saveTimerState();
  renderTimer(TIMER_DURATION_MS);
  releaseWakeLock();
}
function startTimerInterval() {
  clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    const remaining = timerEndAt - Date.now();
    if (remaining <= 0) {
      renderTimer(0);
      clearInterval(timerInterval);
      timerInterval = null;
      timerEndAt = null;
      saveTimerState();
      releaseWakeLock();
      playAlarm();
      // Marque la defaite et affiche l'overlay IMPOSTORS WIN
      showDefeat('time');
    } else {
      renderTimer(remaining);
    }
  }, 250);
  renderTimer(timerEndAt - Date.now());
}

// Cles qui survivent aux rechargements : permettent de re-afficher
// l'overlay victoire/defaite si l'utilisateur recharge la page apres
// la fin de partie sans cliquer "Nouvelle Partie".
const TIMER_EXPIRED_KEY = 'among-us:timer-expired:v1';
const DEFEAT_REASON_KEY = 'among-us:defeat-reason:v1';
const VICTORY_KEY = 'among-us:victory:v1';
const VICTORY_REASON_KEY = 'among-us:victory-reason:v1';

function isEndedForMode(key, mode) {
  const v = localStorage.getItem(key);
  return v === String(mode) || v === '1';
}

// La partie est finie : le minuteur s'arrete (sinon, a zero, il afficherait
// une defaite "temps ecoule" par-dessus le resultat).
function showDefeat(reason = 'time') {
  pauseTimer();
  localStorage.setItem(TIMER_EXPIRED_KEY, String(getCurrentMode()));
  localStorage.setItem(DEFEAT_REASON_KEY, reason);
  const defeat = document.querySelector('#quest-sheet-content .quest-defeat');
  if (!defeat) return;
  const sub = defeat.querySelector('.quest-defeat-sub');
  if (sub) {
    sub.textContent = reason === 'parity'
      ? 'Les Impostors sont aussi nombreux que les autres'
      : 'Le temps est écoulé';
  }
  defeat.style.display = 'flex';
}

function showVictory(reason = 'missions') {
  pauseTimer();
  localStorage.setItem(VICTORY_KEY, String(getCurrentMode()));
  localStorage.setItem(VICTORY_REASON_KEY, reason);
  const content = document.getElementById('quest-sheet-content');
  if (!content) return;
  const victory = content.querySelector('.quest-victory');
  if (!victory) return;
  const sub = victory.querySelector('.quest-victory-sub');
  if (sub) {
    sub.textContent = reason === 'impostors-down'
      ? 'Tous les Impostors ont été éliminés'
      : 'Toutes les missions ont été terminées';
  }
  victory.style.display = 'flex';
  const progress = content.querySelector('.quest-progress');
  if (progress) progress.style.display = 'none';
}
function renderTimer(remainingMs) {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  const text = `${String(min).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;
  const stateCls = remainingMs <= 0          ? 'finished'
                 : remainingMs <= 60000      ? 'critical'
                 : remainingMs <= 5 * 60000  ? 'warning'
                 : timerEndAt                ? 'running' : '';

  // Mini-timer dans la fiche quests (peut etre present plusieurs fois si clone du suivi imprimable)
  document.querySelectorAll('.quest-timer-display').forEach(el => {
    el.textContent = text;
    el.classList.remove('finished', 'critical', 'warning', 'running');
    if (stateCls) el.classList.add(stateCls);
  });
  // Bouton lecture / pause du minuteur (icone dessinee en CSS selon .is-running)
  document.querySelectorAll('.quest-timer-btn').forEach(btn => {
    btn.classList.toggle('is-running', !!timerEndAt);
    btn.setAttribute('aria-label', timerEndAt ? 'Mettre le minuteur en pause' : 'Lancer le minuteur');
  });
}

// Toggle start/pause depuis le mini-timer de la fiche quests.
function toggleQuestTimer() {
  if (timerEndAt) pauseTimer();
  else            startTimer();
}

// Ouvre le modal "Combien de joueurs ?" : l'utilisateur choisit explicitement
// le nombre de joueurs avant que la partie ne se lance. Le mode "exploration"
// (boutons 8/12/16 de l'accueil) ne lance plus automatiquement la partie.
function showPlayChoiceStep() {
  const c = document.getElementById('play-step-choice');
  const p = document.getElementById('play-step-players');
  if (c) c.hidden = false;
  if (p) p.hidden = true;
}
function showPlayPlayersStep() {
  const c = document.getElementById('play-step-choice');
  const p = document.getElementById('play-step-players');
  if (c) c.hidden = true;
  if (p) p.hidden = false;
}
function playGame() {
  const modal = document.getElementById('play-mode-modal');
  const angel = document.getElementById('angel-option');
  const vampire = document.getElementById('vampire-option');
  if (angel)   { try { angel.checked   = localStorage.getItem(ANGEL_KEY)   === '1'; } catch {} }
  if (vampire) { try { vampire.checked = localStorage.getItem(VAMPIRE_KEY) === '1'; } catch {} }
  showPlayChoiceStep();
  if (modal) modal.style.display = 'flex';
}
function closePlayModal() {
  const modal = document.getElementById('play-mode-modal');
  if (modal) modal.style.display = 'none';
}
// Click hors-zone + ESC ferment le modal.
document.addEventListener('click', e => {
  const modal = document.getElementById('play-mode-modal');
  if (modal && e.target === modal) closePlayModal();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closePlayModal();
});

// Applique le mode choisi puis lance la partie : sidebar et badge caches,
// navigation vers la fiche quests, demarrage du timer.
// Une partie deja commencee (minuteur lance ou en pause) reprend si on relance
// le meme mode. Dans un autre mode, on repart de zero : sinon le minuteur
// garderait la duree de l'ancien mode (setTimerMode refuse de changer en cours).
function startGame(mode) {
  if (!MODE_NUMBERS.includes(mode)) return;
  const started = timerEndAt || timerPausedRemaining != null;
  const timerMode = MODE_NUMBERS.find(n => MODES[n].durationMin * 60000 === TIMER_DURATION_MS);
  const fresh = started && timerMode !== mode;
  if (fresh) resetTimer();
  // Options 16 joueurs (Ange gardien + Vampire), avant de construire l'ecran de partie
  const angel   = mode === ANGEL_MODE   && !!document.getElementById('angel-option')?.checked;
  const vampire = mode === VAMPIRE_MODE && !!document.getElementById('vampire-option')?.checked;
  try { angel   ? localStorage.setItem(ANGEL_KEY,   '1') : localStorage.removeItem(ANGEL_KEY); } catch {}
  try { vampire ? localStorage.setItem(VAMPIRE_KEY, '1') : localStorage.removeItem(VAMPIRE_KEY); } catch {}
  if (!applyModeNoNav(mode)) return;
  if (fresh) newGame();
  closePlayModal();
  document.body.classList.add('in-game');
  setQuestsTitle('Partie en cours');
  showTab('quests');
  const ended = isEndedForMode(VICTORY_KEY, mode) || isEndedForMode(TIMER_EXPIRED_KEY, mode);
  if (!timerEndAt && !ended) startTimer();
}

// Sort du mode partie : reaffiche la sidebar, retourne a l'accueil.
function exitGame() {
  document.body.classList.remove('in-game');
  setQuestsTitle('Fiche Quests');
  showTab('accueil');
}

// Met a jour le titre de la section quests selon le mode (in-game ou non).
function setQuestsTitle(text) {
  const title = document.querySelector('#tab-quests .section-title');
  if (title) title.textContent = text;
}

// Reinitialise toute la partie en cours sans quitter le mode in-game.
// Memes effets que newGame mais avec confirmation parce que destructif
// alors que la partie peut etre en cours.
async function resetCurrentGame() {
  const ok = await appDialog({
    title: 'Recommencer la partie ?',
    message: "Les missions, l'équipage, les outils et le minuteur repartent à zéro.",
    accent: 'red',
    okLabel: 'Recommencer',
    cancelLabel: 'Annuler',
  });
  if (!ok) return;
  newGame();
}

// ── Boîte de dialogue intégrée (remplace alert / confirm du navigateur) ──
let _dialogResolve = null;
function appDialog({ title = 'Among Us', message = '', accent = 'blue', okLabel = 'OK', cancelLabel = null } = {}) {
  const overlay = document.getElementById('app-dialog');
  const card    = document.getElementById('app-dialog-card');
  const titleEl = document.getElementById('app-dialog-title');
  const msgEl   = document.getElementById('app-dialog-msg');
  const okBtn   = document.getElementById('app-dialog-ok');
  const cancelBtn = document.getElementById('app-dialog-cancel');
  if (!overlay || !card) return Promise.resolve(false);
  if (_dialogResolve) { const prev = _dialogResolve; _dialogResolve = null; prev(false); }

  card.className = 'app-dialog-card ' + accent;
  titleEl.textContent = title;
  msgEl.textContent = message;
  msgEl.style.display = message ? '' : 'none';
  okBtn.textContent = okLabel;
  okBtn.className = 'btn-chunky small ' + accent;
  if (cancelLabel) {
    cancelBtn.textContent = cancelLabel;
    cancelBtn.style.display = '';
  } else {
    cancelBtn.style.display = 'none';
  }
  overlay.classList.add('open');
  okBtn.focus();

  return new Promise(resolve => {
    _dialogResolve = resolve;
  });
}
function closeAppDialog(result) {
  const overlay = document.getElementById('app-dialog');
  if (overlay) overlay.classList.remove('open');
  if (_dialogResolve) {
    const fn = _dialogResolve;
    _dialogResolve = null;
    fn(!!result);
  }
}
document.getElementById('app-dialog-ok')?.addEventListener('click', () => closeAppDialog(true));
document.getElementById('app-dialog-cancel')?.addEventListener('click', () => closeAppDialog(false));
document.getElementById('app-dialog')?.addEventListener('click', e => {
  if (e.target.id === 'app-dialog') closeAppDialog(false);
});

// ── Modale Aide-mémoire rapide pendant la partie (sans quitter) ──
function openMemoModal() {
  const modal = document.getElementById('memo-modal');
  const body = document.getElementById('memo-modal-body');
  const src = document.querySelector('#tab-rules .rules-list.cyan');
  if (!modal || !body || !src) return;
  const clone = src.cloneNode(true);
  if (getCurrentMode() !== ANGEL_MODE) clone.querySelectorAll('.only-16').forEach(e => e.remove());
  body.replaceChildren(clone);
  modal.style.display = 'flex';
}
function closeMemoModal() {
  const modal = document.getElementById('memo-modal');
  if (modal) modal.style.display = 'none';
}
document.addEventListener('click', e => {
  const modal = document.getElementById('memo-modal');
  if (modal && e.target === modal) closeMemoModal();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (_dialogResolve) { closeAppDialog(false); return; }
    closeMemoModal();
  }
});
// Alarme de fin du minuteur (Web Audio, sans fichier) : deux tons alternes
// pendant 3 secondes, plus fort que les 3 petits bips d'avant (demande de
// Fabrice). Le son est « deverrouille » au lancement du minuteur, qui est un
// clic : sans ca, une tablette peut refuser de jouer un son 40 minutes plus tard.
let alarmCtx = null;
function unlockAlarm() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    // iPhone / iPad : sans ça, le mode silencieux coupe aussi les alertes de l'appli
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    alarmCtx = alarmCtx || new Ctx();
    // « suspended », ou « interrupted » sur iPhone après un verrouillage
    if (alarmCtx.state !== 'running') alarmCtx.resume().catch(() => {});
  } catch {}
}
function playAlarm() {
  try {
    unlockAlarm();
    const ctx = alarmCtx;
    if (!ctx) return;
    for (let i = 0; i < 8; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain).connect(ctx.destination);
      osc.type = 'triangle';
      osc.frequency.value = i % 2 ? 660 : 880;
      const t = ctx.currentTime + i * 0.38;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.6, t + 0.02);
      gain.gain.setValueAtTime(0.6, t + 0.26);
      gain.gain.linearRampToValueAtTime(0, t + 0.34);
      osc.start(t);
      osc.stop(t + 0.36);
    }
  } catch {}
}

// ═══════════════════════════════════════════════════
// WAKE LOCK — empêche l'écran de s'éteindre pendant la partie
// ═══════════════════════════════════════════════════
let wakeLock = null;
let wakeLockDemande = false;
async function requestWakeLock() {
  if (wakeLock || wakeLockDemande) return;
  wakeLockDemande = true;
  try {
    if ('wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch {}
  wakeLockDemande = false;
}
function releaseWakeLock() {
  if (wakeLock) { try { wakeLock.release(); } catch {} wakeLock = null; }
}
// Ré-acquérir si l'utilisateur revient sur l'onglet pendant que le timer tourne
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && timerEndAt && !wakeLock) {
    requestWakeLock();
  }
});
// Safari (iPhone, iPad) n'accorde le son et l'écran allumé que pendant un toucher
// du doigt. Chaque toucher débloque le son, avant tout le reste : sur iPad, le
// plein écran « consomme » le toucher. L'écran allumé, lui, se demande après
// l'action du bouton, pour que « pause » ne le rallume pas.
document.addEventListener('click', unlockAlarm, true);
document.addEventListener('click', () => {
  const salonEnPartie = typeof live !== 'undefined' && live.meta && live.meta.status === 'playing';
  if (timerEndAt || salonEnPartie) requestWakeLock();
});

// ═══════════════════════════════════════════════════
// OVERLAY PLEIN ÉCRAN (cartes)
// ═══════════════════════════════════════════════════
// Click sur n'importe quelle carte interactive -> flip 3D pour reveler l'explication
// du role au dos. Les cartes des pages d'impression sont ignorees.
function initCardClicks() {
  document.body.addEventListener('click', e => {
    const card = e.target.closest('.card');
    if (!card) return;
    if (card.closest('.print-page')) return;
    if (card.classList.contains('card-back')) return;
    card.classList.toggle('flipped');
  });
}

// ═══════════════════════════════════════════════════
// TRACKERS CLIQUABLES (Buzz, Sheriff balle, sabotages)
// ═══════════════════════════════════════════════════
const TRACKERS_KEY = 'among-us:trackers:v1';
function loadTrackers() {
  try { return JSON.parse(localStorage.getItem(TRACKERS_KEY) || '{}'); }
  catch { return {}; }
}
function saveTrackers(state) { localStorage.setItem(TRACKERS_KEY, JSON.stringify(state)); }
function initTrackers() {
  const mode = getCurrentMode();
  const state = loadTrackers();
  document.querySelectorAll('.tracker-circle[data-tracker]').forEach(c => {
    const key = c.dataset.tracker;
    const storageKey = `${mode}|${key}`;
    if (state[storageKey]) c.classList.add('used');
    else c.classList.remove('used');
    if (c._trackerListenerAttached) return;
    c._trackerListenerAttached = true;
    c.addEventListener('click', () => {
      const isUsed = !c.classList.contains('used');
      // Sync tous les jumeaux (mobile/desktop in-game ont chacun leur copie)
      document.querySelectorAll(`.tracker-circle[data-tracker="${key}"]`).forEach(twin => {
        twin.classList.toggle('used', isUsed);
      });
      const newState = loadTrackers();
      newState[`${getCurrentMode()}|${key}`] = isUsed;
      saveTrackers(newState);
    });
  });
}


// ═══════════════════════════════════════════════════
// LIVRET DU MAITRE DU JEU (14 pages A4, modes Cartes 8/12/16 et Téléphones)
// ═══════════════════════════════════════════════════
// Un seul livret universel (7 feuilles A4 recto-verso : l'aide-memoire tombe
// en page 14, au dos). Contient les 3 variantes Cartes, le guide complet du
// mode Telephones, le plan des 16 missions avec reperes de mode + Tel, et les
// 3 tableaux « Qui a quoi ».
function buildLivret() {
  const container = document.getElementById('livret-dynamic');
  if (!container) return;

  const coverMeta = document.querySelector('#livret-book .livret-cover .lc-meta');
  if (coverMeta) coverMeta.textContent = '8 · 12 · 16 joueurs · Cartes & Téléphones';

  const page = (tag, title, contentHTML, num) => `
    <div class="livret-page" id="livret-p${num}">
      <div class="livret-section-tag">${tag}</div>
      <h2 class="livret-h">${title}</h2>
      <div class="livret-content">${contentHTML}</div>
      <div class="livret-page-num">${pad2(num)}</div>
    </div>`;
  let html = '';
  let pageNum = 3;                       // 1 = couverture, 2 = sommaire
  const toc = [];
  const add = (tag, title, contentHTML, tocTitle = title) => {
    toc.push({ title: tocTitle, page: pageNum });
    html += page(tag, title, contentHTML, pageNum++);
  };

  // 1) Preparer la partie : recapitulatif des 3 variantes + liste a cocher
  const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
  const modeCards = MODE_NUMBERS.map(m => {
    const c = MODES[m];
    const compo = [plural(c.crew, 'Crewmate'), plural(c.imp, 'Impostor')];
    if (c.sheriff)  compo.push('1 Sheriff');
    if (c.engineer) compo.push('1 Ingénieur');
    return `<div class="prep-variant ${c.accent}">
      <div class="prep-variant-head"><strong>${m} joueurs</strong><span>${c.durationMin} min · ${c.missions} missions</span></div>
      <div class="prep-variant-compo">${compo.join(' · ')}</div>
    </div>`;
  }).join('');
  const steps = [
    'Choisir le format : <strong>Mode Cartes</strong> (paquet 8, 12 ou 16 j + défis + pancartes) ou <strong>Mode Téléphones</strong> (8 défis muraux seulement + pancartes, voir p. 9).',
    'Accrocher les défis dans leur salle : N°01–08 (8 j), N°01–12 (12 j), N°01–16 (16 j) en mode Cartes, ou uniquement les <strong>8 défis repérés Tél</strong> en mode Téléphones (Plan, p. 11).',
    'Poser une pancarte LIBRE sur la porte de chaque pièce, sauf la Grande Salle (dès 12 joueurs).',
    'Ouvrir la tablette : toucher <strong>Jouer</strong>, puis <strong>Jouer</strong> (mode Cartes : 8, 12 ou 16 j) ou <strong>Jouer avec les téléphones</strong> (salon QR code).',
    'Réunir les joueurs et rappeler les règles.',
    '<strong>Mode Cartes :</strong> distribuer les cartes face cachée. <strong>Mode Téléphones :</strong> faire scanner le QR code (ou utiliser « Copier le lien »).',
    'Reconnaissance des Impostors (dès 12 j) : yeux fermés en mode Cartes ; chacun voit ses complices sur son téléphone en mode Téléphones.',
    'Lancer le minuteur (ou démarrer le salon) : la partie commence.',
  ];
  add('Avant la partie', 'Préparer la partie', `
    <div class="prep-variants">${modeCards}</div>
    <p class="prep-option-bar">Options à 16 j : <strong>Ange gardien</strong> (Blanc remplace Gris) · <strong>Vampire</strong> (Pourpre remplace Écarlate) · <strong>Mode Téléphones</strong> (6 à 16 j, p. 9–10).</p>
    <ul class="checklist">${steps.map(s => `<li>${s}</li>`).join('')}</ul>`);

  // 2) Regles (clonees de l'onglet Regles — toutes variantes incluses)
  add('Règles', 'Rôles &amp; mise en place', '<div class="rules-container" id="livret-rules-page-1"></div>', 'Règles : rôles et mise en place');
  add('Règles · suite', 'Défis &amp; déroulement', '<div class="rules-container" id="livret-rules-page-2"></div>', 'Règles : défis et déroulement');
  add('Règles · fin', 'Morts &amp; fin de partie', '<div class="rules-container" id="livret-rules-page-3"></div>', 'Règles : morts et fin de partie');
  add('Règles', 'Règles spéciales', '<div class="sabotage-container" id="livret-sabotage-merged"></div>');

  // 3) Pendant la partie : le role du maitre du jeu (Mode Cartes)
  const during = [
    ['Missions', 'Les joueurs cochent eux-mêmes leurs missions sur la tablette. Les Impostors peuvent cocher au bluff : seules les missions des Crewmates comptent.'],
    ['Report', 'Un joueur découvre un mort et crie REPORT : tout le monde rejoint la salle de Meeting.'],
    ['Meeting et vote', "Le maître du jeu anime le débat puis le vote. Majorité simple ; en cas d'égalité ou si les SKIP l'emportent, personne n'est éliminé."],
    ['Éliminations', 'Toucher le joueur éliminé sur la tablette (Équipage). Si cela termine la partie, la tablette demande confirmation.'],
    ['Buzz', '3 par partie, un par joueur. Cocher un rond Buzz à chaque fois.'],
    ['Sheriff (12 & 16 j)', "Quand il élimine un Impostor ou le Vampire, cocher la balle. S'il vise un Crewmate, le rôle (et la balle) passe à la victime."],
    ['Sabotage (12 & 16 j)', "Deux par partie (un seul par Impostor), jamais pendant un meeting : l'Impostor fantôme le déclenche sur la tablette, 3 cases sont effacées. Pièce sabotée : pancarte côté rouge, 3 minutes."],
    ['Ange gardien (16 j)', "Option. Noter le joueur béni. Au vote suivant, s'il est le plus voté : annoncer « Protégé par l'Ange » et cocher la bénédiction."],
    ['Vampire (16 j)', "Option (remplace Écarlate). Peut éliminer jusqu'à 2 joueurs entre chaque meeting (1 max pour les autres Impostors). Compte comme un Impostor."],
    ['Fin de partie', 'La tablette annonce la victoire : missions terminées, Impostors éliminés, parité ou temps écoulé.'],
  ];
  add('Pendant la partie', 'Le rôle du maître du jeu', `
    <p class="during-ref">Mode Cartes (8, 12 ou 16 joueurs) · Pour une partie avec téléphones, voir pages 9 et 10.</p>
    <dl class="during compact">${during.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`, 'Pendant la partie (Mode Cartes)');

  // 4) Mode Telephones : Salon & missions (p. 9)
  const mgRows = LIVE_MINIGAME_LIST.map(mg => `<tr>
    <td><span class="mission-num ${MISSION_FLOOR_BY_ID[mg.num]}">${pad2(mg.num)}</span></td>
    <td>${mg.title}</td>
    <td>${mg.desc}</td>
  </tr>`).join('');
  add('Mode Téléphones', 'Salon &amp; missions', `
    <div class="live-summary-grid">
      <div class="prep-variant orange">
        <div class="prep-variant-head"><strong>6 à 16 joueurs</strong><span>16 par défaut · 40 min</span></div>
        <div class="prep-variant-compo">3 Impostors · Sheriff · Ingénieur (réglables + options Ange &amp; Vampire).</div>
      </div>
      <div class="prep-variant purple">
        <div class="prep-variant-head"><strong>Tirage 1 + 2</strong><span>3 missions / joueur</span></div>
        <div class="prep-variant-compo">1 mini-jeu téléphone (≤ 2 j) + 2 défis muraux (≤ 4 j), sans doublon entre Impostors.</div>
      </div>
      <div class="prep-variant blue">
        <div class="prep-variant-head"><strong>Matériel réduit</strong><span>8 défis à imprimer</span></div>
        <div class="prep-variant-compo">Pas de cartes ni fiche Quests : accrocher les 8 défis repérés Tél (p. 11).</div>
      </div>
    </div>
    <h3 class="livret-subh">Ouvrir et lancer le salon</h3>
    <ul class="live-steps">
      <li>Sur la tablette : toucher <strong>Jouer</strong> puis <strong>Jouer avec les téléphones</strong>. Si un salon est resté ouvert, choisir <strong>Reprendre</strong> ou <strong>Nouveau salon</strong> (qui l'efface).</li>
      <li>Les joueurs scannent le <strong>QR code</strong> avec leur appareil photo. Si un téléphone ne scanne pas, utiliser <strong>Copier le lien</strong>. En pleine partie, le bouton <strong>QR code</strong> le réaffiche : un joueur qui a fermé sa page retrouve sa place en rescannant.</li>
      <li>Chacun saisit son <strong>prénom</strong> (12 car. max) : il est chiffré par la clé du QR code. Tout le salon est <strong>effacé à la fermeture</strong>.</li>
      <li>Ajuster si besoin le nombre d'Impostors, la durée et les rôles spéciaux, puis toucher <strong>Lancer la partie</strong>.</li>
    </ul>
    <h3 class="livret-subh">Les 8 mini-jeux sur téléphone</h3>
    <table class="live-mg-table">
      <thead><tr><th>N°</th><th>Mini-jeu</th><th>Principe (jouable à une main, sans son)</th></tr></thead>
      <tbody>${mgRows}</tbody>
    </table>
    <p class="live-phys-note"><strong>8 défis physiques muraux à accrocher :</strong> N° 02, 03, 04, 07, 08, 10, 11 et 15 (4 Étage + 4 RDC, une salle distincte par défi, imprimables dans Impressions → Défis Tél). Les joueurs les valident avec le bouton <strong>Fait</strong>.</p>`, 'Mode Téléphones : salon et missions');

  // 5) Mode Telephones : En partie (p. 10)
  const duringLive = [
    ['Écran joueur', "Rôle masqué par défaut (« Toucher pour voir »), 3 missions (1 mini-jeu + 2 défis) et barre globale Équipage. Les Impostors (et le Vampire) voient leurs complices et peuvent valider leurs missions au bluff. Le lieu des défis n'est pas indiqué. Après une mission validée, 3 minutes de jeu avant la suivante."],
    ['Barre Équipage', "Visible en direct sur la tablette du MJ. Sur les téléphones, elle ne se met à jour qu'après chaque meeting : impossible de vérifier en direct si un suspect fait vraiment ses quêtes. La victoire par missions reste instantanée."],
    ['Report & Buzz', "Chaque joueur vivant dispose des boutons REPORT et BUZZ (3 Buzz max par partie, 1 par joueur, 60 s de recharge après un Buzz). L'alerte sonore et vibrante s'affiche en plein écran partout et verrouille les missions."],
    ['Meeting', "Le minuteur passe en pause. Après le vote, le MJ élimine si besoin le joueur choisi sur la tablette puis touche Terminer le meeting : le minuteur repart et la barre des téléphones s'actualise."],
    ['Éliminations', "Un joueur éliminé attend 3 minutes avant de devenir Fantôme : ses missions restent masquées et un compte à rebours s'affiche sur son écran. Passé ce délai, il peut finir ses missions en silence."],
    ['Sabotage', "Un Impostor (ou Vampire) fantôme le déclenche sur son téléphone, hors meeting : 3 missions validées sont annulées. 2 par partie, 1 par Impostor, un à la fois. 1 min après, l'Ingénieur, seul averti, a 3 min pour les refaire ; s'il échoue, les joueurs touchés l'apprennent et refont les leurs."],
    ['Ange gardien', "Option. Une fois éliminé, l'Ange choisit secrètement un joueur à bénir sur son téléphone : la tablette MJ affiche aussitôt le nom du joueur protégé pour le prochain vote."],
    ['Sheriff & Ingénieur', "Sheriff : tire depuis sa carte Rôle. Impostor : éliminé, plus de balle. Sinon le Sheriff meurt et la cible devient Sheriff (avec ses missions). Ingénieur : répare les sabotages. « Voir les rôles » : contrôle secret du MJ."],
    ['Fin de partie', "Victoire automatique sur la tablette et tous les téléphones (missions, Impostors éliminés, parité ou temps écoulé). Fermer le salon en fin de séance pour effacer les données."],
  ];
  add('Mode Téléphones', 'En partie', `
    <p class="during-ref">La tablette du MJ affiche le minuteur, la progression en direct, la grille des missions et la liste des joueurs.</p>
    <dl class="during compact">${duringLive.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`, 'Mode Téléphones : en partie');

  // 6) Plan des missions : les 16 missions par etage puis par salle, avec repere de mode + Tel
  const modeBadges = id => {
    const out = [];
    if (LIVE_PHYSICAL_DEFI_SET.has(id)) out.push('<span class="plan-mode mtel">Tél</span>');
    if (id > 8 && id <= 12) out.push('<span class="plan-mode m12">12+</span>');
    else if (id > 12) out.push('<span class="plan-mode m16">16</span>');
    return out.length ? `<span class="plan-badges">${out.join('')}</span>` : '';
  };
  const floorBlock = (floor, label) => {
    const rooms = [...new Set(MISSIONS_DATA.filter(m => MISSION_FLOOR_BY_ID[m.id] === floor).map(m => m.room))];
    return `<div class="plan-floor ${floor}">
      <div class="plan-floor-title">${label}</div>
      ${rooms.map(room => `<div class="plan-room">
        <div class="plan-room-name">${room}</div>
        ${MISSIONS_DATA.filter(m => m.room === room).map(m => `<div class="plan-line"><span class="mission-num ${floor}">${pad2(m.id)}</span><span class="plan-short">${DEFIS[m.id - 1].short}</span>${modeBadges(m.id)}</div>`).join('')}
      </div>`).join('')}
    </div>`;
  };
  add('Installation', 'Plan des missions', `
    <p class="plan-legend">
      <span class="plan-legend-row"><strong>Mode Cartes :</strong> N°01–08 (8 j) · <span class="plan-mode m12">12+</span> N°01–12 (12 j) · <span class="plan-mode m16">16</span> N°01–16 (16 j)</span>
      <span class="plan-legend-row"><strong>Mode Téléphones :</strong> accrocher uniquement les 8 défis <span class="plan-mode mtel">Tél</span> (les 8 autres sont des mini-jeux sur téléphone).</span>
    </p>
    <div class="plan">${floorBlock('etage', 'Étage')}${floorBlock('rdc', 'Rez-de-chaussée')}</div>`);

  // 7) Qui a quoi : 8 et 12 joueurs (p. 12), puis 16 joueurs (p. 13)
  const buildWhoTable = (m, cls = '') => {
    const cards = getCardSet(m).slice().sort((a, b) => a.color.name.localeCompare(b.color.name, 'fr'));
    const optNote = type => type === 'angel' ? '<small>Remplace Gris</small>'
                          : type === 'vampire' ? '<small>Remplace Écarlate</small>' : '';
    const rows = cards.map(c => `<tr>
        <td><span class="who-color"><i style="background:${c.color.hex}"></i>${c.color.name}</span></td>
        <td><span class="role-pill ${c.type}">${ROLE_LABEL[c.type]}</span>${optNote(c.type)}</td>
        <td class="who-missions">${c.missions.map(id => `<span class="mission-num ${MISSION_FLOOR_BY_ID[id]}">${pad2(id)}</span>`).join('')}</td>
      </tr>`).join('');
    return `<table class="who${cls ? ' ' + cls : ''}"><thead><tr><th>Couleur</th><th>Rôle</th><th>Missions</th></tr></thead><tbody>${rows}</tbody></table>`;
  };
  add('Mode Cartes · 8 &amp; 12 joueurs', 'Qui a quoi (8 &amp; 12 joueurs)', `
    <div class="who-block">
      <div class="who-subhead blue">8 joueurs · 8 missions · 20 min</div>
      ${buildWhoTable(8, 'compact')}
    </div>
    <div class="who-block">
      <div class="who-subhead orange">12 joueurs · 12 missions · 30 min</div>
      ${buildWhoTable(12, 'compact')}
    </div>`, 'Qui a quoi · 8 & 12 joueurs');

  add('Mode Cartes · 16 joueurs', 'Qui a quoi (16 joueurs)', `
    <div class="who-block">
      <div class="who-subhead pink">16 joueurs · 16 missions · 40 min · + options Ange &amp; Vampire</div>
      ${buildWhoTable(16, 'compact')}
    </div>`, 'Qui a quoi · 16 joueurs');

  const backCover = document.querySelector('#livret-book .livret-back-cover');
  if (backCover) backCover.id = `livret-p${pageNum}`;
  toc.push({ title: 'Aide-mémoire (au dos)', page: pageNum });
  container.innerHTML = html;

  // Sommaire
  const tocList = document.getElementById('livret-toc-list');
  if (tocList) {
    tocList.innerHTML = toc.map(e =>
      `<li><a href="#livret-p${e.page}"><span class="toc-title">${e.title}</span><span class="toc-page">p. ${e.page}</span></a></li>`).join('');
  }

  // Regles : sections de l'onglet Regles, avec tous les roles visibles dans le livret
  const tabRules = document.querySelector('#tab-rules');
  const allSections = tabRules ? Array.from(tabRules.querySelectorAll('.rules-section')) : [];
  const distribute = (targetId, indices) => {
    const target = container.querySelector('#' + targetId);
    if (!target) return;
    indices.forEach(i => {
      if (!allSections[i]) return;
      const clone = allSections[i].cloneNode(true);
      clone.querySelectorAll('.only-16').forEach(e => e.classList.remove('only-16'));
      target.appendChild(clone);
    });
  };
  distribute('livret-rules-page-1', [0, 1]);
  const sheriffTitle = container.querySelector('#livret-rules-page-1 .rules-role-card.sheriff .rules-role-title');
  if (sheriffTitle) sheriffTitle.innerHTML = 'SHERIFF <span class="role-mode-tag">12 &amp; 16 j</span>';
  const engTitle = container.querySelector('#livret-rules-page-1 .rules-role-card.engineer .rules-role-title');
  if (engTitle) engTitle.innerHTML = 'INGÉNIEUR <span class="role-mode-tag">16 j</span>';
  const angelTitle = container.querySelector('#livret-rules-page-1 .rules-role-card.angel .rules-role-title');
  if (angelTitle) angelTitle.innerHTML = 'ANGE GARDIEN <span class="role-mode-tag">option 16 j</span>';
  const vampireTitle = container.querySelector('#livret-rules-page-1 .rules-role-card.vampire .rules-role-title');
  if (vampireTitle) vampireTitle.innerHTML = 'VAMPIRE <span class="role-mode-tag">option 16 j</span>';
  const angelRole = container.querySelector('#livret-rules-page-1 .rules-role-card.angel .rules-role-text');
  if (angelRole) {
    angelRole.innerHTML = `Remplace la carte Gris (avec ses missions). L'<span class="kw-purple">ANGE</span> est un Crewmate. À sa mort, il protège discrètement un joueur au <strong>prochain vote</strong> (« Protégé par l'Ange »). <em>Une seule fois</em> par partie.`;
  }
  distribute('livret-rules-page-2', [2, 3]);
  distribute('livret-rules-page-3', [5, 6]);
  const memo = document.getElementById('livret-memo');
  const memoSrc = allSections[7] && allSections[7].querySelector('.rules-list');
  if (memo && memoSrc) {
    const memoClone = memoSrc.cloneNode(true);
    memoClone.querySelectorAll('.only-16').forEach(e => e.classList.remove('only-16'));
    const liveItem = document.createElement('li');
    liveItem.innerHTML = '<strong>Mode Téléphones :</strong> 1 mini-jeu + 2 défis muraux (8 défis repérés Tél). Barre équipage MAJ après chaque meeting · délai fantôme 3 min · Buzz 60 s de recharge.';
    memoClone.appendChild(liveItem);
    memo.replaceChildren(memoClone);
  }

  // Regles speciales : Fantome + Ingenieur (tous deux toujours presents dans le livret)
  const sabSrc = document.querySelector('#tab-sabotage .sabotage-container');
  const sabMerged = container.querySelector('#livret-sabotage-merged');
  if (sabSrc && sabMerged) {
    Array.from(sabSrc.querySelectorAll(':scope > .sabotage-card')).forEach(c => {
      if (c.classList.contains('only-16')) return;
      sabMerged.appendChild(c.cloneNode(true));
    });
  }
}

// Fiches Quests imprimables (3 pages : 8, 12 et 16 joueurs) : fiches des joueurs
// en secours si la partie se joue sans tablette. Pas de salle (les joueurs la decouvrent).
function buildQuestsPrintPage() {
  const container = document.getElementById('quests-print-container');
  if (!container) return;
  container.innerHTML = MODE_NUMBERS.map(mode => {
    const cfg = getModeConfig(mode);
    const rows = MISSIONS_DATA.filter(m => m.id <= cfg.missions).map(m => {
      const floor = MISSION_FLOOR_BY_ID[m.id];
      return `<div class="qp-row"><span class="mission-num ${floor}">${pad2(m.id)}</span><span class="qp-floor">${floor === 'etage' ? 'Étage' : 'RDC'}</span><span class="qp-boxes"><i></i><i></i><i></i></span></div>`;
    }).join('');
    const tools = [
      ['Buzz', 3],
      cfg.sheriff ? ['Balle du Sheriff', 1] : null,
      mode === ANGEL_MODE ? ["Bénédiction de l'Ange (option)", 1] : null,
      cfg.imp > 1 ? ['Sabotage', SABOTAGE_MAX] : null,
    ].filter(Boolean);
    return `
      <div class="print-page quests-page">
        <div class="print-page-label">FICHE QUESTS · ${mode} JOUEURS</div>
        <div class="qp">
          <div class="qp-head">
            <h2 class="qp-title">Missions de l'équipage</h2>
            <span class="qp-mode-pill ${cfg.accent}">${mode} joueurs · ${cfg.durationMin} min</span>
          </div>
          <p class="qp-intro">Cochez une case quand vous terminez une de vos missions. Les Impostors ne cochent pas.
            Victoire des Crewmates à <strong>${getCrewMissionTarget(cfg)} cases</strong>.</p>
          <div class="qp-rows">${rows}</div>
          <div class="qp-tools">${tools.map(([t, n]) => `<div class="qp-tool"><span>${t}</span><span class="qp-circles">${'<i></i>'.repeat(n)}</span></div>`).join('')}</div>
        </div>
      </div>`;
  }).join('');
}

// Impression de l'apercu : tout ce qui s'affiche s'imprime (format A4 sans
// marge, defini dans print-c.css). Un seul chemin pour tous les sous-onglets.
function printPages() {
  window.print();
}

// applyGameMode() appelle populateGrids/buildQuestSheet/buildDefis/buildLivret/
// buildPrintPages/buildDefisPrintPages avec filtrage selon le mode courant.
// Injection des regles speciales (clonees depuis #tab-sabotage) dans #tab-rules.
// On garde #tab-sabotage dans le DOM (cache de la sidebar) parce que c'est la
// source des pancartes utilisee par buildPancartesPrintPages.
function injectRulesSpeciales() {
  const anchor = document.getElementById('rules-speciales-anchor');
  const source = document.querySelector('#tab-sabotage .sabotage-container');
  if (!anchor || !source || anchor.hasChildNodes()) return;
  anchor.appendChild(source.cloneNode(true));
}

// Le Livret est integre comme sous-onglet de tab-impressions : on deplace
// le livret (#livret-book) depuis #tab-livret au boot.
function moveLivretToImpressions() {
  const target = document.getElementById('tab-livret-print');
  const livretSection = document.getElementById('tab-livret');
  if (!target || !livretSection || target.hasChildNodes()) return;
  const book = livretSection.querySelector('#livret-book');
  if (book) target.appendChild(book);
  // La section #tab-livret residuelle (vide + section-title) est cachee
  livretSection.style.display = 'none';
}

// ═══════════════════════════════════════════════════
// ACCUEIL ANIME : une petite scene vivante, jamais la meme
// ═══════════════════════════════════════════════════
// Demande de Fabrice (2026-11-03) : des personnages qui se deplacent, font des
// missions, un Impostor qui elimine, un fantome qui s'envole dans l'espace.
// Un « metteur en scene » tire au hasard ce que fait chacun : aller a une
// console et faire sa mission, flaner, s'arreter. L'Impostor fait semblant a
// une console et, de temps en temps seulement, choisit une victime au hasard ;
// elle s'envole en fantome puis revient plus tard en marchant depuis le bord.
// Rien ne tourne si l'appareil demande moins d'animations.
const CONSOLE_SVG = `<svg viewBox="0 0 60 82" aria-hidden="true">
  <rect x="24" y="64" width="12" height="16" fill="#5d6b82" stroke="${INK}" stroke-width="3"/>
  <rect x="6" y="6" width="48" height="60" rx="6" fill="#8fa3bf" stroke="${INK}" stroke-width="4"/>
  <rect x="13" y="13" width="34" height="22" rx="3" fill="#2b3d5c" stroke="${INK}" stroke-width="3"/>
  <path class="console-trace" d="M17 28 L23 22 L29 28 L35 19 L42 25" fill="none" stroke="#4fe36a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="19" cy="48" r="4" fill="#ff4d5e" stroke="${INK}" stroke-width="2.5"/>
  <circle cx="30" cy="48" r="4" fill="#ffd84d" stroke="${INK}" stroke-width="2.5"/>
  <circle cx="41" cy="48" r="4" fill="#4fd15a" stroke="${INK}" stroke-width="2.5"/>
</svg>`;

const SCENE_CONSOLES = [0.05, 0.47, 0.88];          // positions des consoles (part de la largeur)
const SCENE_CREW = ['#F1C40F', '#1ABC9C', '#9B59B6', '#2980B9'];
const SCENE_IMPOSTOR = '#CC1100';
const SCENE_DRIFT = ['#FF9B3D', '#4FD15A', '#FF6FB5', '#95A5A6', '#F1C40F'];

const rand = (a, b) => a + Math.random() * (b - a);
const pick = list => list[Math.floor(Math.random() * list.length)];

function renderAccueilScene() {
  const sky = document.getElementById('sky-layer');
  const scene = document.getElementById('accueil-scene');
  if (!sky || !scene) return;
  const stars = [[8, 12], [22, 30], [35, 8], [51, 20], [64, 34], [77, 10], [88, 26], [14, 46], [70, 48], [94, 40]];
  sky.innerHTML = stars.map(([x, y], i) =>
    `<span class="twinkle" style="left:${x}%;top:${y}%;animation-delay:${(i * 0.45).toFixed(2)}s"></span>`).join('');
  scene.innerHTML = `<div class="scene-ground"></div>`
    + SCENE_CONSOLES.map(x => `<div class="scene-console" style="left:${(x * 100).toFixed(1)}%">${CONSOLE_SVG}</div>`).join('');

  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const actors = [...SCENE_CREW.map(c => ({ color: c, impostor: false })), { color: SCENE_IMPOSTOR, impostor: true }]
    .map((a, i) => {
      const el = document.createElement('div');
      el.className = 'actor';
      el.innerHTML = `<div class="actor-body">${crewSVGc(a.color)}</div><span class="task-bar"><i></i></span>`;
      scene.appendChild(el);
      return { ...a, el, x: [0.2, 0.32, 0.64, 0.76, 0.42][i], busy: false, dead: false, cancel: null };
    });
  actors.forEach(a => place(a, a.x));
  if (reduced) return;

  actors.filter(a => !a.impostor).forEach(a => crewLife(a, actors));
  impostorLife(actors.find(a => a.impostor), actors);
  driftLoop(sky);
}

// Position en part de la largeur de la scene (hors limites pour entrer depuis un bord)
function place(a, x, clamp = true) {
  a.x = clamp ? Math.max(0, Math.min(0.92, x)) : x;
  a.el.style.left = `${(a.x * 100).toFixed(2)}%`;
}

// Attente interruptible (une elimination interrompt ce que fait la victime)
function wait(a, ms) {
  return new Promise(resolve => {
    const t = setTimeout(resolve, ms);
    a.cancel = () => { clearTimeout(t); resolve(); };
  });
}

// Marche jusqu'a x (part de la largeur), en se tournant dans le bon sens
async function walkTo(a, x, speed = rand(0.07, 0.11)) {
  x = Math.max(0, Math.min(0.92, x));
  const dist = Math.abs(x - a.x);
  if (dist < 0.01 || a.dead) return;
  a.el.querySelector('.actor-body').style.scale = x < a.x ? '-1 1' : '1 1';
  a.el.classList.add('walking');
  const from = a.el.style.left;
  place(a, x);
  const anim = a.el.animate([{ left: from }, { left: a.el.style.left }], { duration: (dist / speed) * 1000, easing: 'ease-in-out' });
  a.cancel = () => anim.cancel();
  try { await anim.finished; } catch { /* interrompu */ }
  a.el.classList.remove('walking');
}

// Mission a une console : la barre se remplit (l'Impostor fait semblant : pas de barre)
async function doTask(a, consoleX) {
  await walkTo(a, consoleX + 0.045);
  if (a.dead) return;
  a.el.querySelector('.actor-body').style.scale = '-1 1';   // face a la console
  const ms = rand(3000, 6500);
  if (!a.impostor) {
    a.el.style.setProperty('--task-ms', `${ms}ms`);
    a.el.classList.add('tasking');
  }
  a.el.classList.add('working');
  await wait(a, ms);
  a.el.classList.remove('tasking', 'working');
}

const consoleTaken = new Set();

// Un endroit ou flaner sans se coller aux autres ni se planter devant une console
function freeSpot(a, actors) {
  const others = actors.filter(o => o !== a && !o.dead).map(o => o.x);
  const blocked = [...others, ...SCENE_CONSOLES.map(c => c + 0.045)];
  for (let i = 0; i < 12; i++) {
    const x = rand(0.02, 0.92);
    if (blocked.every(b => Math.abs(b - x) > 0.09)) return x;
  }
  return a.x;
}
async function crewLife(a, actors) {
  await new Promise(r => setTimeout(r, rand(0, 2500)));
  for (;;) {
    if (a.dead) { await new Promise(r => setTimeout(r, 500)); continue; }
    const r = Math.random();
    const free = SCENE_CONSOLES.filter(c => !consoleTaken.has(c));
    if (r < 0.5 && free.length) {
      const c = pick(free);
      consoleTaken.add(c);
      await doTask(a, c);
      consoleTaken.delete(c);
    } else if (r < 0.85) {
      await walkTo(a, freeSpot(a, actors));
      await wait(a, rand(800, 3500));
    } else {
      await wait(a, rand(2000, 5000));
    }
  }
}

async function impostorLife(imp, actors) {
  await new Promise(r => setTimeout(r, rand(4000, 7000)));
  let nextKill = Date.now() + rand(14000, 24000);
  for (;;) {
    if (Date.now() < nextKill) {
      // En attendant : se promene ou fait semblant a une console
      const free = SCENE_CONSOLES.filter(c => !consoleTaken.has(c));
      if (Math.random() < 0.4 && free.length) {
        const c = pick(free);
        consoleTaken.add(c);
        await doTask(imp, c);
        consoleTaken.delete(c);
      } else {
        await walkTo(imp, freeSpot(imp, actors));
        await wait(imp, rand(1000, 3000));
      }
      continue;
    }
    const victims = actors.filter(v => !v.impostor && !v.dead);
    if (!victims.length) { nextKill = Date.now() + 5000; continue; }
    const v = pick(victims);
    // Rejoint la victime (elle peut bouger : on recale jusqu'a etre a cote)
    for (let i = 0; i < 4 && !v.dead && Math.abs(v.x - imp.x) > 0.06; i++) {
      await walkTo(imp, v.x + (imp.x > v.x ? 0.055 : -0.055), 0.12);
    }
    if (!v.dead && Math.abs(v.x - imp.x) <= 0.08) eliminate(v, imp, actors);
    await wait(imp, 900);
    await walkTo(imp, imp.x > 0.5 ? rand(0.0, 0.25) : rand(0.7, 0.92), 0.12);
    nextKill = Date.now() + rand(20000, 40000);
  }
}

// L'Impostor touche l'epaule : « pouf », la victime devient fantome et s'envole
function eliminate(v, imp, actors) {
  v.dead = true;
  // Fige la victime la ou elle est (meme en pleine marche), puis interrompt son action
  const scene = v.el.parentElement;
  const cur = parseFloat(getComputedStyle(v.el).left);
  if (v.cancel) v.cancel();
  place(v, cur / scene.clientWidth, false);
  v.el.classList.remove('walking', 'tasking', 'working');
  const puff = document.createElement('span');
  puff.className = 'scene-puff';
  puff.style.left = v.el.style.left;
  scene.appendChild(puff);
  puff.animate([{ opacity: 0, scale: .2 }, { opacity: 1, scale: 1, offset: .3 }, { opacity: 0, scale: 1.7 }], { duration: 900, easing: 'ease-out' })
    .finished.then(() => puff.remove());

  const ghost = v.el.cloneNode(true);
  ghost.className = 'actor scene-ghost';
  scene.appendChild(ghost);
  v.el.style.visibility = 'hidden';
  const spin = Math.random() < .5 ? -1 : 1;
  ghost.animate([
    { opacity: .75, transform: 'translate(0, 0) rotate(0deg)' },
    { opacity: 0, transform: `translate(${spin * rand(40, 120)}px, -62vh) rotate(${spin * 300}deg)` },
  ], { duration: 7000, easing: 'ease-in' }).finished.then(() => ghost.remove());

  // Ceux qui sont pres sursautent
  actors.filter(o => o !== v && o !== imp && !o.dead && Math.abs(o.x - v.x) < 0.3)
    .forEach(o => { o.el.classList.remove('startle'); void o.el.offsetWidth; o.el.classList.add('startle'); });

  // Revient plus tard, en marchant depuis un bord
  setTimeout(async () => {
    const fromLeft = Math.random() < .5;
    place(v, fromLeft ? -0.1 : 1.04, false);
    v.el.style.visibility = '';
    v.dead = false;
    await walkTo(v, rand(0.15, 0.8));
  }, rand(8000, 14000));
}

// Equipier ejecte qui traverse le ciel, de temps en temps, d'une autre couleur
function driftLoop(sky) {
  const go = () => {
    const d = document.createElement('div');
    d.className = 'sky-drifter';
    d.style.top = `${rand(8, 40).toFixed(1)}%`;
    d.innerHTML = crewSVGc(pick(SCENE_DRIFT));
    sky.appendChild(d);
    const ltr = Math.random() < .6;
    const turns = rand(1.5, 3) * (ltr ? 360 : -360);
    d.animate([
      { transform: `translate(${ltr ? -14 : 114}vw, 0) rotate(0deg)` },
      { transform: `translate(${ltr ? 114 : -14}vw, ${rand(-6, 8).toFixed(1)}vh) rotate(${turns}deg)` },
    ], { duration: rand(24000, 34000), easing: 'linear' }).finished.then(() => d.remove());
    setTimeout(go, rand(30000, 55000));
  };
  setTimeout(go, rand(2000, 6000));
}

// Apercu d'impression (iframe de l'onglet Impressions) : construit les pages
// du mode demande, n'affiche que le sous-onglet voulu, n'ecrit rien dans le
// stockage (la partie en cours n'est jamais touchee).
function bootPrintFrame() {
  document.body.classList.add('print-frame');
  applyGameMode();
  buildPancartesPrintPages();
  showTab('impressions');
  const sub = URL_PARAMS.get('apercu');
  showSubTab(PRINT_SUBTABS[sub] ? sub : 'tab-print');
  // Les pages font 210 mm : on reduit l'apercu sur petit ecran, pleine taille a l'impression
  const fit = () => { document.body.style.zoom = Math.min(1, (window.innerWidth - 16) / 824); };
  const notify = () => { try { parent.fitPrintFrame(); } catch {} };
  fit();
  window.addEventListener('resize', () => { fit(); notify(); });
  window.addEventListener('beforeprint', () => { document.body.style.zoom = 1; });
  window.addEventListener('afterprint', fit);
  // Hauteur a jour une fois les polices chargees
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => setTimeout(notify, 60));
}

// Plein ecran par defaut (demande de Fabrice). Un navigateur ne l'accorde
// qu'apres un geste : on le demande au premier clic. Une seule fois par
// chargement : si on en sort (F11, Echap), on n'y revient pas tout seul.
function enterFullscreenOnFirstClick() {
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!req) return;   // iPhone : pas de plein ecran pour une page
  document.addEventListener('click', function pleinEcran(e) {
    // Pas en touchant un champ de saisie : le changement d'affichage gênerait le clavier
    if (e.target.closest('input, label, textarea, select')) return;
    document.removeEventListener('click', pleinEcran);
    const already = document.fullscreenElement || document.webkitFullscreenElement
      || (window.innerHeight === screen.height && window.innerWidth === screen.width);   // F11 deja actif
    if (!already) Promise.resolve(req.call(el)).catch(() => {});
  });   // après le son et l'écran allumé, qui ont besoin du même toucher
}

injectRulesSpeciales();
moveLivretToImpressions();
if (IS_PRINT_FRAME) {
  bootPrintFrame();
} else {
  if (!IS_DEV_FRAME) enterFullscreenOnFirstClick();
  renderModeButtons();
  renderThemeSwitches();
  if (!IS_DEV_FRAME) renderAccueilScene();
  applyGameMode();
  buildPancartesPrintPages();
  initTrackers();
  initQuestSheetListeners();
  loadTimerMode();
  loadTimerState();
  initCardClicks();
  document.getElementById('print-frame')?.addEventListener('load', fitPrintFrame);
  window.addEventListener('resize', fitCardsGrid);
  document.fonts?.ready.then(fitCardsGrid);   // le titre change de hauteur avec sa police

  // Au chargement initial : la classe on-accueil est deja pre-appliquee dans
  // le HTML pour eviter un flash entre le rendu initial et le boot JS. On la
  // retire si la section active n'est plus l'accueil (cas edge).
  if (!document.querySelector('#tab-accueil.active')) {
    document.body.classList.remove('on-accueil');
  }
}
