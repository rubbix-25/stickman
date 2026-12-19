// ====================================================================
// Les boss
//   type A : une tête géante collée à droite, qui rit et tire des lasers
//            (par les yeux ou par la bouche) ;
//   type B : une tête qui se glisse 3 s dans un coin au hasard et lance une onde
//            rouge (blesse) ou, rarement, violette (efface les plateformes) ;
//   type C : un dragon à trois têtes qui crache de grosses boules de feu.
//
// Rien n'est envoyé sur le réseau, à part les dégâts et la victoire : le type, les
// personnes, les expressions et les attaques se déduisent de la graine du monde et
// du temps de jeu. Tout le monde voit donc exactement la même chose.
//
// Les photos viennent de liste.json ("boss" : une entrée par personne, avec ses images
// et leurs rôles). Sans photos (lien sans code), on dessine un visage simple.
// ====================================================================

// Valeurs réglables dans reglages.js (avec, ici, celles à prendre si elles manquent)
const R_BOSS = (window.REGLAGES || {}).boss || {};
const nombre = (x, defaut, min = 0) => (typeof x === "number" && isFinite(x) && x >= min ? x : defaut);
const BOSS_ACTIFS = R_BOSS.actifs !== false;   // false : pas de boss, sauf avec &boss=A, B ou C dans le lien (en local)
const BOSS_VIES = Math.round(nombre(R_BOSS.vies, 10, 1));     // tirs pour battre un boss (type C : pour chaque tête)
const BOSS_PREMIER_S = nombre(R_BOSS.premierS, 27);          // le premier arrive après X s
const BOSS_DELAI_S = nombre(R_BOSS.entreDeuxS, 60);          // puis X s après chaque victoire
const BOSS_ORDRE = (String(R_BOSS.ordre || "").toUpperCase().match(/[ABC]/g) || ["A", "B", "C"]).join("");
const BOSS_ARRIVEE_S = 1.5;            // types A et C : ils glissent depuis la droite

// Type A
const A_VISAGE = 330;                  // hauteur du visage (front -> menton)
const A_OUVERTURE = 66;                // ouverture max de la mâchoire
const A_PREMIERE_ATTAQUE_S = 6, A_INTERVALLE_S = 15;
const A_ALERTE_S = 1.6;                // points rouges avant le laser
const A_LASER_S = 5;
const A_LASER_VIES_MAX = 2;            // vies qu'un laser peut retirer (2 s d'invincibilité entre deux)
const LASER_EPAISSEUR = 84;            // épaisseur dessinée
const LASER_TOUCHE = LASER_EPAISSEUR * 0.85; // zone qui fait mal (le halo du bord ne blesse pas)
const A_HAUTEUR_BOUCHE = 40;           // le laser de la bouche vise les joueurs restés au sol
const EXPRESSION_S = 2.2;              // entre les attaques, il change d'expression

// Type B
const B_VISAGE = 125;
const B_GLISSE_S = 0.6;                // il entre en glissant depuis le bord de l'écran...
const B_PLACE_S = 3;                   // ... reste en place...
const B_SORTIE_S = 0.5;                // ... et repart par où il est venu
const B_VISIBLE_S = B_GLISSE_S + B_PLACE_S + B_SORTIE_S, B_CACHE_S = 0.8;
const B_ONDE_A_S = B_GLISSE_S + 1.1;   // moment du lancer de l'onde (une fois en place)
const B_RECUL = 360;                   // distance parcourue en glissant
const B_ONDE_S = 1.8;                  // durée de l'onde rouge (elle s'arrête au centre de l'écran)
const B_ONDE_EPAISSEUR = 18;
const B_VIOLETTE_SUR = 20;             // environ une onde sur 20 est violette
const B_VIOLETTE_VITESSE = 600;
const B_COINS = [[115, 110], [885, 110], [115, 400], [885, 400]]; // x à l'écran, hauteur

// Type C
const C_VISAGE = 112;
const C_TETES = [[765, 400], [680, 240], [775, 95]];
const C_CORPS = { x: 1020, y: 175, rx: 150, ry: 175 };
const C_CADENCE_S = 3;                 // premier dragon : une boule toutes les 3 s par tête (en décalé)

// Chaque boss attaque 15 % plus vite que le boss précédent du même type, avec un plafond
// (A : un laser au plus toutes les 7,5 s ; B : un passage au plus toutes les 2,85 s ;
// C : une boule au plus toutes les 0,25 s par tête).
const BOSS_ACCELERATION = 1 + nombre(R_BOSS.accelerationPct, 15) / 100;
const VITESSE_MAX = { A: 2, B: 2, C: 12 };
// combien de fois plus vite que le premier boss de son type va le boss n° k
function vitesseBoss(k) {
  const type = planBoss(k).type;
  let n = 0;
  for (let j = 0; j < k; j++) if (planBoss(j).type === type) n++;
  return Math.min(VITESSE_MAX[type], BOSS_ACCELERATION ** n);
}
const cadenceC = k => C_CADENCE_S / vitesseBoss(k);
const C_BOULE_VITESSE = 150;
const C_BOULE_RAYON = 30;              // 5 fois les balles des drones
const C_BOULE_DUREE_S = 9;

// Visage dessiné, si on n'a pas les photos
const VISAGE_DEFAUT = {
  yeux: [{ x: 0.38, y: 0.42, l: 0.12, h: 0.05 }, { x: 0.62, y: 0.42, l: 0.12, h: 0.05 }],
  bouche: { x: 0.5, y: 0.72, l: 0.26, h: 0.06 },
  haut: 0.14, bas: 0.9, gauche: 0.16, droite: 0.84, peau: "#e2b48a",
};
const RIRE_PAS_S = 0.28;                // une syllabe toutes les 0,28 s 
const RIRES = { ha: "HA HA HA HA", he: "HE HE HE HE", ho: "HO HO HO HO" };

// ---------- Les personnes ----------
let equipeBoss = [];   // [{ images: [{ fichier, visage }], roles: { yeux: [n], ... }, repos: [n] }]

