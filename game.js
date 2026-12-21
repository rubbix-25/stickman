// ---------- Nettoyage ----------
// Une ancienne version installait un "service worker" (pour l'installation sur l'écran
// d'accueil, abandonnée) : on le désinstalle sur les téléphones qui l'avaient reçu.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.getRegistrations()
    .then((liste) => liste.forEach((r) => r.unregister()))
    .catch(() => {});
}
try { localStorage.removeItem("stickman-lien"); } catch (e) {}

// ---------- Paramètres du lien ----------
// Exemple : index.html?salle=soiree42&titre=La%20Grande%20Bataille
const params = new URLSearchParams(location.search);
const SALLE = (params.get("salle") || "principale").slice(0, 40);
const TITRE = (params.get("titre") || "La foi des Salinois").slice(0, 60);

// ---------- Réglages du jeu ----------
// Tout est en "unités monde". L'écran montre toujours une zone de VUE_L x VUE_H
// unités, pour que tout le monde voie la même chose quelle que soit sa fenêtre.
const VUE_L = 1000;
const VUE_H = 600;
const SOL_MARGE = 50;           // hauteur sous le sol, en bas de l'écran
const BORD = 15;                // on ne peut pas sortir de l'écran (marge)
const DEFILEMENT = 30;          // vitesse de l'écran vers la droite (unités / s)
// le monde est généré par tronçons : l'écran en fait défiler un toutes les TRONCON_S secondes
// (reglages.js : tronconS). Le tronçon 0 commence au bord droit de l'écran de départ : il entre
// à l'écran dès le début de la partie, le tronçon n au bout de n × TRONCON_S secondes. L'écran
// de départ (tronçons négatifs) n'a que des plates-formes.
const TRONCON_S = Math.max(2, typeof (window.REGLAGES || {}).tronconS === "number" ? window.REGLAGES.tronconS : 12);
const TRONCON = Math.round(TRONCON_S * DEFILEMENT);
const ORIGINE_TRONCONS = 1000;   // (= VUE_L : le bord droit de l'écran de départ)
const numeroTroncon = x => Math.floor((x - ORIGINE_TRONCONS) / TRONCON);

const VITESSE = 280;            // marche
const VITESSE_ACCROUPI = 120;   // plus lent quand on est accroupi
const SAUT_LACHE = 3;           // touche de saut lâchée pendant la montée : gravité x3 (petit saut ;
                                // un appui très bref monte d'environ 80, un appui long de 238)
const HAUTEUR_DEBOUT = 80;      // taille du corps pour les collisions (la tête est à part)
const HAUTEUR_ACCROUPI = 28;

// Valeurs réglables dans reglages.js (avec, ici, celles à prendre si elles manquent)
const REG = window.REGLAGES || {};
const regNombre = (x, defaut, min = 0) => (typeof x === "number" && isFinite(x) && x >= min ? x : defaut);
// Gravité (reglages.js : joueurs.gravite) : plus forte = chutes plus rapides. La hauteur max
// du saut reste la même (238 : les plateformes sont espacées de 90, et les têtes du haut des
// boss restent hors d'atteinte depuis le sol) : l'élan du saut s'adapte.
const HAUTEUR_SAUT = 238;
const GRAVITE = regNombre((REG.joueurs || {}).gravite, 2200, 500);
const IMPULSION_SAUT = Math.sqrt(2 * GRAVITE * HAUTEUR_SAUT);
const VIES_MAX = Math.round(regNombre((REG.joueurs || {}).vies, 3, 1));
const RP = REG.points || {};
const POINTS_DRONE = Math.round(regNombre(RP.droneRouge, 1));
const POINTS_DRONE_VIOLET = Math.round(regNombre(RP.droneViolet, 1));
const POINTS_BOSS = Math.round(regNombre(RP.toucherBoss, 1));
const INVINCIBLE_MS = 2000;     // après avoir été touché
// Un tir toutes les 2 s ; 1,5 s après une potion, 1 s après deux (jusqu'à la fin de la partie)
const CADENCES_TIR_MS = [2000, 1500, 1000];
const POTIONS_MAX = CADENCES_TIR_MS.length - 1;
const VITESSE_BALLE = 650;
const DUREE_BALLE_MS = 1500;
// Joueur éliminé : il devient un fantôme qui vole, et peut lancer un sort
const VITESSE_FANTOME = 280;
const SORT_RECHARGE_MS = 30000; // un sort toutes les 30 s...
const SORT_CHARGE_MS = 3000;    // ... qui part 3 s après l'appui
const SORT_RAYON = 125;         // l'onde bleue fait 1/4 de l'écran de large
const SORT_ONDE_S = 0.6;        // temps qu'elle met à atteindre sa taille
const INVERSION_MS = regNombre((REG.fantome || {}).inversionS, 15, 0) * 1000;   // flèches inversées pour les joueurs touchés (reglages.js)
// Un fantôme dont une seule onde touche au moins X joueurs ressuscite, avec min(X, 3) cœurs
// (reglages.js : fantome.toucherPourRevivre ; 0 = jamais)
const TOUCHER_POUR_REVIVRE = Math.round(regNombre((REG.fantome || {}).toucherPourRevivre, 1, 0));
const ATTENTE_VERDICT_MS = 1600; // après le départ de l'onde : le temps que les joueurs touchés le disent
const RAYON_DRONE = 18;         // pour mes tirs
// Ce qui blesse dans un drone, d'après son dessin : les hélices, puis le corps et les pattes
const ZONES_DRONE = [{ x0: -31, x1: 31, y0: -2, y1: 8 }, { x0: -10, x1: 10, y0: -9, y1: 6 }];
const DRONE_DEMI_L = 28;        // un drone est touchable dès qu'on en voit plus que le bout d'une hélice
const RAYON_TETE = 24;          // la photo est mise à l'échelle d'après ce rayon
const VITESSE_BALLE_DRONE = 220;       // balles des drones violets (lentes : on peut les esquiver)
const CADENCE_DRONE_S = regNombre((REG.drones || {}).tirS, 1.5, 0.1);   // un tir de drone violet toutes les X s
const DUREE_BALLE_DRONE_S = 6;
const RAYON_BALLE_DRONE = 6;
const DRONES_ACTIFS = (REG.drones || {}).actifs !== false;   // false : aucun drone
const COULEUR_DRONE = "#dc2626";
const COULEUR_DRONE_TIREUR = "#7c3aed";
const CHUTE_MORTELLE = -(50 + 110);    // éliminé une fois sorti par le bas de l'écran
const LARGEUR_VISAGE = 1.9;            // largeur d'un visage (photo), en rayons de tête
// ovale de la tête qui prend les coups (en rayons de tête), le même pour tous : le plus grand qui reste
// dans le dessin des 14 têtes, remonté vers le front (ZONE_TETE_HAUT) où il y a plus de place
const ZONE_TETE_RX = 0.9, ZONE_TETE_RY = 1.5, ZONE_TETE_HAUT = 0.5;

const DUREE_CLASSEMENT_MS = 15000;     // classement (et récap) affiché avant le retour en salle d'attente
const COMPTE_A_REBOURS_MS = 3000;      // tout le monde prêt -> la partie démarre 3 s après (Échap annule)

// Réseau : on envoie tout de suite chaque changement (départ, arrêt, saut...),
// plus une petite correction régulière pendant qu'on bouge.
const ENVOI_MS = 333;           // correction régulière : 3 / s quand on bouge
const BATTEMENT_MS = 2000;      // signe de vie quand on ne bouge pas
const EXPIRATION_MS = 6000;     // joueur retiré s'il ne donne plus de nouvelles
// Chaque message contient la position ET la vitesse : entre deux messages, on calcule
// où est le joueur. On garde juste une petite marge ("tampon") pour absorber
// l'irrégularité du réseau, mesurée en continu.
const TAMPON_MIN_MS = 15;
const TAMPON_MAX_MS = 150;
const PREDICTION_MAX_MS = 400;  // sans nouvelles, on arrête de prédire au-delà

const monId = (crypto.randomUUID && crypto.randomUUID()) ||
  Math.random().toString(36).slice(2) + Date.now().toString(36);

// ---------- Lobby ----------
document.title = TITRE;
document.getElementById("titre").textContent = TITRE;
document.getElementById("hud-titre").textContent = TITRE;
// (en ligne : rien sous le formulaire ; sans Supabase, on rappelle le mode local)
const texteMode = document.getElementById("mode");
if (modeReseau() === "supabase") texteMode.hidden = true;
else texteMode.textContent = "Mode local : ouvre plusieurs onglets pour tester";

// ---------- Écran tactile (téléphone, tablette) ----------
// On ne cherche pas "PC ou téléphone" mais "piloté au doigt ou à la souris" :
// - le pointeur principal est un doigt -> mode tactile dès le départ ;
// - sinon (PC), mode tactile seulement si on touche l'écran (PC portable tactile),
//   et retour au mode normal dès qu'on utilise le clavier.
// Tout l'affichage mobile dépend de la classe "mode-tactile" : sur PC, rien ne change.
const POINTEUR_DOIGT = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
function majModeTactile(actif) { document.body.classList.toggle("mode-tactile", actif); }
function enModeTactile() { return document.body.classList.contains("mode-tactile"); }

// Plein écran (Android ; l'iPhone ne le permet pas aux pages web). Il doit partir d'un
// appui du joueur : on le demande quand il touche « Rejoindre », ou le bouton ⛶.
const PLEIN_ECRAN_POSSIBLE = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
function estEnPleinEcran() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
function pleinEcran() {
  if (!PLEIN_ECRAN_POSSIBLE || estEnPleinEcran()) return;
  const el = document.documentElement;
  let demande = null;
  try {
    demande = el.requestFullscreen ? el.requestFullscreen({ navigationUI: "hide" }) : el.webkitRequestFullscreen();
  } catch (e) { return; }
  // une fois en plein écran, on bloque l'écran en paysage (si le téléphone le permet)
  Promise.resolve(demande)
    .then(() => { if (screen.orientation && screen.orientation.lock) return screen.orientation.lock("landscape"); })
    .catch(() => {});
}
majModeTactile(POINTEUR_DOIGT);
window.addEventListener("touchstart", () => majModeTactile(true), { passive: true });
window.addEventListener("keydown", () => { if (!POINTEUR_DOIGT) majModeTactile(false); });

const champNom = document.getElementById("nom");
try { champNom.value = localStorage.getItem("stickman-nom") || ""; } catch (e) {}
champNom.focus();

// Couleur du joueur : au hasard mais jamais rouge (le rouge, c'est les drones),
// et gardée d'une partie à l'autre.
const COULEUR_VALIDE = /^hsl\(\d{1,3}, \d{1,3}%, \d{1,3}%\)$/;
let maCouleur = "";
try { maCouleur = localStorage.getItem("stickman-couleur") || ""; } catch (e) {}
if (!COULEUR_VALIDE.test(maCouleur)) {
  const teinte = 30 + Math.floor(Math.random() * 300); // 30 à 330 : on évite le rouge
  maCouleur = `hsl(${teinte}, 70%, 40%)`;
  try { localStorage.setItem("stickman-couleur", maCouleur); } catch (e) {}
}

// ---------- Têtes (photos) ----------
// En local, on lit le dossier tetes/. En ligne, les photos sont dans Supabase, dans
// un dossier au nom secret qui n'est écrit nulle part dans ce code : il vient du
// lien envoyé aux amis (&cle=...). Sans ce code, pas de photos (tête classique).
const EN_LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
const CLE_TETES = /^[a-z0-9]{12,64}$/.test(params.get("cle") || "") ? params.get("cle") : "";
const BASE_TETES = EN_LOCAL
  ? "tetes/"
  : CLE_TETES
    ? (window.CONFIG.SUPABASE_URL || "") + "/storage/v1/object/public/tetes/" + CLE_TETES + "/"
    : "";
const tetesDispo = new Map();   // têtes proposées aux joueurs : fichier -> { nom, v, visage }
const photosBoss = new Map();   // expressions des boss : fichier -> { v, visage }
const imagesTetes = new Map();  // fichier -> Image
let maTete = "";
try { maTete = localStorage.getItem("stickman-tete") || ""; } catch (e) {}

// Renvoie l'image d'une tête si elle est connue et chargée, sinon null
function imageTete(fichier) {
  const infos = fichier && (tetesDispo.get(fichier) || photosBoss.get(fichier));
  if (!infos) return null;
  let img = imagesTetes.get(fichier);
  if (!img) {
    img = new Image();
    img.src = BASE_TETES + encodeURIComponent(fichier) + "?v=" + encodeURIComponent(infos.v);
    imagesTetes.set(fichier, img);
  }
  return img.complete && img.naturalWidth ? img : null;
}

// Même contour pour les photos des boss (pour que tout le visage reçoive les tirs, front et
// cheveux compris) : calculé une fois par photo, en arrière-plan ; null tant qu'il n'est pas prêt.
const silhouettes = new Map();
function silhouetteImage(fichier) {
  if (!fichier) return null;
  if (silhouettes.has(fichier)) return silhouettes.get(fichier);
  silhouettes.set(fichier, null);
  const infos = tetesDispo.get(fichier) || photosBoss.get(fichier);
  if (!infos) return null;
  (async () => {
    try {
      const r = await fetch(BASE_TETES + encodeURIComponent(fichier) + "?v=" + encodeURIComponent(infos.v));
      if (!r.ok) return;
      const img = await createImageBitmap(await r.blob()), n = 96, h = 4;   // bandes de 4 px sur 96
      const c = document.createElement("canvas"); c.width = c.height = n;
      const x = c.getContext("2d"); x.drawImage(img, 0, 0, n, n);
      const px = x.getImageData(0, 0, n, n).data, bandes = [];
      for (let y0 = 0; y0 < n; y0 += h) {
        let g = -1, d = -1;
        for (let yy = y0; yy < y0 + h; yy++)
          for (let i = 0; i < n; i++) if (px[(yy * n + i) * 4 + 3] > 128) { if (g < 0 || i < g) g = i; if (i + 1 > d) d = i + 1; }
        if (g >= 0) bandes.push({ haut: y0 / n, bas: (y0 + h) / n, gauche: g / n, droite: d / n });
      }
      silhouettes.set(fichier, bandes);
    } catch (e) {}
  })();
  return null;
}
// Taille et centre d'une photo de tête, en rayons de tête : toutes les photos sont mises à la
// même échelle de VISAGE (largeur d'une joue à l'autre) et centrées sur le visage.
function cadrageTete(fichier) {
  const v = (tetesDispo.get(fichier) || {}).visage;
  if (!v) return { taille: 3.4, cx: 0.5, cy: 0.62 };   // (photo sans repères : ancien réglage)
  return { taille: LARGEUR_VISAGE / Math.max(0.2, v.droite - v.gauche), cx: (v.gauche + v.droite) / 2, cy: (v.haut + v.bas) / 2 };
}