function chargerEquipeBoss(liste, enregistrer) {
  equipeBoss = [];
  for (const p of Array.isArray(liste) ? liste : []) {
    const images = [], numero = new Map();
    (p.images || []).forEach((im, n) => {
      const visage = enregistrer(im);          // vérifie l'image et la rend disponible
      if (visage) { numero.set(n, images.length); images.push({ fichier: im.fichier, visage }); }
    });
    if (!images.length) continue;
    const roles = {}, pris = new Set();
    for (const r of ["yeux", "bouche", "ha", "he", "ho"]) {
      roles[r] = ((p.roles || {})[r] || []).filter(n => numero.has(n)).map(n => numero.get(n));
      roles[r].forEach(n => pris.add(n));
    }
    const repos = images.map((_, n) => n).filter(n => !pris.has(n));
    // sons (mp3) : joués quand la personne change d'expression
    const sons = (Array.isArray(p.sons) ? p.sons : []).filter(s => s && /^[a-z0-9_-]{1,60}\.mp3$/.test(s.fichier)).map(s => ({ fichier: s.fichier, v: String(s.v) }));
    equipeBoss.push({ images, roles, repos, sons, prochainSon: 0 });
  }
}

// On charge les images petit à petit dès l'entrée dans le jeu, pour qu'elles soient
// prêtes quand un boss arrive
async function prechargerBoss() {
  for (const p of equipeBoss) for (const s of p.sons) chargerSon(s.fichier, s.v);   // les sons sont petits
  for (const p of equipeBoss) for (const im of p.images) {
    imageTete(im.fichier);
    await new Promise(r => setTimeout(r, 60));
  }
}

// ---------- Tirages au sort (identiques pour tous) ----------
// En local seulement, pour tester : &boss=A (ou B, C) force le type, &onde=violette l'onde
const bossForce = () => EN_LOCAL && /^[abc]$/i.test(params.get("boss") || "") ? params.get("boss").toUpperCase() : "";
const ondeForcee = () => EN_LOCAL && params.get("onde") === "violette";

function melanger(n, ...graine) {
  const l = Array.from({ length: n }, (_, i) => i), r = aleatoire(hachage(...graine));
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  return l;
}
// Les types suivent l'ordre de reglages.js (A, B, C, A... par défaut). Les personnes
// tournent aussi, dans un ordre tiré au sort à chaque partie : chaque boss prend les
// suivantes (1, ou 3 pour un dragon). Avec assez de monde, deux boss qui se suivent
// n'ont donc jamais quelqu'un en commun, et un dragon jamais une tête du précédent.
function planBoss(k) {
  const force = bossForce(), type = force || BOSS_ORDRE[k % BOSS_ORDRE.length], n = equipeBoss.length;
  if (!n) return { type, qui: [null, null, null] };
  const ordre = melanger(n, monde.graine, 502);
  let debut = 0;   // chaque boss prend les personnes suivantes (1 par tête)
  for (let j = 0; j < k; j++) debut += (force || BOSS_ORDRE[j % BOSS_ORDRE.length]) === "C" ? 3 : 1;
  return { type, qui: (type === "C" ? [0, 1, 2] : [0]).map(i => equipeBoss[ordre[(debut + i) % n]]) };
}
// Nombre de 0 à n - 1, identique pour tous (passe par aleatoire() : les derniers chiffres
// de hachage() seuls se suivent trop pour un pile ou face)
const tirage = (n, ...graine) => Math.floor(aleatoire(hachage(monde.graine, ...graine))() * n);
const choisir = (liste, ...graine) => liste[tirage(liste.length, ...graine)];

// Pour un boss donné, chaque personne n'utilise que 3 de ses photos, tirées au sort :
// une pour attaquer, une pour rire, et une autre.
function trio(p, k) {
  if (!p) return { attaque: null, rire: null, autre: null };
  const toutes = p.images.map((_, i) => i), pris = [], qui = equipeBoss.indexOf(p);
  const tirer = (liste, n) => {
    let l = liste.filter(i => !pris.includes(i));
    if (!l.length) l = toutes.filter(i => !pris.includes(i));
    if (!l.length) l = toutes;
    const i = choisir(l, k, qui, n, 60); pris.push(i);
    return p.images[i];
  };
  const r = p.roles;
  return { attaque: tirer([...new Set([...r.yeux, ...r.bouche])], 0), rire: tirer([...new Set([...r.ha, ...r.he, ...r.ho])], 1), autre: tirer(toutes, 2) };
}
// Entre deux attaques : une fois sur deux il rit, sinon il change de tête
function expression(p, t, a, b) {
  const n = Math.floor(t / EXPRESSION_S), dans = t - n * EXPRESSION_S, x = trio(p, a);
  if (tirage(2, a, b, n, 61) === 0) {
    const rire = ["ha", "he", "ho"][tirage(3, a, b, n, 62)];
    return { image: x.rire, rire: RIRES[rire], dans, duree: EXPRESSION_S,
             ouverture: dans < EXPRESSION_S - 0.3 ? 0.15 + 0.6 * Math.abs(Math.sin(dans * 8)) : 0 };
  }
  return { image: n % 2 ? x.attaque : x.autre, dans, ouverture: 0 };
}
// Une nouvelle expression peut faire parler la personne (voir sonsBoss) : clé unique par expression
const voixExpression = (p, t, a, b) => ({ p, cle: "voix" + a + ":" + b + ":" + Math.floor(t / EXPRESSION_S) });

// ---------- Vies ----------
// Les dégâts sont comptés par tête : numéro de boss x 3 + numéro de tête (0 pour A et B)
const cleVie = (k, i) => k * 3 + i;
const viesTete = (k, i) => Math.max(0, BOSS_VIES - (monde.degats.get(cleVie(k, i)) || 0));
const bossBattu = k => (planBoss(k).type === "C" ? [0, 1, 2] : [0]).every(i => viesTete(k, i) === 0);

// ---------- Où en est-on des boss au temps de jeu T ? ----------
// La fin d'un combat dépend des joueurs : elle est connue par le message "boss vaincu".
function infosBoss(T) {
  const cam = cameraA(T);
  if (monde.phase !== "jeu" || !(BOSS_ACTIFS || bossForce())) return { cam, combat: -1 };
  let depuis = 0;   // référence pour la barre de temps (début de partie ou dernière victoire)
  let debut = BOSS_PREMIER_S * 1000;
  for (let k = 0; ; k++) {
    if (T < debut) return { cam, combat: -1, prochain: k, depuis, arrivee: debut };
    const fin = monde.morts.get(k);
    if (fin === undefined || T < fin) return { cam, combat: k, debut };
    depuis = fin;
    debut = fin + BOSS_DELAI_S * 1000;
  }
}

// Place une tête : son visage a la hauteur voulue, et son point (px, py) de l'image
// (de 0 à 1) tombe en (x, y) dans le monde.
function placerTete(image, hauteur, x, y, px, py) {
  const v = (image && image.visage) || VISAGE_DEFAUT;
  const S = hauteur / Math.max(0.12, v.bas - v.haut);
  const x0 = x - px(v) * S, yHaut = y + py(v) * S;
  const en = (u, w) => ({ x: x0 + u * S, y: yHaut - w * S });
  return {
    fichier: image && image.fichier, v, S, x0, yHaut,
    yeux: v.yeux.map(o => ({ ...en(o.x, o.y), l: o.l * S, h: o.h * S })),
    bouche: { ...en(v.bouche.x, v.bouche.y), l: v.bouche.l * S, h: v.bouche.h * S },
    // ovale du visage : reçoit les tirs, et blesse qui le touche
    cx: x0 + (v.gauche + v.droite) / 2 * S, cy: yHaut - (v.haut + v.bas) / 2 * S,
    rx: Math.max(hauteur * 0.36, (v.droite - v.gauche) / 2 * S), ry: hauteur / 2 * 1.1,
  };
}
const centreVisage = [v => (v.gauche + v.droite) / 2, v => (v.haut + v.bas) / 2];

// Tout l'état du boss au temps T : têtes, attaques en cours. null s'il n'y en a pas.
function etatBoss(T, infos = infosBoss(T)) {
  if (infos.combat < 0) return null;
  const k = infos.combat, t = (T - infos.debut) / 1000, plan = planBoss(k);
  const b = { k, t, T, cam: infos.cam, type: plan.type, tetes: [], cous: [], ondes: [], boules: [], laser: null, corps: null };
  ({ A: etatA, B: etatB, C: etatC })[plan.type](b, plan.qui, infos);
  return b;
}

// --- Type A ---
function attaqueA(k, t) {
  const u = t - A_PREMIERE_ATTAQUE_S;
  if (u < 0) return null;
  const intervalle = A_INTERVALLE_S / vitesseBoss(k);   // 15 s, puis de plus en plus court
  const j = Math.floor(u / intervalle), dans = u - j * intervalle;
  if (dans > A_ALERTE_S + A_LASER_S) return null;
  return { cle: "laser" + k + ":" + j, j, source: tirage(2, k, j, 99) ? "bouche" : "yeux", t: dans, actif: dans >= A_ALERTE_S };
}
function etatA(b, [p]) {
  const att = attaqueA(b.k, b.t);
  const ex = att
    ? { image: trio(p, b.k).attaque, dans: att.t,
        ouverture: att.source !== "bouche" ? 0 : att.actif ? 1 : 0.45 + 0.55 * Math.abs(Math.sin(att.t * 11)) }
    : expression(p, b.t, b.k, 0);
  const arrivee = Math.min(1, b.t / BOSS_ARRIVEE_S);
  // le bord droit du visage touche le bord droit de l'écran ; mâchoire grande ouverte,
  // le milieu de la bouche est à hauteur des joueurs restés au sol
  const g = placerTete(ex.image, A_VISAGE, b.cam + VUE_L + (1 - arrivee) * 500, A_HAUTEUR_BOUCHE + A_OUVERTURE / 2,
                       v => v.droite, v => v.bouche.y);
  b.tetes.push({ ...g, ...ex, ouvertureMax: A_OUVERTURE, echelle: 1, alpha: 1, touchable: arrivee >= 1, blesse: arrivee >= 1,
                 voix: att ? null : voixExpression(p, b.t, b.k, 0) });
  if (att) b.laser = { ...att, rayons: att.source === "yeux" ? g.yeux : [{ x: g.bouche.x, y: A_HAUTEUR_BOUCHE }] };
}