// Repères du visage (yeux, bouche...) trouvés par l'outil d'extraction, vérifiés
function visageValide(v) {
  const n = (x) => typeof x === "number" && x >= 0 && x <= 1;
  const zone = (z) => z && n(z.x) && n(z.y) && n(z.l) && n(z.h);
  if (!v || !Array.isArray(v.yeux) || v.yeux.length !== 2 || !v.yeux.every(zone) || !zone(v.bouche)) return null;
  if (![v.haut, v.bas, v.gauche, v.droite].every(n)) return null;
  return { ...v, peau: /^#[0-9a-f]{6}$/i.test(v.peau) ? v.peau : "#c8a07a" };
}

async function chargerTetes() {
  if (!BASE_TETES) return; // lien sans code : pas de photos
  try {
    const r = await fetch(BASE_TETES + "liste.json?t=" + Date.now(), { cache: "no-store" });
    if (!r.ok) return;
    const { tetes, boss } = await r.json();
    const nomValide = (f) => /^[a-z0-9_-]{1,60}\.(webp|png)$/.test(f);
    for (const t of tetes) {
      if (nomValide(t.fichier)) tetesDispo.set(t.fichier, { nom: String(t.nom), v: String(t.v), visage: visageValide(t.visage) });
    }
    chargerEquipeBoss(boss, (im) => {
      const visage = nomValide(im.fichier) ? visageValide(im.visage) : null;
      if (visage) photosBoss.set(im.fichier, { v: String(im.v), visage });
      return visage;
    });
  } catch (e) { return; }
  // plus de tête « classique » : sans choix valable, on prend la première photo
  if (!tetesDispo.has(maTete)) maTete = tetesDispo.keys().next().value || "";
  afficherChoixTetes();
}

function afficherChoixTetes() {
  if (!tetesDispo.size) return;
  const grille = document.getElementById("grille-tetes");
  grille.textContent = "";
  const ajouter = (fichier, titre, contenu) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(fichier === maTete));
    b.title = titre;
    b.setAttribute("aria-label", titre);
    // la vignette, puis le nom en dessous
    const cadre = document.createElement("span"), nom = document.createElement("span");
    cadre.className = "cadre"; nom.className = "nom"; nom.textContent = titre;
    cadre.appendChild(contenu);
    b.append(cadre, nom);
    b.addEventListener("click", () => {
      maTete = fichier;
      try { localStorage.setItem("stickman-tete", maTete); } catch (e) {}
      for (const autre of grille.children) autre.setAttribute("aria-checked", String(autre === b));
    });
    grille.appendChild(b);
  };
  for (const [fichier, infos] of tetesDispo) {
    const img = document.createElement("img");
    img.alt = "";
    img.src = BASE_TETES + encodeURIComponent(fichier) + "?v=" + encodeURIComponent(infos.v);
    // Même échelle de visage pour toutes les vignettes (comme en jeu). Le visage est un peu
    // sous le milieu : les cheveux (au-dessus) prennent plus de place que le menton.
    const v = infos.visage;
    if (v) {
      const cx = (v.gauche + v.droite) / 2, cy = (v.haut + v.bas) / 2;
      const k = 0.42 / Math.max(0.2, v.droite - v.gauche);
      img.style.transformOrigin = (cx * 100).toFixed(1) + "% " + (cy * 100).toFixed(1) + "%";
      img.style.transform = "translate(" + ((0.5 - cx) * 100).toFixed(1) + "%, " + ((0.62 - cy) * 100).toFixed(1) + "%) scale(" + k.toFixed(3) + ")";
    }
    ajouter(fichier, infos.nom, img);
  }
  document.getElementById("choix-tete").hidden = false;
}
chargerTetes();

document.getElementById("form-rejoindre").addEventListener("submit", (e) => {
  e.preventDefault();
  const nom = champNom.value.trim().slice(0, 16);
  if (!nom) return;
  try { localStorage.setItem("stickman-nom", nom); } catch (e) {}
  if (enModeTactile()) pleinEcran();   // téléphone : on passe en plein écran (si possible)
  lancerJeu(nom, maTete);
});

// ---------- Monde partagé ----------
// Le monde (plateformes, drones, cœurs) est fabriqué à partir d'une "graine" :
// la même graine donne exactement le même monde sur tous les PC. Le réseau n'a
// donc à transmettre que la graine et le temps de jeu, plus quelques événements.
// Déroulement : salle d'attente ("attente") -> partie ("jeu") -> classement -> salle
// d'attente... Chaque étape est un nouveau monde avec un numéro plus grand : tout le
// monde rejoint automatiquement le monde au numéro le plus grand.
const monde = {
  phase: "attente",       // "attente" (salle d'attente) ou "jeu"
  origine: 0,             // pour une partie : la graine de la salle d'attente d'où elle part
  graine: 0,
  partie: 0,              // numéro du monde (augmente à chaque étape)
  decalage: 0,            // temps de jeu = performance.now() + decalage
  troncons: new Map(),
  detruits: new Map(),    // drones abattus : id -> temps de jeu de la destruction
  coeursPris: new Set(),  // cœurs ("c...") et potions ("p...") ramassés
  morts: new Map(),       // boss n° k -> temps de jeu où il a été vaincu
  degats: new Map(),      // tête de boss (cleVie) -> nombre de tirs reçus
  tetesMortes: new Map(), // tête de dragon (cleVie) -> temps de jeu où elle a été tuée
  joueursBoss: new Map(), // boss n° k -> joueurs en vie à son arrivée (ses vies en dépendent)
  finDepuis: null,        // depuis quand tout le monde est éliminé
  tousPretsDepuis: null,  // salle d'attente : depuis quand tout le monde est prêt
};

function tMonde(maintenant = performance.now()) { return maintenant + monde.decalage; }
// Premier tronçon qui entre à l'écran après X secondes de jeu (réglages « apresS ») :
// 0 → le tronçon 0 (dès le début), 12 → le tronçon 1 (avec des tronçons de 12 s)...
function tronconApres(s, defaut) {
  return Math.max(0, Math.ceil(regNombre(s, defaut) / TRONCON_S - 1e-9));
}
function cameraA(T) { return monde.phase === "attente" ? 0 : Math.max(0, T / 1000 * DEFILEMENT); }

// Salle d'attente : une pièce fixe, quelques plateformes pour s'entraîner, pas de drones
const PLATEFORMES_SALLE = [
  { x: 90, y: 110, w: 150 }, { x: 330, y: 200, w: 130 }, { x: 560, y: 110, w: 150 },
  { x: 760, y: 200, w: 150 }, { x: 420, y: 330, w: 170 },
];

// Nombre pseudo-aléatoire reproductible
function hachage(...valeurs) {
  let h = 2166136261;
  for (const v of valeurs) { h ^= v | 0; h = Math.imul(h, 16777619); h ^= h >>> 13; }
  return h >>> 0;
}
function aleatoire(graine) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function troncon(i) {
  let t = monde.troncons.get(i);
  if (!t) { t = genererTroncon(i); monde.troncons.set(i, t); }
  return t;
}

// En local seulement, pour tester : &potion=oui en met une dans chaque tronçon
const potionForcee = () => EN_LOCAL && params.get("potion") === "oui";

function genererTroncon(i) {
  if (monde.phase === "attente") {
    // chaque plateforme est rangée dans le tronçon où elle commence (les collisions ne
    // regardent que les tronçons proches du joueur)
    const plateformes = PLATEFORMES_SALLE.filter(p => numeroTroncon(p.x) === i);
    return { plateformes, drones: [], coeur: null, potion: null, trous: [] };
  }
  const debut = ORIGINE_TRONCONS + i * TRONCON;
  const r = aleatoire(hachage(monde.graine, i, 7));

  // Plateformes : 7 à 9 essais pour 600 de large (moins si le tronçon est plus court), sur 5 hauteurs ; on écarte celles qui
  // seraient trop près d'une autre (deux niveaux voisins ne se superposent pas)
  const plateformes = [];
  const niveaux = [100, 180, 260, 340, 420];
  const nb = Math.max(2, Math.round((7 + Math.floor(r() * 3)) * TRONCON / 600));
  for (let k = 0; k < nb; k++) {
    const w = 90 + r() * 100;
    const x = debut + 20 + r() * (TRONCON - w - 40);
    const y = niveaux[Math.floor(r() * niveaux.length)];
    const gene = plateformes.some(p => Math.abs(p.y - y) < 100 && x < p.x + p.w + 30 && x + w + 30 > p.x);
    if (!gene) plateformes.push({ x, y, w });
  }

  // Drones : à partir du tronçon voulu (apresS, voir reglages.js), entre min et max
  // par tronçon. Certains (violets) tirent vers la gauche.
  const drones = [];
  // Tirages à part pour « après le 3e boss » et « après le 6e boss » (reglages.js : apres3Boss,
  // apres6Boss, avec d'autres min et max) : null s'il n'y a pas de tel réglage, ou pour les
  // tronçons réglés à la main. Sans apres6Boss, un type garde les min et max d'apres3Boss.
  const PALIERS = [["apres3Boss", "d", 13], ["apres6Boss", "e", 17]];
  const dronesDur = PALIERS.map(() => null);
  // (reglages.js : drones.rouges et drones.violets, chacun avec apresS, min, max)
  const RD = REG.drones || {};
  const rds = PALIERS.map(([, , s]) => aleatoire(hachage(monde.graine, i, s)));
  const nouveauDrone = (liste, n, tireur, r) => liste.push({
    id: i + "-" + n,
    x: debut + 80 + r() * (TRONCON - 160),
    y: 160 + r() * 300,
    type: Math.floor(r() * 3),   // 0 : sur place, 1 : cercles, 2 : haut-bas
    amp: 50 + r() * 70,
    periode: 3 + r() * 4,
    phase: r() * Math.PI * 2,
    tireur,
    cadence: CADENCE_DRONE_S,    // secondes entre deux tirs
    decalTir: r() * CADENCE_DRONE_S,
  });
  for (const [tireur, R, defauts] of [[false, RD.rouges || {}, [0, 1, 3]], [true, RD.violets || {}, [26, 0, 1]]]) {
    if (R.actifs === false) continue;
    // premiers tronçons choisis à la main (reglages.js : drones.tronconMoins1, puis
    // drones.premiersTroncons pour 0, 1, 2...) : nombre exact. Avant le tronçon -1 : jamais de drone.
    if (i < -1) continue;
    const main = i === -1 ? RD.tronconMoins1 || {} : Array.isArray(RD.premiersTroncons) ? RD.premiersTroncons[i] : undefined;
    let nd;
    if (main && typeof main === "object") nd = Math.round(regNombre(main[tireur ? "violets" : "rouges"], 0));
    else {
      if (i < tronconApres(R.apresS, defauts[0])) continue;
      const dMin = Math.round(regNombre(R.min, defauts[1])), dMax = Math.max(dMin, Math.round(regNombre(R.max, defauts[2])));
      nd = dMin + Math.min(dMax - dMin, Math.floor(r() * (dMax - dMin + 1)));
      // après le 3e (puis le 6e) boss : autres min et max (sinon, ceux d'avant)
      let hMin = dMin, hMax = dMax, regle = false;
      PALIERS.forEach(([cle, lettre], j) => {
        const D = R[cle] && typeof R[cle] === "object" ? R[cle] : null;
        if (D) {
          regle = true;
          hMin = Math.round(regNombre(D.min, hMin)); hMax = Math.max(hMin, Math.round(regNombre(D.max, hMax)));
        }
        if (!regle && !dronesDur[j]) return;
        if (!dronesDur[j]) dronesDur[j] = drones.slice();   // (l'autre type, déjà tiré, sans réglage : inchangé)
        const nh = hMin + Math.min(hMax - hMin, Math.floor(rds[j]() * (hMax - hMin + 1)));
        for (let k = 0; k < nh; k++) nouveauDrone(dronesDur[j], lettre + dronesDur[j].length, tireur, rds[j]);
      });
    }
    for (let k = 0; k < nd; k++) nouveauDrone(drones, drones.length, tireur, r);
  }

  // Un cœur de temps en temps (montré après la mort du 1er boss), posé sur une plateforme
  let coeur = null;
  if (i >= 0 && r() < regNombre((REG.coeurs || {}).chancePct, 18) / 100) {
    const p = plateformes.length ? plateformes[Math.floor(r() * plateformes.length)] : null;
    coeur = { id: "c" + i, x: p ? p.x + p.w / 2 : debut + TRONCON / 2, y: (p ? p.y : 0) + 28 };
  }

  // Une potion, aussi rare qu'un cœur, sur une autre plateforme (tirage à part)
  let potion = null;
  const rp = aleatoire(hachage(monde.graine, i, 11));
  if (potionForcee() ? i >= 0 : i >= 0 && rp() < regNombre((REG.potions || {}).chancePct, 18) / 100) {
    const libres = plateformes.filter(p => !coeur || p.x + p.w / 2 !== coeur.x);
    const p = libres.length ? libres[Math.floor(rp() * libres.length)] : null;
    potion = { id: "p" + i, x: p ? p.x + p.w / 2 : debut + TRONCON / 2 + 60, y: (p ? p.y : 0) + 28 };
  }

  // Un trou dans le sol de temps en temps (assez étroit pour être sauté :
  // un saut couvre environ 300 unités en largeur)
  const trous = [];
  if (i >= 0 && r() < regNombre((REG.trous || {}).chancePct, 35) / 100) {
    const w = 70 + r() * 50;
    trous.push({ x: debut + 60 + r() * (TRONCON - w - 120), w });
  }
  // Cœurs et potions : seulement dans les tronçons qui arrivent après la mort du 1er boss
  // (on ne le sait qu'en cours de partie : ils sont tirés d'avance, puis montrés ou non)
  const forcee = potionForcee();
  return {
    plateformes, trous, dronesNormaux: drones, dronesDur: dronesDur[0], dronesDur6: dronesDur[1],
    // après la mort du 3e (puis du 6e) boss, les tronçons qui arrivent prennent l'autre tirage
    get drones() {
      if (!DRONES_ACTIFS) return [];
      if (dronesDur[1] && apresBoss(i, 6)) return dronesDur[1];
      return dronesDur[0] && apresBoss(i, 3) ? dronesDur[0] : drones;
    },
    coeurPossible: coeur, potionPossible: potion,
    get coeur() { return bonusDispo(i) ? coeur : null; },
    get potion() { return forcee || bonusDispo(i) ? potion : null; },
  };
}

// Le sol est-il troué sous cette position ?
function trouA(x) {
  for (const t of tronconsEntre(x - 1, x + 1)) {
    for (const h of t.trous) if (x > h.x && x < h.x + h.w) return h;
  }
  return null;
}

function posDrone(d, T) {
  const s = T / 1000, w = 2 * Math.PI / d.periode;
  if (d.type === 0) return { x: d.x, y: d.y + Math.sin(s * 2 + d.phase) * 10 };
  if (d.type === 1) return { x: d.x + Math.cos(s * w + d.phase) * d.amp, y: d.y + Math.sin(s * w + d.phase) * d.amp * 0.8 };
  return { x: d.x, y: Math.max(70, d.y + Math.sin(s * w + d.phase) * d.amp) };
}