// --- Type B ---
function apparitionB(k, n) {
  let coin = tirage(4, k, 70);
  for (let i = 1; i <= n; i++) coin = (coin + 1 + tirage(3, k, i, 71)) % 4; // jamais deux fois de suite
  return { coin: B_COINS[coin], violette: ondeForcee() ? n % 3 === 1 : tirage(B_VIOLETTE_SUR, k, n, 72) === 0 };
}
const B_PERIODE_S = B_VISIBLE_S + B_CACHE_S;
function etatB(b, [p]) {
  const tB = b.t * vitesseBoss(b.k);   // son temps à lui : tout son cycle s'accélère
  const n = Math.floor(tB / B_PERIODE_S), u = tB - n * B_PERIODE_S;
  if (u >= B_VISIBLE_S) return;
  const { coin, violette } = apparitionB(b.k, n), x = b.cam + coin[0], y = coin[1];
  const tire = u >= B_ONDE_A_S, rire = ["ha", "he", "ho"][tirage(3, b.k, n, 73)];
  // dehors : 1 = caché derrière le bord le plus proche, 0 = en place
  const entree = Math.min(1, u / B_GLISSE_S), sortie = Math.max(0, (u - B_GLISSE_S - B_PLACE_S) / B_SORTIE_S);
  const dehors = (1 - entree) ** 3 + sortie ** 3, cote = coin[0] < VUE_L / 2 ? -1 : 1;
  const enPlace = entree >= 1 && sortie <= 0, tRire = u - B_GLISSE_S * 0.6;
  const x3 = trio(p, b.k);
  const g = placerTete(x3[tire ? "attaque" : n % 2 ? "autre" : "rire"], B_VISAGE, x + cote * dehors * B_RECUL, y, ...centreVisage);
  b.tetes.push({ ...g, dans: tire ? u - B_ONDE_A_S : u, rire: RIRES[rire], duree: B_VISIBLE_S - B_SORTIE_S, tRire,
    ouverture: tire ? 1 : 0.2 + 0.6 * Math.abs(Math.sin(u * 9)), ouvertureMax: B_VISAGE * 0.2, echelle: 1, alpha: 1,
    touchable: dehors < 0.3, blesse: enPlace, voix: tire ? null : { p, cle: "voix" + b.k + ":b:" + n } });
  if (tire && !violette) {
    const rmax = Math.hypot(VUE_L / 2 - coin[0], VUE_H / 2 - SOL_MARGE - coin[1]), f = (u - B_ONDE_A_S) / B_ONDE_S;
    if (f <= 1) b.ondes.push({ cle: "onde" + b.k + ":" + n, x, y, r: rmax * f, reste: 1 - f });
  }
}
// Ondes violettes récentes : elles traversent tout l'écran et effacent les plateformes
// qu'elles touchent (l'effet reste après la mort du boss).
function ondesViolettes(T) {
  const l = [];
  if (monde.phase !== "jeu" || !(BOSS_ACTIFS || bossForce())) return l;
  let debut = BOSS_PREMIER_S * 1000;
  for (let k = 0; T >= debut; k++) {
    const fin = monde.morts.get(k) ?? Infinity;
    if (planBoss(k).type === "B") {
      const v = vitesseBoss(k), dernier = Math.floor((Math.min(T, fin) - debut) / 1000 * v / B_PERIODE_S);
      for (let n = Math.max(0, dernier - 12); n <= dernier; n++) {
        const t0 = debut + (n * B_PERIODE_S + B_ONDE_A_S) / v * 1000, age = (T - t0) / 1000;
        if (age < 0 || t0 >= fin || age > 45) continue;
        const { coin, violette } = apparitionB(k, n);
        if (violette) { const cam = cameraA(t0); l.push({ cle: "violette" + k + ":" + n, x: cam + coin[0], y: coin[1], r: age * B_VIOLETTE_VITESSE, bord: cam + VUE_L + 60 }); }
      }
    }
    if (fin === Infinity) break;
    debut = fin + BOSS_DELAI_S * 1000;
  }
  return l;
}
function plateformeEffacee(p, violettes) {
  return violettes.some(o => p.x < o.bord &&
    Math.hypot(Math.max(p.x, Math.min(o.x, p.x + p.w)) - o.x, p.y - o.y) < o.r);
}

// --- Type C ---
function teteC(i, t, cam) {
  const arrivee = Math.min(1, t / BOSS_ARRIVEE_S), [x, y] = C_TETES[i];
  return { x: cam + x + Math.sin(t * 0.9 + i * 2.1) * 22 + (1 - arrivee) * 450, y: y + Math.sin(t * 1.3 + i * 1.7) * 18, arrivee };
}
function etatC(b, qui, infos) {
  const pret = b.t >= BOSS_ARRIVEE_S;
  b.corps = { cx: b.cam + C_CORPS.x + (1 - Math.min(1, b.t / BOSS_ARRIVEE_S)) * 450, cy: C_CORPS.y, rx: C_CORPS.rx, ry: C_CORPS.ry, touchable: pret, blesse: pret };
  for (let i = 0; i < 3; i++) {
    const pos = teteC(i, b.t, b.cam);
    // tête tuée : elle disparaît, son cou se rétracte, et elle ne tire plus
    const mort = monde.tetesMortes.get(cleVie(b.k, i)), tMort = mort === undefined ? Infinity : (mort - infos.debut) / 1000;
    const vivante = b.t < tMort;
    b.cous.push({ x: pos.x, y: pos.y, reste: vivante ? 1 : Math.max(0, 1 - (b.t - tMort) / 0.7) });
    // u : temps depuis le dernier tir de cette tête ; elle ouvre la bouche juste avant
    // la bouche s'ouvre "ouvre" s avant le tir et se referme en "ferme" s (plus court si le dragon tire vite)
    const cad = cadenceC(b.k), ouvre = Math.min(0.6, cad * 0.5), ferme = Math.min(0.35, cad * 0.3);
    const depuis = b.t - 2.5 - i * cad / 3, n = Math.floor(depuis / cad), u = depuis - n * cad;
    const avant = cad - u, crache = depuis > -ouvre && (avant < ouvre || (n >= 0 && u < ferme));
    const ex = crache
      ? { image: trio(qui[i], b.k).attaque, dans: avant < ouvre ? ouvre - avant : ouvre + u, ouverture: avant < ouvre ? 1 - avant / ouvre : 1 - u / ferme }
      : expression(qui[i], b.t + i * 0.7, b.k, i + 1);
    if (vivante) b.tetes.push({ i, ...placerTete(ex.image, C_VISAGE, pos.x, pos.y, ...centreVisage), ...ex, ouvertureMax: C_VISAGE * 0.22, echelle: 1, alpha: 1, touchable: pret, blesse: pret, cornes: true,
                               voix: crache ? null : voixExpression(qui[i], b.t + i * 0.7, b.k, i + 1) });
    // ses boules encore en vol
    for (let m = n; m >= 0; m--) {
      const age = depuis - m * cad;
      if (age > C_BOULE_DUREE_S) break;
      const ts = b.t - age;
      if (ts > tMort) continue;
      const o = teteC(i, ts, cameraA(infos.debut + ts * 1000));
      const a = Math.PI + (tirage(1000, b.k, i, m, 81) / 1000 - 0.5) * 2.8;  // ± 80° autour de la gauche
      const boule = { cle: "feu" + b.k + ":" + i + ":" + m, x: o.x - 30 + Math.cos(a) * C_BOULE_VITESSE * age, y: o.y - 35 + Math.sin(a) * C_BOULE_VITESSE * age, a, age };
      if (boule.y > C_BOULE_RAYON * 0.4 && boule.y < VUE_H + 20 && boule.x > b.cam - 40) b.boules.push(boule);
    }
  }
}

// ---------- Ce qui blesse un joueur ----------
const dansOvale = (o, x, y, marge = 0) => ((x - o.cx) / (o.rx + marge)) ** 2 + ((y - o.cy) / (o.ry + marge)) ** 2 < 1;

// j = { x0, x1, y0, y1 } (une des zones du joueur : corps ou morceau de tête). Renvoie les coups reçus : { cle, max }
// (max : vies que ce coup peut retirer en tout).
function coupsBoss(b, j) {
  const coups = [];
  const proche = (x, y) => [Math.max(j.x0, Math.min(x, j.x1)), Math.max(j.y0, Math.min(y, j.y1))];
  for (const o of [...b.tetes, ...(b.corps ? [b.corps] : [])]) {
    if (o.blesse && dansOvale(o, ...proche(o.cx, o.cy), -4)) coups.push({ cle: "contact", max: Infinity });
  }
  if (b.laser && b.laser.actif && b.laser.rayons.some(s => j.x0 < s.x && j.y0 < s.y + LASER_TOUCHE / 2 && j.y1 > s.y - LASER_TOUCHE / 2)) {
    coups.push({ cle: b.laser.cle, max: A_LASER_VIES_MAX });
  }
  for (const o of b.ondes) {
    const [px, py] = proche(o.x, o.y), min = Math.hypot(px - o.x, py - o.y);
    const max = Math.hypot(Math.max(Math.abs(j.x0 - o.x), Math.abs(j.x1 - o.x)), Math.max(Math.abs(j.y0 - o.y), Math.abs(j.y1 - o.y)));
    if (min < o.r + B_ONDE_EPAISSEUR / 2 && max > o.r - B_ONDE_EPAISSEUR / 2) coups.push({ cle: o.cle, max: 1 });
  }
  for (const f of b.boules) {
    const [px, py] = proche(f.x, f.y);
    if (Math.hypot(px - f.x, py - f.y) < C_BOULE_RAYON * 0.85) coups.push({ cle: f.cle, max: 1, boule: true });
  }
  return coups;
}
// Un tir de joueur en (x, y) touche-t-il le boss ? Renvoie le numéro de la tête touchée,
// -1 pour le corps du dragon (il arrête les tirs sans rien perdre), ou null.
function toucheBoss(b, x, y) {
  const g = b.tetes.find(o => o.touchable && dansOvale(o, x, y));
  if (g) return g.i || 0;
  return b.corps && b.corps.touchable && dansOvale(b.corps, x, y) ? -1 : null;
}

// ---------- Dessin ----------
// v = { ctx, e, sx, sy, maintenant } : e = pixels par unité, sx / sy = monde -> écran
function dessinerBoss(b, v, arretees) {
  if (b.type === "C") dessinerDragon(b, v);
  for (const o of b.ondes) dessinerOnde(v, o, "255, 40, 40", o.reste);
  for (const g of b.tetes) dessinerTeteBoss(g, v);
  if (b.laser) dessinerAttaqueA(b, v);
  for (const f of b.boules) if (!arretees.has(f.cle)) dessinerFeu(v, f);
  dessinerVieBoss(b, v);
}

function dessinerTeteBoss(g, v) {
  const { ctx, e, sx, sy } = v, S = g.S * e;
  // changement d'expression : petit « pop »
  const pop = g.dans !== undefined && g.dans < 0.16 ? 1 - 0.06 * Math.sin(g.dans / 0.16 * Math.PI) : 1;
  const tremble = g.ouverture > 0 ? Math.sin(v.maintenant / 45) * 2.5 * e : 0;
  ctx.save();
  ctx.globalAlpha = g.alpha;
  const X0 = sx(g.cx), Y0 = sy(g.cy);
  ctx.translate(X0, Y0 + tremble); ctx.scale(g.echelle * pop, g.echelle * pop); ctx.translate(-X0, -Y0);
  if (g.cornes) dessinerCornes(g, v);
  const X = sx(g.x0), Y = sy(g.yHaut), photo = g.fichier ? imageTete(g.fichier) : null;
  const ecart = g.ouverture * g.ouvertureMax * e;
  if (photo) dessinerMarionnette(ctx, photo, g.v, X, Y, S, ecart, g.ouverture, e * Math.max(0.4, g.S / 600));
  else dessinerVisageSimple(ctx, g.v, X, Y, S, ecart);
  ctx.restore();
  if (g.rire) dessinerRire(g, v);
}

// « HA HA HA HA » : les syllabes sautent l'une après l'autre à côté de la tête
function dessinerRire(g, v) {
  const { ctx, e, sx, sy } = v, t = g.tRire ?? g.dans, mots = g.rire.split(" ");
  const taille = Math.max(22, Math.min(64, g.ry * 0.36)) * e, gauche = sx(g.cx - g.rx) > sx(0) + 0 && g.cx - v.cam > VUE_L / 2;
  ctx.save();
  ctx.font = "900 " + Math.round(taille) + "px system-ui, sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
  mots.forEach((m, i) => {
    const u = t - i * RIRE_PAS_S; if (u < 0) return;
    const grand = 1 + 0.5 * Math.max(0, 1 - u / 0.15), fin = Math.max(0, Math.min(1, (g.duree - t) / 0.3));
    const pas = taille * 1.75, sens = gauche ? -1 : 1;
    const x = sx(g.cx + sens * (g.rx + 20)) + sens * taille * 0.7 + sens * (gauche ? mots.length - 1 - i : i) * pas;
    const y = sy(g.cy + g.ry * 0.35) - Math.abs(Math.sin(u * 8)) * taille * 0.25 + (i % 2 ? taille * 0.3 : 0);
    ctx.save(); ctx.globalAlpha = fin; ctx.translate(x, y); ctx.rotate((i % 2 ? 1 : -1) * 0.12); ctx.scale(grand, grand);
    ctx.strokeStyle = "#1b1b1b"; ctx.lineWidth = taille * 0.2; ctx.strokeText(m, 0, 0);
    ctx.fillStyle = "#ffd23f"; ctx.fillText(m, 0, 0);
    ctx.restore();
  });
  ctx.restore();
}