// Balles d'un drone violet encore en vol au temps T. Elles se déduisent du temps de
// jeu (le drone tire à intervalles réguliers) : tout le monde voit les mêmes, sans réseau.
// Le drone ne tire que s'il était visible à l'écran au moment du tir, et pas après
// sa destruction (mais les balles déjà tirées continuent leur route).
function tirsDrone(d, T) {
  if (!d.tireur) return [];
  const mort = monde.detruits.get(d.id);
  const s = T / 1000, balles = [];
  const dernier = Math.floor((s - d.decalTir) / d.cadence);
  for (let k = dernier; k >= 0; k--) {
    const t0 = k * d.cadence + d.decalTir;
    const age = s - t0;
    if (age > DUREE_BALLE_DRONE_S) break;
    if (age < 0) continue;
    if (mort !== undefined && t0 * 1000 > mort) continue;   // tirée après sa destruction : n'existe pas
    const p = posDrone(d, t0 * 1000);
    const cam = cameraA(t0 * 1000);
    if (p.x < cam + 20 || p.x > cam + VUE_L - 20) continue; // hors de l'écran : pas de tir
    const ib = infosBoss(t0 * 1000);                         // caché derrière une tête géante : pas de tir
    if (ib.combat >= 0 && p.x > cam + VUE_L - 260 && planBoss(ib.combat).type === "A") continue;
    balles.push({ cle: d.id + ":" + k, x: p.x - 22 - VITESSE_BALLE_DRONE * age, y: p.y });
  }
  return balles;
}

// Le tronçon i arrive-t-il à l'écran après la mort du n-ième boss ? (drones plus nombreux)
function apresBoss(i, n) {
  const mort = monde.morts.get(n - 1);
  return mort !== undefined && i * TRONCON_S * 1000 >= mort;
}

// Les bonus (cœurs, potions) du tronçon i sont-ils là ? Oui s'il arrive à l'écran après la
// mort du premier boss (sans boss du tout : dès le début)
function bonusDispo(i) {
  if (!(BOSS_ACTIFS || bossForce())) return true;
  const mort = monde.morts.get(0);
  return mort !== undefined && i * TRONCON_S * 1000 >= mort;
}

// Tronçons qui touchent la zone [x0, x1]
function* tronconsEntre(x0, x1) {
  for (let i = Math.max(numeroTroncon(0), numeroTroncon(x0)); i <= numeroTroncon(x1); i++) yield troncon(i);
}

function trouverDrone(id) {
  const i = parseInt(id, 10);
  if (!(i >= 0)) return null;
  return troncon(i).drones.find(d => d.id === id) || null;
}

// ---------- Position des autres joueurs ----------
// Où sera un joueur au temps t, d'après un message s (sa position + sa vitesse) ?
function predire(s, t) {
  const dt = Math.max(0, Math.min(t - s.h, PREDICTION_MAX_MS)) / 1000;
  const x = s.x + s.vx * dt;
  if (s.fan) return { x, y: s.y + s.vy * dt };   // un fantôme vole tout droit
  let y;
  if (s.sol) y = s.y;
  else if (s.fr && s.vy > 0) {
    // saut lâché : il freine plus fort jusqu'en haut, puis retombe normalement
    const g1 = GRAVITE * SAUT_LACHE, t1 = Math.min(dt, s.vy / g1), t2 = dt - t1;
    y = s.y + s.vy * t1 - g1 / 2 * t1 * t1 + (s.vy - g1 * t1) * t2 - GRAVITE / 2 * t2 * t2;
  } else y = s.y + s.vy * dt - GRAVITE / 2 * dt * dt;
  if (y < 0 && s.y >= 0 && !trouA(x)) y = 0;   // le sol arrête, sauf au-dessus d'un trou
  return { x, y };
}

// Place le joueur j là où il était il y a "tampon" millisecondes : on suit la
// trajectoire calculée depuis le dernier message (a). Si le message suivant (b) est
// déjà arrivé, on corrige en douceur le petit écart entre le calcul et la réalité.
function interpoler(j, maintenant) {
  const histo = j.historique;
  if (!histo.length) return;
  // Décalage entre notre horloge et le moment affiché chez lui (écart d'horloge + tampon),
  // qui glisse doucement quand l'estimation change (au plus 10 % du temps réel).
  const cible = j.ecart + j.tampon;
  if (j.decalage === undefined) j.decalage = cible;
  else {
    const pas = Math.max(0, maintenant - j.tCalcul) * 0.1;
    j.decalage += Math.max(-pas, Math.min(pas, cible - j.decalage));
  }
  j.tCalcul = maintenant;
  const tAffiche = maintenant - j.decalage; // en heure de son horloge

  let i = histo.length - 1;
  while (i > 0 && histo[i].h > tAffiche) i--;
  const a = histo[i], b = histo[i + 1];

  const p = predire(a, tAffiche);
  if (b && tAffiche >= a.h && a.fan === b.fan) {
    const k = (tAffiche - a.h) / (b.h - a.h);
    const pb = predire(a, b.h);
    p.x += (b.x - pb.x) * k;
    p.y += (b.y - pb.y) * k;
    if (p.y < 0 && a.y >= 0 && b.y >= 0) p.y = 0;
  }
  j.x = p.x; j.y = p.y;
  j.fan = a.fan;           // fantôme : x est alors compté depuis le bord gauche de l'écran
  j.dir = a.dir; j.marche = a.marche; j.baisse = a.baisse;
}

// ---------- Son ----------
let audio = null;

// Musique de fond : en boucle pendant la partie, doucement, sous les bruitages et les voix
// (tout se mélange : rien ne coupe la musique). Volume dans reglages.js : musique.volume.
const MUSIQUE_VOLUME = regNombre((REG.musique || {}).volume, 0.5, 0);
let musiqueTampon = null, musiqueEnCours = null;
function chargerMusique() {
  if (!audio || musiqueTampon || MUSIQUE_VOLUME <= 0) return;
  musiqueTampon = "chargement";
  fetch("audio/musique.mp3").then(r => r.arrayBuffer())
    .then(d => new Promise((ok, ko) => audio.decodeAudioData(d, ok, ko)))
    .then(b => { musiqueTampon = b; }, () => { musiqueTampon = null; });
}
function majMusique(enJeu) {
  if (!audio || !(musiqueTampon instanceof AudioBuffer)) return;
  const t = audio.currentTime;
  if (enJeu && !musiqueEnCours) {
    const src = audio.createBufferSource(), g = audio.createGain();
    src.buffer = musiqueTampon; src.loop = true;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(MUSIQUE_VOLUME, t + 1.5);  // arrivée en douceur
    src.connect(g).connect(audio.destination); src.start(t);
    musiqueEnCours = { src, g };
  } else if (!enJeu && musiqueEnCours) {
    const { src, g } = musiqueEnCours; musiqueEnCours = null;           // fin de partie : fondu
    g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2); src.stop(t + 2.1);
  }
}
function sonTir(volume) {
  if (!audio) return;
  const t = audio.currentTime;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = "square";
  o.frequency.setValueAtTime(900, t);
  o.frequency.exponentialRampToValueAtTime(160, t + 0.12);
  g.gain.setValueAtTime(0.07 * volume, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
  o.connect(g).connect(audio.destination);
  o.start(t);
  o.stop(t + 0.15);
}

// Petit son qui glisse d'une note à une autre (ondes, boules de feu)
function glissando(type, f0, f1, duree, volume) {
  if (!audio) return;
  const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + duree);
  g.gain.setValueAtTime(volume, t); g.gain.exponentialRampToValueAtTime(0.0001, t + duree);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + duree);
}

// Explosion : bruit qui s'éteint, filtré de plus en plus grave (drone, boss)
function sonExplosion(volume = 1, duree = 0.35) {
  if (!audio) return;
  const t = audio.currentTime, tampon = audio.createBuffer(1, Math.ceil(audio.sampleRate * duree), audio.sampleRate);
  const d = tampon.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const src = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
  src.buffer = tampon; f.type = "lowpass";
  f.frequency.setValueAtTime(2600, t); f.frequency.exponentialRampToValueAtTime(180, t + duree);
  g.gain.value = 0.22 * volume;
  src.connect(f).connect(g).connect(audio.destination); src.start(t);
}
// Petites notes qui se suivent (cœur ramassé : ça monte)
function arpege(notes, pas, type = "triangle", volume = 0.1) {
  if (!audio) return;
  notes.forEach((f, n) => {
    const t = audio.currentTime + n * pas, o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(volume, t); g.gain.exponentialRampToValueAtTime(0.0001, t + pas * 1.8);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + pas * 1.9);
  });
}
const sonCoeur = () => arpege([523, 659, 784, 1047], 0.07);
const sonAie = () => { glissando("square", 330, 110, 0.22, 0.07); glissando("sine", 160, 60, 0.3, 0.14); };
const sonToucheBoss = () => glissando("triangle", 700, 350, 0.08, 0.07);

// Gros son de laser (5 s) : grondement grave qui vibre + souffle. Renvoie de quoi le
// couper avant la fin (boss tué pendant son tir).
function sonLaser(duree) {
  if (!audio) return null;
  const t = audio.currentTime;
  const sortie = audio.createGain();
  sortie.gain.setValueAtTime(0.0001, t);
  sortie.gain.exponentialRampToValueAtTime(0.16, t + 0.08);
  sortie.gain.setValueAtTime(0.16, t + duree - 0.3);
  sortie.gain.exponentialRampToValueAtTime(0.0001, t + duree);
  sortie.connect(audio.destination);
  // deux oscillateurs graves, avec une vibration rapide
  for (const [type, f] of [["sawtooth", 70], ["square", 141]]) {
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = f;
    const lfo = audio.createOscillator(), prof = audio.createGain();
    lfo.frequency.value = 18; prof.gain.value = f * 0.08;
    lfo.connect(prof).connect(o.frequency);
    g.gain.value = type === "square" ? 0.25 : 0.5;
    o.connect(g).connect(sortie);
    o.start(t); lfo.start(t); o.stop(t + duree); lfo.stop(t + duree);
  }
  // souffle (bruit filtré)
  const tampon = audio.createBuffer(1, audio.sampleRate * duree, audio.sampleRate);
  const d = tampon.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const bruit = audio.createBufferSource(), filtre = audio.createBiquadFilter(), gb = audio.createGain();
  bruit.buffer = tampon; filtre.type = "bandpass"; filtre.frequency.value = 900; gb.gain.value = 0.35;
  bruit.connect(filtre).connect(gb).connect(sortie);
  bruit.start(t);
  return {
    couper() {
      const m = audio.currentTime;
      sortie.gain.cancelScheduledValues(m);
      sortie.gain.setValueAtTime(Math.max(0.0001, sortie.gain.value), m);
      sortie.gain.exponentialRampToValueAtTime(0.0001, m + 0.12);
    },
  };
}

// ---------- Jeu ----------
function lancerJeu(nom, tete) {
  document.getElementById("lobby").hidden = true;
  document.getElementById("jeu").hidden = false;
  try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audio = null; }
  chargerMusique();

  const canvas = document.getElementById("canvas");
  const ctx = canvas.getContext("2d");
  const hudJoueurs = document.getElementById("hud-joueurs");
  const hudScores = document.getElementById("scores");

  // Seul pour l'instant : on crée un monde. S'il y a déjà une partie dans la
  // salle, on la rejoindra dès qu'on reçoit des nouvelles des autres.
  monde.phase = "attente";
  monde.graine = (Math.random() * 2 ** 31) | 0;
  monde.partie = 0;
  monde.decalage = -performance.now();

  const moi = {
    id: monId, nom, tete, couleur: maCouleur,
    x: 0, y: 0, vx: 0, vy: 0, dir: 1,
    marche: false, baisse: false, sol: true, phase: 0,
    h: performance.now(),
    vies: VIES_MAX, score: 0, elimine: false,
    invincibleJusqua: 0, prochainTir: 0, recharge: CADENCES_TIR_MS[0],
    fan: null,            // mon fantôme : { x (à l'écran), y, vx, vy, charge (heure de l'appui) }
    prochainSort: 0, inverseJusqua: 0,
    potions: 0,           // potions bues dans cette partie (0 à POTIONS_MAX)
    pret: false,          // salle d'attente : prêt à lancer la partie
    spectateur: false,    // (plus utilisé : un joueur arrivé pendant une partie la rejoint en fantôme)
    stats: null,          // pour le récap de fin : drones abattus, tirs sur les boss, quand je suis tombé
  };
  // Couleurs bien distinctes entre joueurs (teintes de 30 à 330 : jamais de rouge)
  const ECART_COULEURS = 28;
  const teinte = c => { const r = /^hsl\((\d+)/.exec(c || ""); return r ? +r[1] : -999; };
  const ecartTeinte = (a, b) => Math.abs(a - b);
  function changerCouleur() {
    const prises = [...autres.values()].map(j => teinte(j.couleur)).filter(t => t >= 0);
    let mieux = teinte(moi.couleur), score = -1;
    for (let t = 30; t <= 330; t += 6) {
      const d = Math.min(999, ...prises.map(p => ecartTeinte(t, p)));
      if (d > score + 0.5) { score = d; mieux = t; }
    }
    if (mieux === teinte(moi.couleur)) return;
    moi.couleur = maCouleur = `hsl(${mieux}, 70%, 40%)`;
    try { localStorage.setItem("stickman-couleur", maCouleur); } catch (e) {}
  }
  let classement = null;  // figé quand tout le monde est éliminé
  // Tous ceux qui ont joué dans cette partie (id -> dernier état vu), même s'ils sont partis
  // depuis : ils restent dans le classement
  const joueursDeLaPartie = new Map();
  const autres = new Map();
  let balles = [];      // { proprio, local, x, y, dir, h, couleur, recu }
  let eclats = [];      // petites étincelles quand un drone explose
  const tirsEncaisses = new Set(); // balles de drones arrêtées par le corps d'un joueur (on les cache)
  const coupsRecus = new Map();      // coup de boss (laser, onde...) -> vies qu'il m'a déjà retirées
  let accroupiVerrouille = false;    // téléphone : ▼ met en mode accroupi jusqu'au prochain appui (ou un saut)
  const sonsJoues = new Set();       // attaques de boss dont on a déjà joué le son
  let sorts = [];                    // ondes bleues des fantômes : { cle, x, y, quand, recu }
  let violettes = [];                // ondes violettes récentes (plateformes effacées)
  prechargerBoss();

  // enCours : arrivé pendant une partie -> on la rejoint directement en fantôme
  function reinitialiserMoi(enCours) {
    const cam = cameraA(tMonde());
    moi.x = monde.phase === "attente" ? 100 + Math.random() * 800 : cam + 100 + Math.random() * 200;
    moi.y = 0; moi.vy = 0; moi.vx = 0; moi.sol = true; moi.baisse = false;
    moi.vies = VIES_MAX; moi.score = 0;
    moi.spectateur = false;
    moi.elimine = enCours;
    if (enCours) moi.vies = 0;
    moi.pret = false;
    accroupiVerrouille = false;
    moi.invincibleJusqua = monde.phase === "jeu" ? performance.now() + INVINCIBLE_MS : 0;
    moi.prochainTir = 0; moi.potions = 0;
    moi.stats = { rouges: 0, violets: 0, boss: 0, tombeA: null, tard: enCours };   // tombeA : temps de jeu ; tard : arrivé en fantôme
    moi.fan = null; moi.prochainSort = 0; moi.inverseJusqua = 0;
  }
  reinitialiserMoi(false);

  function changerDeMonde(graine, partie, T, phase, origine) {
    // Je participe à une partie seulement si je viens de sa salle d'attente
    const participant = phase !== "jeu" || (monde.phase === "attente" && origine === monde.graine);
    monde.phase = phase;
    monde.origine = origine;
    monde.graine = graine;
    monde.partie = partie;
    monde.decalage = T - performance.now();
    monde.troncons.clear();
    monde.detruits.clear();
    monde.coeursPris.clear();
    monde.morts.clear();
    monde.degats.clear();
    monde.tetesMortes.clear();
    monde.joueursBoss.clear();
    coupsRecus.clear(); sonsJoues.clear();
    monde.finDepuis = null;
    monde.tousPretsDepuis = null;
    classement = null;
    joueursDeLaPartie.clear();
    balles = []; eclats = []; sorts = [];
    tirsEncaisses.clear();
    reinitialiserMoi(!participant);
  }

  // Les joueurs du même monde que moi (moi compris)
  function memePartie() {
    return [...autres.values()].filter(j => j.graine === monde.graine);
  }
  // Le joueur de référence pour l'horloge de jeu : le plus petit identifiant
  function idReference() {
    let ref = moi.id;
    for (const j of memePartie()) if (j.id < ref) ref = j.id;
    return ref;
  }

  // --- Réseau ---
  const net = creerReseau(SALLE);
  const etat = () => {
    const maintenant = performance.now();
    // Heure de la dernière mise à jour de la position ; si l'animation est en pause
    // (onglet en arrière-plan), on ne bouge pas, donc l'heure actuelle convient.
    const h = maintenant - moi.h < 50 ? moi.h : maintenant;
    const p = moi.fan || moi;
    return {
      id: moi.id, nom: moi.nom, tete: moi.tete, c: moi.couleur,
      h: Math.round(h),
      x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10,
      vx: Math.round(p.vx), vy: Math.round(p.vy),
      fan: !!moi.fan, ch: !!(moi.fan && moi.fan.charge), rev: maintenant < moi.inverseJusqua,
      dir: moi.dir, marche: moi.marche, baisse: moi.baisse, sol: moi.sol,
      fr: moi.vy > 0 && !moi.saute && !moi.sol,   // saut lâché pendant la montée (voir predire)
      vies: moi.vies, score: moi.score, elim: moi.elimine,
      inv: maintenant < moi.invincibleJusqua, pot: moi.potions,
      pret: moi.pret, spect: moi.spectateur,
      st: [moi.stats.rouges, moi.stats.violets, moi.stats.boss, moi.stats.tombeA === null ? -1 : Math.round(moi.stats.tombeA), moi.stats.tard ? 1 : 0],
      s: monde.graine, n: monde.partie, T: Math.round(h + monde.decalage),
      ph: monde.phase, o: monde.origine,
    };
  };

  // Un autre joueur nous donne son monde et son temps de jeu
  function synchroniserMonde(m, recu) {
    if (typeof m.s !== "number" || typeof m.T !== "number") return;
    const tLui = m.T + (performance.now() - recu);   // son temps de jeu, maintenant
    const tMoi = tMonde();
    if (m.s !== monde.graine) {
      // Mondes différents : on rejoint la partie la plus récente (numéro plus grand),
      // sinon la plus ancienne (celle qui tourne déjà).
      const n = m.n | 0;
      const rejoindre = n > monde.partie ||
        (n === monde.partie && (tLui > tMoi + 500 || (Math.abs(tLui - tMoi) <= 500 && m.s < monde.graine)));
      if (rejoindre) {
        changerDeMonde(m.s, n, tLui, m.ph === "jeu" ? "jeu" : "attente", m.o | 0);
        envoyer();
        net.send({ t: "salut", ...etat() }); // pour connaître les drones déjà abattus
      }
      return;
    }
    // Même monde : on cale notre horloge de jeu sur celle du joueur de référence
    if (m.id === idReference()) {
      const ecart = tLui - tMoi;
      monde.decalage += Math.abs(ecart) > 1500 ? ecart : ecart * 0.05;
    }
  }

  net.onMessage((m) => {
    if (!m || m.id === moi.id) return;
    const recu = performance.now();

    if (m.t === "bye") { autres.delete(m.id); return; }

    if (m.t === "monde") {
      if (m.s !== monde.graine) return;
      for (const e of m.detruits || []) {
        // [id, temps de la destruction] (ou juste l'id)
        const [id, quand] = Array.isArray(e) ? e : [e, 0];
        if (!monde.detruits.has(String(id))) monde.detruits.set(String(id), +quand || 0);
      }
      for (const id of m.coeurs || []) monde.coeursPris.add(String(id));
      for (const cle of m.encaisses || []) tirsEncaisses.add(String(cle));
      // boss : vaincus (et quand), dégâts déjà infligés
      for (const [k, quand] of m.morts || []) {
        if (typeof quand === "number" && (!monde.morts.has(k | 0) || quand < monde.morts.get(k | 0))) monde.morts.set(k | 0, quand);
      }
      for (const [c, quand] of m.tetesMortes || []) if (typeof quand === "number" && !monde.tetesMortes.has(c | 0)) monde.tetesMortes.set(c | 0, quand);
      for (const [k, n] of m.degats || []) monde.degats.set(k | 0, Math.max(monde.degats.get(k | 0) || 0, n | 0));
      for (const [k, n] of m.joueursBoss || []) if ((n | 0) > 0) monde.joueursBoss.set(k | 0, n | 0);
      return;
    }

    if (m.t === "joueursBoss") {
      // le joueur de référence a compté les joueurs en vie à l'arrivée du boss k : ce nombre fait foi
      if (m.s === monde.graine && (m.n | 0) > 0) monde.joueursBoss.set(m.k | 0, Math.min(99, m.n | 0));
      return;
    }

    if (m.t === "boss") {
      // un autre joueur a touché le boss n° k
      if (m.s !== monde.graine) return;
      const quand = typeof m.quand === "number" ? m.quand : tMonde();
      blesserBoss(m.k | 0, Math.max(0, Math.min(2, m.i | 0)), quand, false);
      return;
    }

    if (m.t === "bossMort") {
      if (m.s !== monde.graine || typeof m.quand !== "number") return;
      const k = m.k | 0;
      const avant = monde.morts.get(k);
      if (avant === undefined) bossVaincu(k, m.quand, false);
      else if (m.quand < avant) monde.morts.set(k, m.quand);
      return;
    }

    if (m.t === "encaisse") {
      // une balle de drone violet a été arrêtée par le corps d'un autre joueur
      if (m.s === monde.graine) tirsEncaisses.add(String(m.cle));
      return;
    }

    if (m.t === "drone") {
      if (m.s !== monde.graine) return;
      const id = String(m.drone);
      if (!monde.detruits.has(id)) {
        const quand = typeof m.quand === "number" ? m.quand : tMonde();
        monde.detruits.set(id, quand);
        const d = trouverDrone(id);
        if (d) { exploser(posDrone(d, tMonde())); sonExplosion(0.6); }
      }
      // la balle de ce joueur a touché : on l'enlève
      const k = balles.findIndex(b => b.proprio === m.id);
      if (k >= 0) balles.splice(k, 1);
      return;
    }

    if (m.t === "coeur") {
      if (m.s === monde.graine) monde.coeursPris.add(String(m.coeur));
      return;
    }

    if (m.t === "ensorcele") {
      // un joueur dit qu'une onde l'a touché : si c'est la mienne, je compte les joueurs touchés
      const o = mesOndes.get(String(m.sort));
      if (o && m.s === monde.graine && typeof m.id === "string") o.touches.add(m.id);
      return;
    }

    if (m.t === "sort") {
      // le sort d'un fantôme vient de partir
      if (m.s === monde.graine && [m.x, m.y, m.quand].every(Number.isFinite)) lancerOnde({ cle: m.id + ":" + m.quand, x: m.x, y: m.y, quand: m.quand });
      return;
    }

    if (m.t === "tir") {
      if (m.s !== monde.graine || typeof m.h !== "number") return;
      const j = autres.get(m.id);
      balles.push({ proprio: m.id, local: false, x: +m.x, y: +m.y, dir: m.dir < 0 ? -1 : 1, h: m.h, couleur: j ? j.couleur : "#1b1b1b", recu });
      if (j) { j.dernierTir = m.h; j.recharge = CADENCES_TIR_MS.includes(m.r) ? m.r : CADENCES_TIR_MS[0]; } // pour sa barre de recharge
      sonTir(0.5);
      return;
    }

    // État d'un joueur ("etat" ou "salut")
    if (typeof m.h !== "number") return;
    let j = autres.get(m.id);
    if (!j) {
      j = { id: m.id, x: m.x, y: m.y || 0, dir: m.dir, phase: 0, historique: [] };
      autres.set(m.id, j);
    }
    j.nom = String(m.nom).slice(0, 16);
    j.tete = typeof m.tete === "string" && tetesDispo.has(m.tete) ? m.tete : "";
    j.couleur = COULEUR_VALIDE.test(m.c) ? m.c : "#1b1b1b";
    // deux joueurs de couleurs trop proches : celui qui a le plus grand id change la sienne
    if (m.id < moi.id && ecartTeinte(teinte(moi.couleur), teinte(j.couleur)) < ECART_COULEURS) changerCouleur();
    j.vies = Math.max(0, Math.min(VIES_MAX, m.vies | 0));
    j.score = Math.max(0, m.score | 0);
    j.elimine = !!m.elim;
    j.inv = !!m.inv;
    j.inverse = !!m.rev;
    j.charge = m.ch ? j.charge || recu : 0;   // fantôme en train de lancer son sort (depuis quand)
    j.potions = Math.max(0, Math.min(POTIONS_MAX, m.pot | 0));
    j.graine = m.s;
    j.pret = !!m.pret;
    j.spectateur = !!m.spect;
    const st = Array.isArray(m.st) ? m.st.map(Number) : [];
    j.stats = { rouges: Math.max(0, st[0] | 0), violets: Math.max(0, st[1] | 0), boss: Math.max(0, st[2] | 0),
                tombeA: Number.isFinite(st[3]) && st[3] >= 0 ? st[3] : null, tard: st[4] === 1 };
    j.vu = recu;

    // Écart d'horloge (on garde le plus petit vu) et irrégularité du réseau
    const ecart = recu - m.h;
    j.ecart = j.ecart === undefined ? ecart : Math.min(ecart, j.ecart + 0.5);
    const gigue = ecart - j.ecart;
    j.gigue = j.gigue === undefined ? 30 : Math.max(gigue, j.gigue * 0.97);
    j.tampon = Math.max(TAMPON_MIN_MS, Math.min(TAMPON_MAX_MS, j.gigue + 10));

    const dernier = j.historique[j.historique.length - 1];
    if (!dernier || m.h > dernier.h) {
      j.historique.push({
        h: m.h, x: m.x, y: m.y || 0, vx: m.vx || 0, vy: m.vy || 0, sol: !!m.sol, fan: !!m.fan,
        dir: m.dir, marche: m.marche, baisse: !!m.baisse, fr: !!m.fr,
      });
      while (j.historique.length > 2 && j.historique[1].h < m.h - 1000) j.historique.shift();
    }

    synchroniserMonde(m, recu);

    // Un nouveau venu dit bonjour : on lui répond avec notre état et ce qu'on sait du monde
    if (m.t === "salut") {
      net.send({ t: "etat", ...etat() });
      const premier = numeroTroncon(cameraA(tMonde())) - 1;
      const recent = (id) => parseInt(String(id).replace(/^[cp]/, ""), 10) >= premier;
      net.send({
        t: "monde", id: moi.id, s: monde.graine,
        detruits: [...monde.detruits].filter(([id]) => recent(id)).map(([id, quand]) => [id, Math.round(quand)]),
        coeurs: [...monde.coeursPris].filter(recent),
        encaisses: [...tirsEncaisses].filter(recent),
        morts: [...monde.morts].map(([k, quand]) => [k, Math.round(quand)]),
        degats: [...monde.degats],
        tetesMortes: [...monde.tetesMortes].map(([c, quand]) => [c, Math.round(quand)]),
        joueursBoss: [...monde.joueursBoss],
      });
    }
  });

  net.ready
    .then(() => net.send({ t: "salut", ...etat() }))
    .catch((err) => { hudJoueurs.textContent = "⚠ " + err.message; });

  window.addEventListener("pagehide", () => net.send({ t: "bye", id: moi.id }));

  // --- Clavier ---
  const touches = new Set();
  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (k === " ") {
      e.preventDefault();
      if (!e.repeat) tirer();
      return;
    }
    // Salle d'attente : Entrée = prêt, Échap = annuler
    if (monde.phase === "attente" && !moi.spectateur && (k === "enter" || k === "escape")) {
      e.preventDefault();
      moi.pret = k === "enter";
      return;
    }
    if (["arrowleft", "arrowright", "arrowup", "arrowdown", "q", "a", "d", "z", "w", "s"].includes(k)) {
      touches.add(k);
      e.preventDefault();
    }
  });
  window.addEventListener("keyup", (e) => touches.delete(e.key.toLowerCase()));
  window.addEventListener("blur", () => { touches.clear(); moi.marche = false; moi.baisse = false; moi.vx = 0; });

  // --- Commandes tactiles (téléphone) ---
  // Chaque bouton fait comme la touche du clavier correspondante, tant qu'on le
  // garde appuyé (plusieurs doigts à la fois : avancer + sauter, par exemple).
  const zoneTactile = document.getElementById("tactile");
  zoneTactile.addEventListener("contextmenu", (e) => e.preventDefault());
  for (const b of zoneTactile.querySelectorAll("[data-touche]")) {
    const touche = b.dataset.touche;
    const relacher = () => { touches.delete(touche); b.classList.remove("appuye"); };
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      try { b.setPointerCapture(e.pointerId); } catch (err) {}
      touches.add(touche);
      b.classList.add("appuye");
    });
    for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(ev, relacher);
  }
  const boutonTir = zoneTactile.querySelector("[data-action=tir]");
  boutonTir.addEventListener("pointerdown", (e) => { e.preventDefault(); tirer(); });
  // ▼ : un appui pour s'accroupir, un autre pour se relever (sauter relève aussi).
  // Le pouce droit est ainsi libre pour tirer pendant qu'on est accroupi.
  const boutonAccroupi = zoneTactile.querySelector("[data-action=accroupi]");
  boutonAccroupi.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    // fantôme (descendre) ou flèches inversées (sauter) : il agit tant qu'on le garde appuyé
    if (moi.fan || performance.now() < moi.inverseJusqua) {
      try { boutonAccroupi.setPointerCapture(e.pointerId); } catch (err) {}
      touches.add("arrowdown");
    } else if (!moi.elimine) accroupiVerrouille = !accroupiVerrouille;
  });
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) boutonAccroupi.addEventListener(ev, () => touches.delete("arrowdown"));
  const boutonPret = document.getElementById("bouton-pret");
  boutonPret.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    if (monde.phase === "attente" && !moi.spectateur) moi.pret = !moi.pret;
  });
  // Bouton « Retour » (salle d'attente seulement) : on quitte la salle et on revient au
  // lobby. On recharge la page : le nom et la tête sont gardés, et les autres reçoivent
  // notre « bye » (pagehide). (pointerdown + preventDefault : le bouton ne garde pas le
  // focus, sinon Entrée « Je suis prêt » le déclencherait)
  const boutonRetour = document.getElementById("bouton-retour");
  boutonRetour.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    if (monde.phase === "attente") location.reload();
  });
  // Bouton ⛶ : seulement si le téléphone permet le plein écran et qu'on n'y est pas déjà
  const boutonPleinEcran = document.getElementById("bouton-plein-ecran");
  boutonPleinEcran.addEventListener("click", (e) => { e.preventDefault(); pleinEcran(); });

  // Le bouton « Je suis prêt » n'apparaît qu'en salle d'attente ; le bouton de tir
  // pâlit pendant la recharge.
  function majBoutonsTactiles(maintenant) {
    boutonPleinEcran.hidden = !PLEIN_ECRAN_POSSIBLE || estEnPleinEcran();
    const enSalle = monde.phase === "attente" && !moi.spectateur;
    boutonPret.hidden = !enSalle;
    boutonRetour.hidden = monde.phase !== "attente";
    if (enSalle) {
      boutonPret.textContent = moi.pret ? "Prêt ✓ (toucher pour annuler)" : "Je suis prêt";
      boutonPret.classList.toggle("pret", moi.pret);
    }
    boutonTir.classList.toggle("recharge", maintenant < (moi.fan ? moi.prochainSort : moi.prochainTir));
    boutonAccroupi.classList.toggle("actif", accroupiVerrouille);
  }

  // --- Tir ---
  // Fantôme : le sort charge pendant 3 s, puis une onde bleue part de là où il se trouve
  function lancerSort(maintenant) {
    if (classement || moi.fan.charge || maintenant < moi.prochainSort) return;
    moi.fan.charge = maintenant;
    moi.prochainSort = maintenant + SORT_RECHARGE_MS;
  }
  function lancerOnde(o) {
    sorts.push({ ...o, recu: performance.now() });
    glissando("sine", 240, 880, 0.5, 0.12); glissando("triangle", 480, 120, 0.8, 0.08);
  }

  function tirer() {
    const maintenant = performance.now();
    if (moi.fan) { lancerSort(maintenant); return; }
    if (moi.elimine || maintenant < moi.prochainTir) return;
    moi.recharge = CADENCES_TIR_MS[moi.potions];
    moi.prochainTir = maintenant + moi.recharge;
    const b = {
      proprio: moi.id, local: true, dir: moi.dir, h: maintenant, couleur: moi.couleur,
      x: moi.x + moi.dir * 32, y: moi.y + (moi.baisse ? 8 : 52),
    };
    balles.push(b);
    net.send({ t: "tir", id: moi.id, s: monde.graine, x: Math.round(b.x), y: Math.round(b.y), dir: b.dir, h: Math.round(maintenant), r: moi.recharge });
    sonTir(1);
  }

  function exploser(p, nb = 14, force = 1) {
    for (let k = 0; k < nb; k++) {
      const a = Math.random() * Math.PI * 2, v = (80 + Math.random() * 160) * force;
      eclats.push({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vie: 0.5 + Math.random() * 0.3 * force });
    }
  }

  // Le boss n° k est vaincu (au temps de jeu "quand") : il explose et l'écran repart
  // Un tir (de moi ou d'un autre) a touché la tête i du boss k
  function blesserBoss(k, i, quand, parMoi) {
    const c = cleVie(k, i);
    monde.degats.set(c, (monde.degats.get(c) || 0) + 1);
    if (monde.morts.has(k)) return;
    if (viesTete(k, i) === 0 && planBoss(k).type === "C" && !monde.tetesMortes.has(c)) {
      const b = etatBoss(quand), g = b && b.k === k && b.tetes.find(o => o.i === i);
      monde.tetesMortes.set(c, quand);
      if (g) { exploserTete(g); sonExplosion(1.4, 0.8); }
    }
    if (bossBattu(k)) bossVaincu(k, quand, parMoi);
  }
  function exploserTete(g) {
    for (let n = 0; n < 6; n++) exploser({ x: g.cx + (Math.random() - 0.5) * g.rx, y: g.cy + (Math.random() - 0.5) * g.ry }, 20, 2);
  }
  function bossVaincu(k, quand, parMoi) {
    const b = etatBoss(quand);
    monde.morts.set(k, quand);
    if (b && b.k === k) [...b.tetes, ...(b.corps ? [b.corps] : [])].forEach(exploserTete);
    sonExplosion(2.2, 1.4); arpege([392, 523, 659, 784, 1047], 0.11, "square", 0.05);
    if (parMoi) net.send({ t: "bossMort", id: moi.id, s: monde.graine, k, quand: Math.round(quand) });
  }

  // --- Taille du canvas (net sur les écrans haute densité) ---
  function redimensionner() {
    // (sur téléphone, on plafonne la finesse à x2 : au-delà, c'est plus lent sans être plus beau)
    const dpr = enModeTactile() ? Math.min(2, window.devicePixelRatio || 1) : (window.devicePixelRatio || 1);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
  }
  window.addEventListener("resize", redimensionner);
  redimensionner();

  // --- Envoi ---
  let dernierEnvoi = 0;
  let dernierEtatEnvoye = "";
  let derniereIntention = "";

  function envoyer() {
    const e = etat();
    net.send({ t: "etat", ...e });
    dernierEnvoi = performance.now();
    dernierEtatEnvoye = e.x + "|" + e.y + "|" + e.dir + "|" + e.marche + "|" + e.baisse;
  }

  // Correction régulière sur un minuteur (continue même onglet en arrière-plan)
  setInterval(() => {
    const e = etat();
    const cle = e.x + "|" + e.y + "|" + e.dir + "|" + e.marche + "|" + e.baisse;
    if (cle !== dernierEtatEnvoye || performance.now() - dernierEnvoi > BATTEMENT_MS) envoyer();
  }, ENVOI_MS);

  // --- Collisions ---
  function plateformeSous(x, yAvant, yApres) {
    for (const t of tronconsEntre(x - 200, x + 200)) {
      for (const p of t.plateformes) {
        if (x >= p.x - 4 && x <= p.x + p.w + 4 && yAvant >= p.y - 0.5 && yApres <= p.y && !plateformeEffacee(p, violettes)) return p;
      }
    }
    return null;
  }

  // Les zones où je peux être blessé, en rectangles { x0, x1, y0, y1 } : le corps, et la tête.
  // La tête : le même ovale pour tout le monde (pas d'avantage à avoir une petite tête), centré
  // sur le visage et toujours dedans (les visages font tous au moins 1,9 × 2,06 rayons ; les
  // cheveux qui dépassent ne comptent pas). Des bandes inscrites dans l'ovale, jamais au-delà.
  function zoneCorps() {
    return { x0: moi.x - 12, x1: moi.x + 12, y0: moi.y, y1: moi.y + (moi.baisse ? HAUTEUR_ACCROUPI : HAUTEUR_DEBOUT) };
  }
  function zonesJoueur() {
    const d = moi.dir < 0 ? -1 : 1, R = RAYON_TETE;
    const tx = moi.baisse ? moi.x + d * (6 + R) : moi.x, ty = moi.y + (moi.baisse ? R + 2 : 64 + R);
    const zones = [zoneCorps()];
    const rx = ZONE_TETE_RX * R, ry = ZONE_TETE_RY * R, N = 12;
    for (let k = -N / 2; k < N / 2; k++) {
      const y0 = k / (N / 2) * ry, y1 = (k + 1) / (N / 2) * ry, loin = Math.max(Math.abs(y0), Math.abs(y1));
      const l = rx * Math.sqrt(Math.max(0, 1 - (loin / ry) ** 2));
      const cy = ty + ZONE_TETE_HAUT * R;
      if (l > 0) zones.push({ x0: tx - l, x1: tx + l, y0: cy + y0, y1: cy + y1 });
    }
    return zones;
  }
  // Un rond de rayon r touche-t-il une de ces zones ?
  function toucheRond(zones, cx, cy, r) {
    return zones.some(z => (cx - Math.max(z.x0, Math.min(cx, z.x1))) ** 2 + (cy - Math.max(z.y0, Math.min(cy, z.y1))) ** 2 < r * r);
  }
  function toucheDrone(zones, p) {
    return zones.some(z => ZONES_DRONE.some(d => z.x0 < p.x + d.x1 && z.x1 > p.x + d.x0 && z.y0 < p.y + d.y1 && z.y1 > p.y + d.y0));
  }

  // Je perds une vie (sauf pendant l'invincibilité qui suit un coup)
  function perdreVie(maintenant) {
    if (maintenant < moi.invincibleJusqua || moi.elimine) return false;
    moi.vies -= 1;
    sonAie();
    moi.invincibleJusqua = maintenant + INVINCIBLE_MS;
    if (moi.vies <= 0) { moi.vies = 0; moi.elimine = true; }
    return true;
  }
  // Mon corps arrête une balle de drone ou une boule de feu, pour tout le monde
  function arreterTir(cle, maintenant) {
    tirsEncaisses.add(cle);
    net.send({ t: "encaisse", id: moi.id, s: monde.graine, cle });
    perdreVie(maintenant);
  }

  function fleches() {
    const une = (...l) => l.some(k => touches.has(k));
    return { gauche: une("arrowleft", "q", "a"), droite: une("arrowright", "d"), haut: une("arrowup", "z", "w"), bas: une("arrowdown", "s") };
  }

  // Mon fantôme : il vole librement dans l'écran (et avance avec lui)
  function bougerFantome(dt, cam, T, maintenant) {
    const borner = (v, a, b) => Math.max(a, Math.min(b, v));
    const borneX = (x) => borner(x, 30, VUE_L - 30), borneY = (y) => borner(y, 25, VUE_H - SOL_MARGE - 40);
    if (!moi.fan) {
      moi.fan = { x: borneX(moi.x - cam), y: borneY(moi.y + 60), vx: 0, vy: 0, charge: 0 };
      accroupiVerrouille = false;
    }
    const g = moi.fan, f = fleches();
    let dx = f.droite - f.gauche, dy = f.haut - f.bas;
    if (dx && dy) { dx *= Math.SQRT1_2; dy *= Math.SQRT1_2; }   // pas plus vite en diagonale
    const x = borneX(g.x + dx * VITESSE_FANTOME * dt), y = borneY(g.y + dy * VITESSE_FANTOME * dt);
    g.vx = x === g.x ? 0 : dx * VITESSE_FANTOME; g.vy = y === g.y ? 0 : dy * VITESSE_FANTOME;
    g.x = x; g.y = y;
    if (dx) moi.dir = dx < 0 ? -1 : 1;
    if (g.charge && maintenant - g.charge >= SORT_CHARGE_MS) {
      g.charge = 0;
      const o = { x: Math.round(cam + g.x), y: Math.round(g.y), quand: Math.round(T) };
      lancerOnde({ cle: moi.id + ":" + o.quand, ...o });
      net.send({ t: "sort", id: moi.id, s: monde.graine, ...o });
      mesOndes.set(moi.id + ":" + o.quand, { depart: maintenant, touches: new Set() });
    }
  }
  // Mes ondes en attente de verdict : cle -> { depart, touches (ids des joueurs touchés) }
  const mesOndes = new Map();
  let resurrection = null;   // { quand, vies } : pour le message à l'écran
  function verdictOndes(maintenant, T) {
    for (const [cle, o] of mesOndes) {
      const n = o.touches.size;
      // assez de joueurs touchés (ou déjà 3 : pas la peine d'attendre) -> on ressuscite
      const fini = maintenant - o.depart >= ATTENTE_VERDICT_MS || n >= 3;
      if (!fini) continue;
      mesOndes.delete(cle);
      if (TOUCHER_POUR_REVIVRE > 0 && n >= TOUCHER_POUR_REVIVRE && moi.elimine && moi.fan && monde.phase === "jeu" && !classement) {
        revivre(Math.min(n, 3, VIES_MAX), maintenant, T);
      }
    }
  }
  function revivre(vies, maintenant, T) {
    const cam = cameraA(T);
    moi.x = cam + moi.fan.x; moi.y = Math.max(0, moi.fan.y - 60); moi.vx = 0; moi.vy = 0; moi.sol = false;
    moi.fan = null; moi.elimine = false; moi.vies = vies;
    moi.invincibleJusqua = maintenant + INVINCIBLE_MS;
    moi.prochainTir = maintenant;
    moi.stats.tombeA = null; moi.stats.tard = false;   // il rejoue : on comptera sa prochaine chute
    mesOndes.clear();
    resurrection = { quand: maintenant, vies };
    glissando("triangle", 300, 1200, 0.6, 0.12); glissando("sine", 600, 1800, 0.8, 0.08);
  }
  const rayonSort = (o, T) => SORT_RAYON * Math.max(0, Math.min(1, (T - o.quand) / 1000 / SORT_ONDE_S));

  // En local seulement : accès pour les tests (.claude/test.js)
  if (EN_LOCAL) window.__debug = { moi, monde, autres, coupsRecus, tirsEncaisses, blesserBoss, net, mesOndes, get classement() { return classement; } };

  // --- Boucle ---
  let avant = performance.now();

  function boucle(maintenant) {
    // (le navigateur date parfois la 1re image d'un instant juste AVANT le démarrage :
    // un temps négatif inverserait la gravité, d'où le Math.max)
    const dt = Math.max(0, Math.min(0.05, (maintenant - avant) / 1000));
    avant = Math.max(avant, maintenant);
    const T = tMonde(maintenant);
    const infos = infosBoss(T);
    const cam = infos.cam;
    // Un boss arrive : on compte les joueurs encore en vie (ses vies = réglage x ce nombre).
    // Chacun compte de son côté, puis le joueur de référence envoie son compte, qui fait foi.
    if (infos.combat >= 0 && !monde.joueursBoss.has(infos.combat)) {
      const vivants = [moi, ...memePartie()].filter(j => !j.spectateur && !j.elimine).length;
      monde.joueursBoss.set(infos.combat, Math.max(1, vivants));
      if (idReference() === moi.id) net.send({ t: "joueursBoss", id: moi.id, s: monde.graine, k: infos.combat, n: Math.max(1, vivants) });
    }
    const boss = etatBoss(T, infos);
    // dragon tout juste tué : ses boules de feu déjà lancées continuent (elles blessent toujours)
    const menace = boss || restesDragon(T);
    violettes = ondesViolettes(T);
    sonsBoss(boss, violettes, sonsJoues);

    if (!moi.elimine) {
      // Commandes
      // (touché par le sort d'un fantôme : gauche/droite et haut/bas sont échangés)
      const inverse = maintenant < moi.inverseJusqua, f = fleches();
      const sens = (f.droite - f.gauche) * (inverse ? -1 : 1);
      const haut = inverse ? f.bas : f.haut;
      if (haut && accroupiVerrouille) accroupiVerrouille = false;   // sauter fait se relever
      const bas = (inverse ? f.haut : f.bas) || accroupiVerrouille;

      // S'accroupir : au sol, sur une plateforme (on ne passe pas au travers), mais aussi en
      // l'air (pendant un saut, ou en tombant d'une plateforme en restant baissé)
      moi.baisse = bas;
      // Sauter : seulement si on a les pieds posés et qu'on est debout
      if (haut && moi.sol && !moi.baisse) { moi.vy = IMPULSION_SAUT; moi.sol = false; moi.saute = true; }
      // Saut plus ou moins haut : tant qu'on garde la touche, on monte normalement ; si on
      // la lâche pendant la montée, on freine plus fort (et on ne peut plus remonter)
      if (!haut || moi.vy <= 0) moi.saute = false;
      const freine = moi.vy > 0 && !moi.saute && !moi.sol;

      // Gravité et atterrissage (sol ou plateforme, seulement en descendant :
      // en montant, on traverse les plateformes par le dessous)
      const yAvant = moi.y;
      moi.vy -= GRAVITE * (freine ? SAUT_LACHE : 1) * dt;
      moi.y += moi.vy * dt;
      moi.sol = false;
      // Sous le niveau du sol, on continue de tomber seulement si le sol est troué ici
      // (pas de trous en salle d'attente). Sinon on se pose sur le sol, même si on est
      // passé un tout petit peu en dessous.
      const dansUnTrou = moi.y <= 0 && monde.phase === "jeu" && !!trouA(moi.x);
      if (moi.vy <= 0 || moi.y < 0) {
        if (moi.y <= 0 && !dansUnTrou) { moi.y = 0; moi.vy = 0; moi.sol = true; }
        else if (moi.y > 0) {
          const p = plateformeSous(moi.x, yAvant, moi.y);
          if (p) { moi.y = p.y; moi.vy = 0; moi.sol = true; }
        }
      }

      // Déplacement, sans sortir de l'écran (le bord gauche pousse les retardataires)
      moi.marche = sens !== 0;
      if (sens) moi.dir = sens;
      moi.vx = sens * (moi.baisse && moi.sol ? VITESSE_ACCROUPI : VITESSE);   // en l'air, baissé ou non : même vitesse
      const xAvant = moi.x;
      moi.x = Math.max(cam + BORD, Math.min(cam + VUE_L - BORD, moi.x + moi.vx * dt));
      moi.phase = moi.marche && moi.sol ? moi.phase + dt * (moi.baisse ? 6 : 10) : 0;

      // Dans un trou : on ne peut plus en ressortir par le côté, on tombe jusqu'à
      // sortir par le bas de l'écran, et on est éliminé (même invincible)
      if (moi.y < 0) {
        const h = trouA(xAvant);
        if (h) moi.x = Math.max(h.x + 2, Math.min(h.x + h.w - 2, moi.x));
        if (moi.y < CHUTE_MORTELLE && monde.phase === "jeu") { moi.vies = 0; moi.elimine = true; }
      }

      // Touché par le boss : sa tête, un laser, une onde, une boule de feu
      const zones = zonesJoueur();
      // Touché par l'onde bleue d'un fantôme : flèches inversées
      for (const o of sorts) {
        if (o.touche || !toucheRond(zones, o.x, o.y, rayonSort(o, T))) continue;
        o.touche = true;
        moi.inverseJusqua = maintenant + INVERSION_MS;
        net.send({ t: "ensorcele", id: moi.id, s: monde.graine, sort: o.cle });   // le fantôme compte ses touchés
        accroupiVerrouille = false;
      }
      if (menace) {
        const coups = new Map(zones.flatMap(z => coupsBoss(menace, z)).map(c => [c.cle, c]));   // un coup = une seule fois
        for (const c of coups.values()) {
          if (c.boule) { if (!tirsEncaisses.has(c.cle)) arreterTir(c.cle, maintenant); continue; }
          const deja = coupsRecus.get(c.cle) || 0;
          if (deja < c.max && perdreVie(maintenant)) coupsRecus.set(c.cle, deja + 1);
        }
      }

      // Touché par un drone ?
      if (maintenant >= moi.invincibleJusqua) {
        for (const t of tronconsEntre(moi.x - 300, moi.x + 300)) {
          if (t.drones.some(d => {
            if (monde.detruits.has(d.id)) return false;
            return toucheDrone(zones, posDrone(d, T));
          }) && perdreVie(maintenant)) break;
        }
      }

      // Balles des drones violets : mon corps les arrête (pour tout le monde), et me
      // coûte une vie si je ne suis pas invincible. Elles volent vers la gauche, donc
      // elles viennent des drones situés à ma droite (y compris des drones déjà abattus).
      for (const t of tronconsEntre(moi.x - 200, moi.x + 1500)) {
        for (const d of t.drones) {
          for (const b of tirsDrone(d, T)) {
            if (tirsEncaisses.has(b.cle) || !toucheRond(zones, b.x, b.y, RAYON_BALLE_DRONE)) continue;
            arreterTir(b.cle, maintenant);
          }
        }
      }

      // Un cœur à ramasser ?
      if (moi.vies < VIES_MAX) {
        for (const t of tronconsEntre(moi.x - 100, moi.x + 100)) {
          const c = t.coeur;
          if (c && !monde.coeursPris.has(c.id) && toucheRond(zonesJoueur(), c.x, c.y, 16)) {
            monde.coeursPris.add(c.id);
            moi.vies += 1;
            sonCoeur();
            net.send({ t: "coeur", id: moi.id, s: monde.graine, coeur: c.id });
          }
        }
      }
      // Une potion à ramasser ? (elle circule sur le réseau comme un cœur ; avec deux
      // potions on est au maximum : on laisse les suivantes aux autres)
      if (moi.potions < POTIONS_MAX) for (const t of tronconsEntre(moi.x - 100, moi.x + 100)) {
        const c = t.potion;
        if (moi.potions < POTIONS_MAX && c && !monde.coeursPris.has(c.id) && toucheRond(zonesJoueur(), c.x, c.y, 16)) {
          monde.coeursPris.add(c.id);
          moi.potions += 1;
          moi.prochainTir = Math.min(moi.prochainTir, maintenant + CADENCES_TIR_MS[moi.potions]);
          glissando("sine", 420, 1100, 0.35, 0.12);
          net.send({ t: "coeur", id: moi.id, s: monde.graine, coeur: c.id });
        }
      }
    }
    if (moi.elimine && !moi.spectateur && monde.phase === "jeu") {
      if (moi.stats.tombeA === null && !moi.stats.tard) moi.stats.tombeA = T;   // pour le récap de fin
      bougerFantome(dt, cam, T, maintenant);
    }
    if (mesOndes.size) verdictOndes(maintenant, T);
    sorts = sorts.filter(o => maintenant - o.recu < 1000);
    moi.h = maintenant;

    // Départ, arrêt, saut, atterrissage, vie perdue... : on prévient tout de suite
    const intention = [moi.vx, moi.dir, moi.baisse, moi.sol, moi.saute, moi.vies, moi.elimine, moi.score, moi.pret, moi.potions,
      maintenant < moi.inverseJusqua, moi.fan && [moi.fan.vx, moi.fan.vy, !!moi.fan.charge], moi.stats.tombeA !== null, moi.spectateur].join("|");
    if (intention !== derniereIntention) {
      derniereIntention = intention;
      envoyer();
    }

    // Les autres joueurs
    for (const [id, j] of autres) {
      if (maintenant - j.vu > EXPIRATION_MS) { autres.delete(id); continue; }
      interpoler(j, maintenant);
      const bouge = j.marche && j.historique.length && j.historique[j.historique.length - 1].sol;
      j.phase = bouge ? j.phase + dt * (j.baisse ? 6 : 10) : 0;
    }

    // Les balles
    balles = balles.filter((b) => {
      let age;
      if (b.local) age = maintenant - b.h;
      else {
        const j = autres.get(b.proprio);
        age = j && j.decalage !== undefined ? (maintenant - j.decalage) - b.h : maintenant - b.recu;
      }
      if (age > DUREE_BALLE_MS) return false;
      b.age = age;
      b.px = b.x + b.dir * VITESSE_BALLE * Math.max(0, age) / 1000;
      // Une balle qui atteint le boss s'y arrête (pour mes balles : -1 vie à la tête touchée)
      const cible = boss && age >= 0 ? toucheBoss(boss, b.px, b.y) : null;
      if (cible !== null) {
        const k = boss.k;
        if (b.local && cible >= 0 && !monde.morts.has(k) && viesTete(k, cible) > 0) {
          moi.score += POINTS_BOSS;
          moi.stats.boss += 1;
          exploser({ x: b.px, y: b.y }, 5, 0.6);
          sonToucheBoss();
          net.send({ t: "boss", id: moi.id, s: monde.graine, k, i: cible, quand: Math.round(T) });
          blesserBoss(k, cible, T, true);
        }
        return false;
      }
      if (b.local) {
        // Ce sont mes balles : c'est moi qui décide si elles touchent un drone
        // (un drone entièrement hors de l'écran ne peut pas être touché)
        const cam = cameraA(T);
        for (const t of tronconsEntre(b.px - 100, b.px + 100)) {
          for (const d of t.drones) {
            if (monde.detruits.has(d.id)) continue;
            const p = posDrone(d, T);
            if (p.x - DRONE_DEMI_L > cam + VUE_L || p.x + DRONE_DEMI_L < cam) continue;
            if ((p.x - b.px) ** 2 + (p.y - b.y) ** 2 < (RAYON_DRONE + 4) ** 2) {
              monde.detruits.set(d.id, T);
              moi.score += d.tireur ? POINTS_DRONE_VIOLET : POINTS_DRONE;
              moi.stats[d.tireur ? "violets" : "rouges"] += 1;
              exploser(p);
              sonExplosion(0.8);
              net.send({ t: "drone", id: moi.id, s: monde.graine, drone: d.id, quand: Math.round(T) });
              return false;
            }
          }
        }
      }
      return true;
    });

    // Les étincelles
    eclats = eclats.filter((e) => {
      e.vie -= dt; e.x += e.vx * dt; e.y += e.vy * dt; e.vy -= 300 * dt;
      return e.vie > 0;
    });

    // Passage à l'étape suivante. C'est le joueur de référence qui crée le nouveau
    // monde ; les autres le rejoignent automatiquement (son numéro est plus grand).
    const tous = [moi, ...memePartie()];
    const nouvelleGraine = () => (Math.random() * 2 ** 31) | 0;
    if (monde.phase === "attente") {
      // Salle d'attente : quand tout le monde est prêt, compte à rebours puis la
      // partie démarre (si quelqu'un annule avec Échap, le compte à rebours repart)
      if (tous.every(j => j.pret)) {
        if (monde.tousPretsDepuis === null) monde.tousPretsDepuis = maintenant;
        else if (maintenant - monde.tousPretsDepuis > COMPTE_A_REBOURS_MS && idReference() === moi.id) {
          changerDeMonde(nouvelleGraine(), monde.partie + 1, 0, "jeu", monde.graine);
          envoyer();
        }
      } else monde.tousPretsDepuis = null;
    } else {
      // Partie : quand tous les participants sont éliminés -> classement,
      // puis retour en salle d'attente
      const participants = tous.filter(j => !j.spectateur);
      // on retient chaque joueur de la partie (son dernier état), pour le classement
      for (const j of participants) {
        joueursDeLaPartie.set(j.id, { nom: j.nom, couleur: j.couleur, score: j.score, moi: j === moi, vuA: T,
          stats: { ...(j.stats || { rouges: 0, violets: 0, boss: 0, tombeA: null }) } });
      }
      if (participants.every(j => j.elimine)) {
        if (monde.finDepuis === null) monde.finDepuis = maintenant;
        const presents = new Set(participants.map(j => j.id));
        classement = [...joueursDeLaPartie].map(([id, c]) => {
          const parti = !presents.has(id);
          // parti en cours de route : il a « tenu » jusqu'à son départ
          const stats = parti && c.stats.tombeA === null && !c.stats.tard ? { ...c.stats, tombeA: c.vuA } : c.stats;
          return { ...c, stats, parti };
        }).sort((a, b) => b.score - a.score);
        if (maintenant - monde.finDepuis > DUREE_CLASSEMENT_MS && idReference() === moi.id) {
          changerDeMonde(nouvelleGraine(), monde.partie + 1, 0, "attente", 0);
          envoyer();
        }
      } else { monde.finDepuis = null; classement = null; }
    }

    dessiner(maintenant, T, cam, menace);
    majBarreBoss(infos);
    majBoutonsTactiles(maintenant);
    majMusique(monde.phase === "jeu");
    requestAnimationFrame(boucle);
  }

  // --- Tableau des scores (en haut) ---
  function majScores() {
    const tous = [moi, ...memePartie()];
    const nbSpect = tous.filter(j => j.spectateur).length;
    hudJoueurs.textContent = (monde.phase === "attente" ? "Salle d'attente · " : "") +
      (tous.length - nbSpect) + " joueur" + (tous.length - nbSpect > 1 ? "s" : "") +
      (nbSpect ? " · " + nbSpect + " spectateur" + (nbSpect > 1 ? "s" : "") : "");
    hudScores.textContent = "";
    const pts = (n) => n + " pt" + (n > 1 ? "s" : "");
    for (const j of tous) {
      if (j.spectateur) continue;
      const el = document.createElement("span");
      const nomEl = document.createElement("b");
      nomEl.style.color = j.couleur;
      nomEl.textContent = j.nom + (j === moi ? " (toi)" : "");
      const info = document.createElement("span");
      if (monde.phase === "attente") {
        el.className = "score" + (j.pret ? " pret" : "");
        info.textContent = j.pret ? "✓ prêt" : "pas prêt";
        el.append(nomEl, info);
      } else {
        el.className = "score" + (j.elimine ? " elimine" : "");
        const vies = document.createElement("span");
        vies.className = "vies";
        vies.textContent = "♥".repeat(j.vies) + "♡".repeat(VIES_MAX - j.vies);
        info.textContent = j.elimine ? "éliminé · " + pts(j.score) : pts(j.score);
        el.append(nomEl, vies, info);
      }
      hudScores.appendChild(el);
    }
  }
  setInterval(majScores, 250);

  // --- Dessin ---
  function dessiner(maintenant, T, cam, boss) {
    const W = canvas.width, H = canvas.height;
    const e = Math.min(W / VUE_L, H / VUE_H);
    const ox = (W - VUE_L * e) / 2, oy = (H - VUE_H * e) / 2;
    const sx = (x) => ox + (x - cam) * e;
    const sy = (y) => oy + (VUE_H - SOL_MARGE - y) * e;

    ctx.fillStyle = "#e6e1d6";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#f4f1ea";
    ctx.fillRect(ox, oy, VUE_L * e, VUE_H * e);
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, VUE_L * e, VUE_H * e);
    ctx.clip();

    ctx.lineCap = "round";
    ctx.strokeStyle = "#1b1b1b";

    const visibles = [...tronconsEntre(cam - 100, cam + VUE_L + 100)];

    // Sol, interrompu par les trous (avec un fond sombre dans le trou)
    const trous = visibles.flatMap(t => t.trous).sort((a, b) => a.x - b.x);
    ctx.lineWidth = Math.max(3, 6 * e);
    ctx.lineCap = "butt";
    ctx.beginPath();
    let depuis = cam - 10;
    for (const h of trous) {
      ctx.moveTo(sx(depuis), sy(0));
      ctx.lineTo(sx(h.x), sy(0));
      depuis = h.x + h.w;
    }
    ctx.moveTo(sx(depuis), sy(0));
    ctx.lineTo(sx(cam + VUE_L + 10), sy(0));
    ctx.stroke();
    ctx.lineCap = "round";

    // Plateformes
    ctx.lineWidth = Math.max(3, 5 * e);
    ctx.beginPath();
    for (const t of visibles) for (const p of t.plateformes) {
      if (plateformeEffacee(p, violettes)) continue;
      ctx.moveTo(sx(p.x), sy(p.y));
      ctx.lineTo(sx(p.x + p.w), sy(p.y));
    }
    ctx.stroke();

    // Cœurs
    for (const t of visibles) {
      const c = t.coeur;
      if (c && !monde.coeursPris.has(c.id)) {
        dessinerCoeur(sx(c.x), sy(c.y + Math.sin(maintenant / 300) * 4), 12 * e, "#e11d48");
      }
      const po = t.potion;
      if (po && !monde.coeursPris.has(po.id)) dessinerPotion(sx(po.x), sy(po.y + Math.sin(maintenant / 300 + 1) * 4), e);
    }

    // Drones
    for (const t of visibles) for (const d of t.drones) {
      if (monde.detruits.has(d.id)) continue;
      const p = posDrone(d, T);
      dessinerDrone(sx(p.x), sy(p.y), e, maintenant, d.tireur);
    }

    // Le boss et ses attaques (voir boss.js)
    const vue = { ctx, e, sx, sy, cam, maintenant, cible: moi.elimine ? null : { x: moi.x, y: moi.y + 70 } };
    if (boss) dessinerBoss(boss, vue, tirsEncaisses);
    for (const o of violettes) if (o.r < 1400) dessinerOnde(vue, o, "124, 58, 237", 1);

    // Balles des drones violets (y compris celles des drones abattus depuis)
    ctx.fillStyle = COULEUR_DRONE_TIREUR;
    for (const t of tronconsEntre(cam - 100, cam + VUE_L + VITESSE_BALLE_DRONE * DUREE_BALLE_DRONE_S)) {
      for (const d of t.drones) {
        if (!d.tireur) continue;
        for (const b of tirsDrone(d, T)) {
          if (b.x < cam - 20 || b.x > cam + VUE_L + 20 || tirsEncaisses.has(b.cle)) continue;
          ctx.beginPath();
          ctx.arc(sx(b.x), sy(b.y), Math.max(3, RAYON_BALLE_DRONE * e), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Balles
    for (const b of balles) {
      if (b.age < 0) continue;
      ctx.fillStyle = b.couleur;
      ctx.beginPath();
      ctx.arc(sx(b.px), sy(b.y), Math.max(2.5, 5 * e), 0, Math.PI * 2);
      ctx.fill();
    }

    // Fantômes des joueurs éliminés, et leurs sorts
    for (const j of autres.values()) {
      if (j.graine === monde.graine && j.elimine && j.fan) dessinerFantome(j, j.x, j.y, j.charge, 0.2, e, sx, sy, cam, maintenant);
    }
    if (moi.fan) dessinerFantome(moi, moi.fan.x, moi.fan.y, moi.fan.charge, 0.34, e, sx, sy, cam, maintenant);
    for (const o of sorts) {
      const age = (T - o.quand) / 1000;
      if (age > 0 && age < SORT_ONDE_S + 0.35) dessinerSort(sx(o.x), sy(o.y), rayonSort(o, T) * e, Math.min(1, (SORT_ONDE_S + 0.35 - age) / 0.35), e);
    }

    // Joueurs : les autres d'abord, moi par-dessus
    for (const j of autres.values()) {
      if (j.graine === monde.graine && !j.elimine) dessinerStickman(j, false, e, sx, sy, maintenant);
    }
    if (!moi.elimine) dessinerStickman(moi, true, e, sx, sy, maintenant);

    // Étincelles
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = Math.max(1.5, 3 * e);
    ctx.beginPath();
    for (const p of eclats) {
      ctx.moveTo(sx(p.x), sy(p.y));
      ctx.lineTo(sx(p.x - p.vx * 0.04), sy(p.y - p.vy * 0.04));
    }
    ctx.stroke();

    ctx.restore();

    // Messages au centre
    const texte = (t, y, taille, poids = 700, couleur = "#1b1b1b") => {
      ctx.fillStyle = couleur;
      ctx.font = poids + " " + Math.round(Math.max(taille * 0.6, taille * e)) + "px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(t, W / 2, oy + y * e);
    };
    if (monde.phase === "attente") {
      const tous = [moi, ...memePartie()];
      const prets = tous.filter(j => j.pret).length;
      if (monde.tousPretsDepuis !== null) {
        const reste = Math.max(1, Math.ceil((COMPTE_A_REBOURS_MS - (maintenant - monde.tousPretsDepuis)) / 1000));
        texte("La partie commence dans " + reste + "…", 130, 40);
        texte(enModeTactile() ? "Touche le bouton pour annuler" : "Échap pour annuler", 175, 18, 600, "#555");
      } else {
        texte("Salle d'attente", 120, 34);
        if (enModeTactile()) {
          texte(moi.pret ? "Tu es prêt ! On attend les autres…"
                         : "Touche « Je suis prêt » en bas quand tu es prêt", 160, 20, 600);
        } else {
          texte(moi.pret ? "Tu es prêt ! On attend les autres… (Échap pour annuler)"
                         : "Appuie sur Entrée quand tu es prêt · Échap pour annuler", 160, 20, 600);
        }
        texte(prets + " / " + tous.length + " prêt" + (tous.length > 1 ? "s" : ""), 192, 18, 600, "#555");
      }
    } else if (classement) {
      dessinerClassement(maintenant, e, ox, oy);
    } else if (moi.elimine) {
      const attente = Math.ceil((moi.prochainSort - maintenant) / 1000), bouton = enModeTactile() ? "Touche ✹" : "Espace";
      texte(moi.stats.tard ? "Partie en cours : tu arrives en fantôme ! Vole avec les flèches" : "Tu es un fantôme ! Vole avec les flèches", 120, 20);
      texte(moi.fan && moi.fan.charge ? "Le sort se prépare…" : attente > 0 ? "Prochain sort dans " + attente + " s" : bouton + " : lancer un sort", 148, 18, 600, "#2563eb");
      if (TOUCHER_POUR_REVIVRE === 1) texte("Touche un joueur avec ton sort pour ressusciter !", 172, 16, 600, "#555");
      else if (TOUCHER_POUR_REVIVRE > 1) texte("Touche " + TOUCHER_POUR_REVIVRE + " joueurs d'un coup pour ressusciter !", 172, 16, 600, "#555");
    } else if (resurrection && maintenant - resurrection.quand < 3000) {
      texte("Résurrection ! Tu reviens avec " + resurrection.vies + " ♥", 120, 26, 800, "#16a34a");
    } else if (maintenant < moi.inverseJusqua) {
      texte("Flèches inversées ! " + Math.ceil((moi.inverseJusqua - maintenant) / 1000) + " s", 120, 24, 800, "#2563eb");
    }
  }

  // Titres du récap de fin (un par joueur au plus, seulement s'il a fait quelque chose)
  function titresRecap() {
    const l = classement, titres = [], pris = new Set();
    const meilleur = (valeur, min = 1, liste = l) => {
      let m = null;
      for (const c of liste) if (valeur(c) >= min && (!m || valeur(c) > valeur(m))) m = c;
      return m && liste.filter(c => valeur(c) === valeur(m)).length === 1 ? m : null;   // pas d'égalité
    };
    const ajouter = (c, icone, titre, detail) => { if (c && !pris.has(c)) { pris.add(c); titres.push({ c, icone, titre, detail }); } };
    const drones = c => c.stats.rouges + c.stats.violets, boss = c => c.stats.boss;
    const fin = Math.max(...l.map(c => c.stats.tombeA ?? 0));
    let d = meilleur(drones); ajouter(d, "🎯", "Chasseur de drones", d && drones(d) + " drone" + (drones(d) > 1 ? "s" : "") + " tué" + (drones(d) > 1 ? "s" : ""));
    d = meilleur(boss); ajouter(d, "👊", "Cauchemar des boss", d && boss(d) + " dégât" + (boss(d) > 1 ? "s" : "") + " aux boss");
    // (dernier debout / premier à tomber : seulement ceux qui ont commencé la partie)
    const l0 = l.filter(c => !c.stats.tard);
    if (l0.length > 1) {
      const tombe = c => c.stats.tombeA ?? fin;
      d = meilleur(tombe, 0, l0); ajouter(d, "🛡️", "Dernier debout", d && "tenu " + duree(tombe(d)));
      d = meilleur(c => -tombe(c), -Infinity, l0); ajouter(d, "💀", "Premier à tomber", d && "après " + duree(tombe(d)));
    }
    return titres;
  }
  const duree = ms => { const s = Math.round(ms / 1000); return s < 60 ? s + " s" : Math.floor(s / 60) + " min " + String(s % 60).padStart(2, "0"); };

  function dessinerClassement(maintenant, e, ox, oy) {
    const titres = titresRecap(), lignes = classement.length;
    const bas = 100 + (lignes - 1) * 40 + 30;   // sous le dernier joueur
    const l = 600 * e, h = (bas + (titres.length ? 14 + titres.length * 32 : 0) + 56) * e;
    const x = ox + (VUE_L * e - l) / 2, y = oy + Math.max(20, (VUE_H - h / e) / 2 - 20) * e;
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#1b1b1b";
    ctx.lineWidth = Math.max(2, 3 * e);
    ctx.beginPath();
    ctx.roundRect(x, y, l, h, 14 * e);
    ctx.fill();
    ctx.stroke();

    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillStyle = "#1b1b1b";
    ctx.font = "800 " + Math.round(Math.max(18, 30 * e)) + "px system-ui, sans-serif";
    ctx.fillText("Classement", x + l / 2, y + 36 * e);
    // résumé de la partie : durée et boss battus
    const fin = Math.max(0, ...classement.map(c => c.stats.tombeA ?? 0)), battus = monde.morts.size;
    ctx.font = "600 " + Math.round(Math.max(11, 15 * e)) + "px system-ui, sans-serif";
    ctx.fillStyle = "#555";
    ctx.fillText("Partie de " + duree(fin) + " · " + (battus ? battus + " boss battu" + (battus > 1 ? "s" : "") : "aucun boss battu"), x + l / 2, y + 64 * e);

    const medailles = ["🥇", "🥈", "🥉"];
    const petit = "600 " + Math.round(Math.max(11, 15 * e)) + "px system-ui, sans-serif";
    classement.forEach((c, i) => {
      const ly = y + (100 + i * 40) * e;
      const policeNom = (c.moi ? "800 " : "600 ") + Math.round(Math.max(13, 21 * e)) + "px system-ui, sans-serif";
      ctx.font = policeNom;
      ctx.textAlign = "left";
      ctx.fillStyle = "#1b1b1b";
      ctx.fillText((medailles[i] || (i + 1) + "."), x + 28 * e, ly);
      ctx.fillStyle = c.couleur;
      ctx.fillText(c.nom + (c.moi ? " (toi)" : ""), x + 72 * e, ly);
      if (c.parti) {   // a quitté la partie avant la fin
        const w = ctx.measureText(c.nom).width;
        ctx.font = "italic 500 " + Math.round(Math.max(11, 14 * e)) + "px system-ui, sans-serif";
        ctx.fillStyle = "#999";
        ctx.fillText("(parti)", x + 72 * e + w + 8 * e, ly);
        ctx.font = policeNom;
      }
      ctx.textAlign = "right";
      ctx.fillStyle = "#1b1b1b";
      ctx.fillText(c.score + " pt" + (c.score > 1 ? "s" : ""), x + l - 28 * e, ly);
      // détail : drones (rouges + violets) et tirs sur les boss
      ctx.font = petit; ctx.fillStyle = "#666";
      const nd = c.stats.rouges + c.stats.violets, nb = c.stats.boss;
      ctx.fillText(nd + " drone" + (nd > 1 ? "s" : "") + " tué" + (nd > 1 ? "s" : "") + " · " + nb + " dégât" + (nb > 1 ? "s" : "") + " aux boss", x + l - 120 * e, ly);
    });

    if (titres.length) {
      let ty = y + bas * e;
      ctx.strokeStyle = "#e5e1d8"; ctx.lineWidth = Math.max(1, 1.5 * e);
      ctx.beginPath(); ctx.moveTo(x + 28 * e, ty); ctx.lineTo(x + l - 28 * e, ty); ctx.stroke();
      ty += 30 * e;
      for (const t of titres) {
        ctx.textAlign = "left";
        ctx.font = "700 " + Math.round(Math.max(12, 18 * e)) + "px system-ui, sans-serif";
        ctx.fillStyle = "#1b1b1b";
        ctx.fillText(t.icone + "  " + t.titre + " : ", x + 28 * e, ty);
        const w = ctx.measureText(t.icone + "  " + t.titre + " : ").width;
        ctx.fillStyle = t.c.couleur;
        ctx.fillText(t.c.nom, x + 28 * e + w, ty);
        const w2 = ctx.measureText(t.c.nom).width;
        ctx.font = petit; ctx.fillStyle = "#666";
        ctx.fillText("  (" + t.detail + ")", x + 28 * e + w + w2, ty);
        ty += 32 * e;
      }
    }

    const reste = Math.max(1, Math.ceil((DUREE_CLASSEMENT_MS - (maintenant - monde.finDepuis)) / 1000));
    ctx.textAlign = "center";
    ctx.fillStyle = "#555";
    ctx.font = "600 " + Math.round(Math.max(12, 16 * e)) + "px system-ui, sans-serif";
    ctx.fillText("Retour en salle d'attente dans " + reste + " s", x + l / 2, y + h - 22 * e);
  }

  // Barre en haut : temps avant le prochain boss (ou "BOSS !" pendant le combat)
  const barreBoss = document.getElementById("barre-boss");
  const barreRemplie = barreBoss.querySelector(".rempli");
  const barreTexte = barreBoss.querySelector(".texte");
  function majBarreBoss(infos) {
    // (à l'image exacte où la partie démarre, les infos viennent encore de la salle d'attente)
    if (monde.phase !== "jeu" || (infos.combat < 0 && infos.arrivee === undefined)) { barreBoss.hidden = true; return; }
    barreBoss.hidden = false;
    if (infos.combat >= 0) {
      barreBoss.classList.add("combat");
      barreRemplie.style.width = "100%";
      barreTexte.textContent = "BOSS !";
      return;
    }
    barreBoss.classList.remove("combat");
    const T = tMonde();
    barreRemplie.style.width = (100 * Math.min(1, (T - infos.depuis) / (infos.arrivee - infos.depuis))).toFixed(1) + "%";
    const s = Math.max(0, Math.ceil((infos.arrivee - T) / 1000));
    barreTexte.textContent = "Boss dans " + Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  }

  function dessinerCoeur(x, y, taille, couleur) {
    const t = taille;
    ctx.fillStyle = couleur;
    ctx.beginPath();
    ctx.moveTo(x, y + t * 0.35);
    ctx.bezierCurveTo(x - t * 1.1, y - t * 0.35, x - t * 0.5, y - t * 1.05, x, y - t * 0.45);
    ctx.bezierCurveTo(x + t * 0.5, y - t * 1.05, x + t * 1.1, y - t * 0.35, x, y + t * 0.35);
    ctx.fill();
  }

  // Tête teintée en bleu pour le fantôme (préparée une seule fois par photo)
  const tetesBleues = new Map();
  function teteBleue(fichier) {
    const photo = imageTete(fichier);
    if (!photo) return null;
    let c = tetesBleues.get(fichier);
    if (!c) {
      c = document.createElement("canvas"); c.width = c.height = 256;
      const x = c.getContext("2d");
      x.drawImage(photo, 0, 0, 256, 256);
      x.globalCompositeOperation = "source-atop"; x.fillStyle = "rgba(70, 150, 255, 0.5)"; x.fillRect(0, 0, 256, 256);
      tetesBleues.set(fichier, c);
    }
    return c;
  }
  // Fantôme : la tête du joueur avec deux petites ailes, presque transparent. Pendant qu'il
  // prépare son sort (charge = depuis quand), il bat vite des ailes et un cercle se remplit.
  function dessinerFantome(j, fx, fy, charge, alpha, e, sx, sy, cam, maintenant) {
    const R = RAYON_TETE * 0.85 * e, x = sx(cam + fx), y = sy(fy + Math.sin(maintenant / 450) * 5);
    const k = charge ? Math.min(1, (maintenant - charge) / SORT_CHARGE_MS) : 0;
    const bat = Math.sin(maintenant / (charge ? 45 : 260)) * (charge ? 0.75 : 0.3);
    ctx.save();
    ctx.globalAlpha = charge ? Math.min(0.55, alpha + 0.15) : alpha;
    ctx.translate(x, y);
    ctx.lineJoin = "round"; ctx.lineWidth = Math.max(1, 1.5 * e); ctx.strokeStyle = "#2563eb"; ctx.fillStyle = "#bfdbfe";
    for (const c of [-1, 1]) {
      ctx.save(); ctx.scale(c, 1); ctx.translate(R * 0.75, R * 0.1); ctx.rotate(-0.25 - bat);
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(R * 0.7, -R * 1.1, R * 1.6, -R * 0.75);
      ctx.quadraticCurveTo(R * 1.45, -R * 0.35, R * 1.2, -R * 0.2);
      ctx.quadraticCurveTo(R * 1.1, R * 0.1, R * 0.8, R * 0.15);
      ctx.quadraticCurveTo(R * 0.5, R * 0.45, 0, R * 0.35);
      ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    const photo = teteBleue(j.tete);
    if (photo) {
      const { taille, cx, cy } = cadrageTete(j.tete), S = taille * R;
      ctx.save(); if (j.dir < 0) ctx.scale(-1, 1); ctx.drawImage(photo, -cx * S, -cy * S, S, S); ctx.restore();
    } else { ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    if (charge) {
      ctx.lineWidth = 3 * e; ctx.beginPath(); ctx.arc(0, 0, R * 2.1, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = "#1d4ed8"; ctx.font = "600 " + Math.max(10, Math.round(12 * e)) + "px system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "top"; ctx.fillText(j.nom, 0, R * 1.5);
    ctx.restore();
  }
  // Onde bleue du sort
  function dessinerSort(x, y, r, force, e) {
    ctx.save(); ctx.globalAlpha = force;
    ctx.fillStyle = "rgba(59, 130, 246, 0.15)"; ctx.strokeStyle = "rgba(59, 130, 246, 0.9)"; ctx.lineWidth = 8 * e;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.8)"; ctx.lineWidth = 2.5 * e; ctx.stroke();
    ctx.restore();
  }

  // Potion : une fiole ronde, au liquide turquoise avec des bulles, centrée en (x, y)
  function dessinerPotion(x, y, s) {
    ctx.save();
    ctx.translate(x, y); ctx.scale(s, s);
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    const fiole = () => {
      ctx.beginPath(); ctx.moveTo(-3.5, -11); ctx.lineTo(-3.5, -4.5);
      ctx.arc(0, 3, 8.5, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45, true);
      ctx.lineTo(3.5, -11); ctx.closePath();
    };
    fiole(); ctx.fillStyle = "#ffffff"; ctx.fill();
    ctx.save(); ctx.clip(); ctx.fillStyle = "#14b8a6"; ctx.fillRect(-12, 0, 24, 14); ctx.restore();
    ctx.fillStyle = "#ccfbf1";
    for (const [bx, by, br] of [[-3, 6, 1.5], [2.5, 4, 1.1], [1, 8, 1]]) { ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = "#1b1b1b"; ctx.lineWidth = 1.8; fiole(); ctx.stroke();
    ctx.fillStyle = "#a16207"; ctx.beginPath(); ctx.roundRect(-4, -14.5, 8, 4, 1); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // Pistolet tenu par la crosse : (x, y) = la main, d = sens (1 droite, -1 gauche).
  // Dessiné dans un repère local (unités monde), avec le canon vers l'avant.
  function dessinerPistolet(x, y, d, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(d * s, s);
    ctx.fillStyle = "#1b1b1b";
    ctx.strokeStyle = "#1b1b1b";
    ctx.lineJoin = "round";

    // Crosse inclinée vers l'arrière
    ctx.beginPath();
    ctx.moveTo(-2.5, -2); ctx.lineTo(3, -2); ctx.lineTo(1.5, 6.5); ctx.lineTo(-3.5, 6.5);
    ctx.closePath();
    ctx.fill();
    // Culasse
    ctx.beginPath();
    ctx.roundRect(-3, -6.5, 15, 4.8, 1.2);
    ctx.fill();
    // Canon qui dépasse
    ctx.fillRect(11.5, -5.6, 3.5, 2.6);
    // Guidon
    ctx.fillRect(10, -7.6, 1.4, 1.4);
    // Pontet autour de la détente
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(3, -1.7);
    ctx.quadraticCurveTo(3.4, 2.6, 7.2, 1.4);
    ctx.lineTo(7.2, -1.7);
    ctx.stroke();
    // Reflet sur la culasse
    ctx.strokeStyle = "#6b6b6b";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(-1.5, -5.6); ctx.lineTo(10, -5.6);
    ctx.stroke();
    ctx.restore();
  }

  function dessinerDrone(x, y, s, maintenant, tireur) {
    const helice = (4 + Math.abs(Math.sin(maintenant / 25)) * 9) * s;
    const couleur = tireur ? COULEUR_DRONE_TIREUR : COULEUR_DRONE;
    ctx.strokeStyle = couleur;
    ctx.fillStyle = couleur;
    if (tireur) {
      // petit canon pointé vers la gauche
      ctx.lineWidth = Math.max(2, 4 * s);
      ctx.beginPath();
      ctx.moveTo(x - 4 * s, y + 3 * s); ctx.lineTo(x - 16 * s, y + 3 * s);
      ctx.stroke();
    }
    ctx.lineWidth = Math.max(1.5, 3 * s);
    ctx.lineCap = "round";
    ctx.beginPath();
    // bras
    ctx.moveTo(x - 18 * s, y); ctx.lineTo(x + 18 * s, y);
    // mâts et hélices
    for (const c of [-1, 1]) {
      ctx.moveTo(x + c * 18 * s, y); ctx.lineTo(x + c * 18 * s, y - 6 * s);
      ctx.moveTo(x + c * 18 * s - helice, y - 6 * s); ctx.lineTo(x + c * 18 * s + helice, y - 6 * s);
    }
    // pattes
    ctx.moveTo(x - 5 * s, y); ctx.lineTo(x - 9 * s, y + 9 * s);
    ctx.moveTo(x + 5 * s, y); ctx.lineTo(x + 9 * s, y + 9 * s);
    ctx.stroke();
    // corps
    ctx.beginPath();
    ctx.arc(x, y, 6 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  function dessinerStickman(j, estMoi, e, sx, sy, maintenant) {
    const invincible = estMoi ? maintenant < moi.invincibleJusqua : j.inv;
    ctx.save();
    if (invincible && Math.floor(maintenant / 120) % 2) ctx.globalAlpha = 0.3;

    const s = e;
    const x = sx(j.x);
    const pied = sy(j.y);
    const enLair = j.y > 0.5 && !(j.historique ? j.historique[j.historique.length - 1]?.sol : j.sol);
    const d = j.dir < 0 ? -1 : 1;
    const teteR = RAYON_TETE * s;       // rayon de la tête (la photo fait 3,4 fois ce rayon)
    const balance = j.phase ? Math.sin(j.phase) * 0.6 : (enLair ? 0.2 : 0.3);

    ctx.strokeStyle = j.couleur;
    ctx.lineWidth = Math.max(2, 3.5 * s);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();

    let teteX, teteY, main;
    if (j.baisse) {
      // Accroupi très bas : plié en deux, la tête presque au niveau des pieds
      const hanche = { x: x - d * 6 * s, y: pied - 16 * s };
      const epaule = { x: x + d * 8 * s, y: pied - 24 * s };
      // (la tête, posée devant les épaules, touche presque le sol)
      teteX = x + d * (6 * s + teteR); teteY = pied - teteR - 2 * s;
      const pas = Math.sin(j.phase) * 4 * s;
      ctx.moveTo(hanche.x, hanche.y); ctx.lineTo(x + d * 4 * s, pied - 8 * s); ctx.lineTo(x + d * (2 * s) + pas, pied);
      ctx.moveTo(hanche.x, hanche.y); ctx.lineTo(x - d * 12 * s, pied - 7 * s); ctx.lineTo(x - d * 10 * s - pas, pied);
      ctx.moveTo(hanche.x, hanche.y); ctx.lineTo(epaule.x, epaule.y);
      main = { x: teteX + d * (teteR + 4 * s), y: pied - 6 * s };   // le pistolet dépasse devant la tête
      ctx.moveTo(epaule.x, epaule.y); ctx.lineTo(main.x, main.y);
    } else {
      const hanche = pied - 34 * s;
      const epaule = pied - 62 * s;
      teteX = x; teteY = epaule - teteR - 2 * s;
      ctx.moveTo(x, epaule); ctx.lineTo(x, hanche);
      const jambe = 36 * s;
      ctx.moveTo(x, hanche);
      ctx.lineTo(x + Math.sin(balance) * jambe, hanche + Math.cos(balance) * jambe);
      ctx.moveTo(x, hanche);
      ctx.lineTo(x - Math.sin(balance) * jambe, hanche + Math.cos(balance) * jambe);
      // bras arrière qui balance, bras avant tendu avec le pistolet
      const brasY = epaule + 4 * s;
      ctx.moveTo(x, brasY);
      ctx.lineTo(x - d * Math.abs(Math.sin(balance)) * 22 * s, brasY + 22 * s);
      main = { x: x + d * 20 * s, y: pied - 52 * s };
      ctx.moveTo(x, brasY); ctx.lineTo(main.x, main.y);
    }
    ctx.stroke();

    // Tête : la photo choisie si elle est chargée, sinon un rond
    const photo = imageTete(j.tete);
    let hautTete = teteY - teteR;
    if (photo) {
      const { cx, cy, ...cadrage } = cadrageTete(j.tete), taille = cadrage.taille * teteR;
      ctx.save();
      ctx.translate(teteX, teteY);
      if (d < 0) ctx.scale(-1, 1);
      ctx.drawImage(photo, -cx * taille, -cy * taille, taille, taille);
      ctx.restore();
      hautTete = teteY - cy * taille;
    } else {
      ctx.strokeStyle = j.couleur;
      ctx.lineWidth = Math.max(2, 3.5 * s);
      ctx.beginPath();
      ctx.arc(teteX, teteY, teteR, 0, Math.PI * 2);
      ctx.fillStyle = "#f4f1ea";   // rempli de la couleur du fond : cache le bras qui passe derrière
      ctx.fill();
      ctx.stroke();
    }
    // le pistolet par-dessus la tête (les cheveux longs ne le cachent pas)
    dessinerPistolet(main.x, main.y, d, s);

    // Nom au-dessus (et pour moi, la recharge du pistolet)
    ctx.fillStyle = j.couleur;
    ctx.font = (estMoi ? "700 " : "600 ") + Math.max(12, Math.round(15 * s)) + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(j.nom + (monde.phase === "attente" && j.pret ? " ✓" : ""), teteX, hautTete - 8 * s);
    // Flèches inversées par un fantôme : un petit signe bleu au-dessus du nom, visible par tous
    if (estMoi ? maintenant < moi.inverseJusqua : j.inverse) {
      ctx.save(); ctx.fillStyle = "#2563eb"; ctx.font = "900 " + Math.round(20 * s) + "px system-ui, sans-serif";
      ctx.fillText("⇄", teteX, hautTete - 24 * s - Math.abs(Math.sin(maintenant / 200)) * 4 * s); ctx.restore();
    }
    // Potions bues : une petite fiole pour chacune, à côté du nom
    for (let n = 0; n < (j.potions || 0); n++) {
      dessinerPotion(teteX - ctx.measureText(j.nom).width / 2 - (13 + n * 14) * s, hautTete - 16 * s, s * 0.7);
    }
    // Barre de recharge du pistolet (pour tout le monde). Pour un autre joueur, on
    // la calcule à partir de l'heure de son dernier tir, sur notre affichage décalé.
    let reste = 0;
    if (estMoi) reste = Math.min(1, Math.max(0, moi.prochainTir - maintenant) / moi.recharge);
    else if (j.dernierTir !== undefined && j.decalage !== undefined) {
      reste = Math.max(0, Math.min(1, (j.dernierTir + j.recharge - (maintenant - j.decalage)) / j.recharge));
    }
    {
      if (reste > 0) {
        const l = 30 * s, yb = hautTete - 5 * s;
        ctx.fillStyle = "#0000001f";
        ctx.fillRect(teteX - l / 2, yb, l, 3 * s);
        ctx.fillStyle = j.couleur;
        ctx.fillRect(teteX - l / 2, yb, l * (1 - reste), 3 * s);
      }
    }
    ctx.restore();
  }

  requestAnimationFrame(boucle);
}