// Tête façon marionnette en papier découpé : la photo est coupée le long de la bouche, et
// la mâchoire descend en pivotant, laissant voir dents et langue. Liseré blanc sur la coupe.
function dessinerMarionnette(ctx, photo, v, X, Y, S, ecart, ouverture, e) {
  if (ecart < 0.5) { ctx.drawImage(photo, X, Y, S, S); return; }
  const iw = photo.naturalWidth, ih = photo.naturalHeight, coupe = v.bouche.y, yCoupe = Y + S * coupe;
  const xD = X + S * v.droite, cx = X + S * v.bouche.x, demi = S * Math.max(v.bouche.l, 0.14) * 0.72;
  const xG = Math.max(X + S * v.gauche, cx - demi * 1.7), xF = Math.min(xD, cx + demi * 1.7);
  // les joues et les cheveux s'étirent dans l'ouverture (sinon on verrait le décor à travers)
  ctx.drawImage(photo, 0, Math.max(0, ih * coupe - 2), iw, 3, X, yCoupe - 1, S, ecart + S * 0.07 * ouverture);
  ctx.fillStyle = "#2a0606";
  ctx.beginPath(); ctx.roundRect(cx - demi, yCoupe - 3 * e, demi * 2, ecart + 8 * e, 12 * e); ctx.fill();
  ctx.fillStyle = "#b8323f";
  ctx.beginPath(); ctx.ellipse(cx, yCoupe + ecart + 2 * e, demi * 0.62, Math.min(ecart * 0.4, 16 * e), 0, Math.PI, 0); ctx.fill();
  ctx.fillStyle = "#f4efe2";
  for (let i = 0, l = demi * 1.5 / 6; i < 6; i++) ctx.fillRect(cx - demi * 0.75 + i * l + e, yCoupe, l - 2 * e, Math.min(ecart * 0.28, 11 * e));
  const trait = (y) => { ctx.strokeStyle = "#ffffff"; ctx.lineWidth = Math.max(1.5, 3 * e); ctx.beginPath(); ctx.moveTo(xG, y); ctx.lineTo(xF, y); ctx.stroke(); };
  ctx.save();
  ctx.translate(xD, yCoupe); ctx.rotate(-ouverture * 0.07); ctx.translate(-xD, -yCoupe);
  ctx.drawImage(photo, 0, ih * coupe, iw, ih * (1 - coupe), X, yCoupe + ecart, S, S * (1 - coupe));
  trait(yCoupe + ecart);
  ctx.restore();
  ctx.drawImage(photo, 0, 0, iw, ih * coupe, X, Y, S, S * coupe);
  trait(yCoupe);
}

function dessinerVisageSimple(ctx, v, X, Y, S, ecart) {
  ctx.fillStyle = v.peau; ctx.strokeStyle = "#1b1b1b"; ctx.lineWidth = Math.max(2, S * 0.012);
  ctx.beginPath();
  ctx.ellipse(X + (v.gauche + v.droite) / 2 * S, Y + (v.haut + v.bas) / 2 * S, (v.droite - v.gauche) / 2 * S, (v.bas - v.haut) / 2 * S, 0, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#1b1b1b";
  for (const o of v.yeux) { ctx.beginPath(); ctx.ellipse(X + o.x * S, Y + o.y * S, o.l * S * 0.35, o.h * S * 0.8, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = "#3a0b0b";
  ctx.beginPath(); ctx.ellipse(X + v.bouche.x * S, Y + v.bouche.y * S + ecart / 2, v.bouche.l * S / 2, Math.max(S * 0.01, ecart / 2), 0, 0, Math.PI * 2); ctx.fill();
}

// Type A : clignement, points rouges, puis laser
function dessinerAttaqueA(b, v) {
  const { ctx, e, sx, sy } = v, g = b.tetes[0], a = b.laser;
  if (a.source === "yeux" && (a.t < 0.14 || (a.t > 0.28 && a.t < 0.42))) {
    for (const o of g.yeux) {
      const x = sx(o.x), y = sy(o.y), l = o.l * e;
      ctx.fillStyle = g.v.peau;
      ctx.beginPath(); ctx.ellipse(x, y, l * 0.8, Math.max(o.h * e * 1.9, 4 * e), 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#2a1a14"; ctx.lineWidth = Math.max(1.5, 2.5 * e);
      ctx.beginPath(); ctx.moveTo(x - l * 0.6, y); ctx.lineTo(x + l * 0.6, y); ctx.stroke();
    }
  }
  if (a.t < 0.55) return;
  const p = Math.min(1, (a.t - 0.55) / (A_ALERTE_S - 0.55));
  for (const s of a.rayons) {
    const x = sx(s.x), y = sy(s.y);
    if (a.actif) {
      const vif = Math.min(1, (a.t - A_ALERTE_S) / 0.12, (A_ALERTE_S + A_LASER_S - a.t) / 0.25);
      const ep = LASER_EPAISSEUR * e * (0.9 + 0.1 * Math.sin(v.maintenant / 25)) * Math.max(0, vif), x0 = sx(b.cam - 20);
      const bande = (couleur, k) => { ctx.fillStyle = couleur; ctx.fillRect(x0, y - ep * k / 2, x - x0, ep * k); };
      bande("rgba(255, 40, 40, 0.25)", 1.35); bande("#ff1f1f", 1); bande("#ff8a7a", 0.55); bande("#fff1f1", 0.3);
    }
    pointRouge(ctx, x, y, (3 + 8 * p) * e);
  }
}
function pointRouge(ctx, x, y, r) {
  const d = ctx.createRadialGradient(x, y, 0, x, y, r * 2.2);
  d.addColorStop(0, "#ffffff"); d.addColorStop(0.25, "#ff2a2a"); d.addColorStop(1, "rgba(255,0,0,0)");
  ctx.fillStyle = d; ctx.beginPath(); ctx.arc(x, y, r * 2.2, 0, Math.PI * 2); ctx.fill();
}

// Type B : l'onde, un cercle qui grandit
function dessinerOnde(v, o, rvb, force) {
  const { ctx, e, sx, sy } = v, x = sx(o.x), y = sy(o.y), r = o.r * e, a = Math.min(1, 0.35 + force);
  ctx.save();
  for (const [l, k] of [[B_ONDE_EPAISSEUR * 2.2, 0.2], [B_ONDE_EPAISSEUR, 0.85], [B_ONDE_EPAISSEUR * 0.35, 1]]) {
    ctx.strokeStyle = k === 1 ? "rgba(255, 255, 255, " + 0.8 * a + ")" : "rgba(" + rvb + ", " + k * a + ")";
    ctx.lineWidth = l * e; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

// Type C : le corps du dragon, ses cous, ses cornes, ses boules de feu
const VERT = "#3f8f4f", VERT_FONCE = "#26603a", VENTRE = "#d9c98a";
function dessinerDragon(b, v) {
  const { ctx, e, sx, sy, maintenant } = v, c = b.corps, X = sx(c.cx), Y = sy(c.cy);
  ctx.save(); ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.strokeStyle = "#1b1b1b"; ctx.lineWidth = Math.max(2, 4 * e);
  // aile, qui bat doucement
  const bat = Math.sin(maintenant / 350) * 35;
  ctx.fillStyle = VERT_FONCE;
  ctx.beginPath(); ctx.moveTo(X - 60 * e, Y - 110 * e); ctx.lineTo(X - 150 * e, Y - (330 + bat) * e);
  ctx.quadraticCurveTo(X - 90 * e, Y - (250 + bat) * e, X - 60 * e, Y - (345 + bat) * e);
  ctx.quadraticCurveTo(X - 10 * e, Y - (255 + bat) * e, X + 40 * e, Y - (340 + bat) * e); ctx.lineTo(X + 60 * e, Y - 90 * e);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // cous : du corps jusqu'à la nuque de chaque tête
  b.cous.forEach((o, i) => {
    if (o.reste <= 0) return;
    const a = { x: X - (70 - Math.abs(i - 1) * 15) * e, y: Y + [-120, -40, 60][i] * e }, f = { x: a.x + (sx(o.x + 14) - a.x) * o.reste, y: a.y + (sy(o.y - 18) - a.y) * o.reste };
    const m1 = { x: a.x - 70 * e, y: a.y + (i - 1) * 45 * e }, m2 = { x: f.x + 95 * e * o.reste, y: f.y + 45 * e * o.reste };
    const trace = () => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.bezierCurveTo(m1.x, m1.y, m2.x, m2.y, f.x, f.y); ctx.stroke(); };
    ctx.strokeStyle = "#1b1b1b"; ctx.lineWidth = 56 * e; trace();
    ctx.strokeStyle = VERT; ctx.lineWidth = 48 * e; trace();
    // écailles le long du cou
    ctx.fillStyle = VERT_FONCE; ctx.strokeStyle = "#1b1b1b"; ctx.lineWidth = Math.max(1, 2 * e);
    for (let n = 1; n <= 6; n++) {
      const t = n / 7, u = 1 - t, P = (k) => u ** 3 * a[k] + 3 * u * u * t * m1[k] + 3 * u * t * t * m2[k] + t ** 3 * f[k];
      const D = (k) => 3 * u * u * (m1[k] - a[k]) + 6 * u * t * (m2[k] - m1[k]) + 3 * t * t * (f[k] - m2[k]);
      const an = Math.atan2(D("y"), D("x"));
      ctx.save(); ctx.translate(P("x"), P("y")); ctx.rotate(an); ctx.beginPath();
      ctx.moveTo(-9 * e, 22 * e); ctx.lineTo(0, 42 * e); ctx.lineTo(9 * e, 22 * e); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
  });
  // corps et ventre, par-dessus le départ des cous
  ctx.strokeStyle = "#1b1b1b"; ctx.lineWidth = Math.max(2, 4 * e);
  ctx.fillStyle = VERT; ctx.beginPath(); ctx.ellipse(X, Y, c.rx * e, c.ry * e, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = VENTRE; ctx.beginPath(); ctx.ellipse(X - 62 * e, Y + 40 * e, 62 * e, 110 * e, 0.12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(X - 108 * e, Y + (40 + i * 34) * e); ctx.quadraticCurveTo(X - 62 * e, Y + (54 + i * 34) * e, X - 16 * e, Y + (40 + i * 34) * e); ctx.stroke(); }
  ctx.restore();
}
function dessinerCornes(g, v) {
  const { ctx, e, sx, sy } = v, k = g.ry / 60 * e, x = sx(g.cx), y = sy(g.cy);
  ctx.save(); ctx.strokeStyle = "#1b1b1b"; ctx.lineWidth = Math.max(1.5, 3 * e); ctx.lineJoin = "round";
  // collerette derrière la tête, puis deux cornes
  ctx.fillStyle = VERT_FONCE; ctx.beginPath();
  for (let i = 0; i <= 26; i++) { const a = Math.PI * 0.75 + i / 26 * Math.PI * 1.5, r = (i % 2 ? 86 : 69) * k; ctx[i ? "lineTo" : "moveTo"](x + Math.cos(a) * r, y + Math.sin(a) * r); }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = VENTRE;
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + s * 18 * k, y - 62 * k); ctx.quadraticCurveTo(x + s * 34 * k, y - 100 * k, x + s * 62 * k, y - 122 * k); ctx.quadraticCurveTo(x + s * 60 * k, y - 80 * k, x + s * 44 * k, y - 48 * k); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  ctx.restore();
}
function dessinerFeu(v, f) {
  const { ctx, e, sx, sy, maintenant } = v, x = sx(f.x), y = sy(f.y), r = C_BOULE_RAYON * e * Math.min(1, 0.3 + f.age * 2);
  ctx.save(); ctx.translate(x, y); ctx.rotate(-f.a + Math.PI);      // la traîne est derrière
  for (const [k, c] of [[1, "#e2420f"], [0.72, "#ff9a1f"]]) {
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(0, 0, r * k, Math.PI / 2, -Math.PI / 2);
    for (let i = 0; i <= 6; i++) { const w = -1 + i / 3, l = (i % 2 ? 1.75 : 0.95) + 0.18 * Math.sin(maintenant / 60 + i * 2); ctx.lineTo(r * k * l, w * r * k * 0.85); }
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = "#fff2b8"; ctx.beginPath(); ctx.arc(-r * 0.12, 0, r * 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// Barre de vie, en haut à droite de l'écran
function dessinerVieBoss(b, v) {
  const { ctx, e, sx, sy } = v, reste = viesTete(b.k, 0);
  if (b.type === "C") {
    // une barre au-dessus de chaque tête du dragon
    for (const g of b.tetes) {
      const l = 110 * e, h = 11 * e, x = sx(g.cx) - l / 2, y = Math.max(sy(VUE_H - SOL_MARGE) + 8 * e, sy(g.cy + g.ry) - 66 * e), n = viesTete(b.k, g.i);
      ctx.fillStyle = "#1b1b1b"; ctx.fillRect(x - 2 * e, y - 2 * e, l + 4 * e, h + 4 * e);
      ctx.fillStyle = "#3f3f46"; ctx.fillRect(x, y, l, h);
      ctx.fillStyle = "#dc2626"; ctx.fillRect(x, y, l * n / BOSS_VIES, h);
    }
    return;
  }
  const l = 280 * e, h = 14 * e, x = sx(b.cam + VUE_L) - l - 12 * e, y = sy(VUE_H - SOL_MARGE - 26);
  ctx.fillStyle = "#1b1b1b"; ctx.fillRect(x - 2 * e, y - 2 * e, l + 4 * e, h + 4 * e);
  ctx.fillStyle = "#3f3f46"; ctx.fillRect(x, y, l, h);
  ctx.fillStyle = "#dc2626"; ctx.fillRect(x, y, l * reste / BOSS_VIES, h);
  ctx.font = "800 " + Math.round(Math.max(12, 16 * e)) + "px system-ui, sans-serif";
  ctx.textAlign = "left"; ctx.textBaseline = "bottom"; ctx.lineJoin = "round";
  ctx.strokeStyle = "#f4f1ea"; ctx.lineWidth = 4 * e; ctx.strokeText("BOSS · " + reste + " / " + BOSS_VIES, x, y - 4 * e);
  ctx.fillStyle = "#1b1b1b"; ctx.fillText("BOSS · " + reste + " / " + BOSS_VIES, x, y - 4 * e);
}

// ---------- Sons ----------
// Voix des personnes : un de leurs sons quand elles changent d'expression. Une seule voix
// à la fois (si quelqu'un parle déjà, la nouvelle expression reste muette), et un petit
// silence après chaque phrase.
const VOIX_SILENCE_S = 1;
const VOIX_VOLUME = 0.9;
const sonsCharges = new Map();   // fichier -> AudioBuffer (ou promesse en cours)
let voixLibreA = 0;              // heure (audio.currentTime) à partir de laquelle on peut reparler
function chargerSon(fichier, v) {
  if (!audio || sonsCharges.has(fichier)) return;
  sonsCharges.set(fichier, fetch(BASE_TETES + encodeURIComponent(fichier) + "?v=" + encodeURIComponent(v))
    .then(r => r.ok ? r.arrayBuffer() : Promise.reject())
    .then(d => new Promise((ok, ko) => audio.decodeAudioData(d, ok, ko)))
    .then(buf => { sonsCharges.set(fichier, buf); return buf; })
    .catch(() => { sonsCharges.delete(fichier); }));
}
function parler(p) {
  if (!audio || !p || !p.sons.length || audio.currentTime < voixLibreA) return;
  const s = p.sons[p.prochainSon % p.sons.length], buf = sonsCharges.get(s.fichier);
  if (!(buf instanceof AudioBuffer)) { chargerSon(s.fichier, s.v); return; }
  p.prochainSon++;                // la fois suivante, sa phrase suivante
  const src = audio.createBufferSource(), g = audio.createGain();
  src.buffer = buf; g.gain.value = VOIX_VOLUME;
  src.connect(g).connect(audio.destination); src.start();
  voixLibreA = audio.currentTime + buf.duration + VOIX_SILENCE_S;
}
// Chaque attaque a son bruit, joué une seule fois (dejaJoues : clés déjà entendues)
function sonsBoss(b, violettes, dejaJoues) {
  const jouer = (cle, f) => { if (!dejaJoues.has(cle)) { dejaJoues.add(cle); f(); } };
  if (b && b.laser && b.laser.actif) jouer(b.laser.cle, () => sonLaser(Math.max(0.5, A_ALERTE_S + A_LASER_S - b.laser.t)));
  if (b) for (const o of b.ondes) jouer(o.cle, () => glissando("sine", 520, 90, 0.7, 0.16));
  if (b) for (const f of b.boules) if (f.age < 0.5) jouer(f.cle, () => glissando("sawtooth", 190, 45, 0.45, 0.07));
  if (b) for (const g of b.tetes) if (g.voix) jouer(g.voix.cle, () => parler(g.voix.p));
  for (const o of violettes) if (o.r < 400) jouer(o.cle, () => { glissando("sine", 900, 60, 1.4, 0.18); glissando("triangle", 450, 30, 1.6, 0.14); });
}
