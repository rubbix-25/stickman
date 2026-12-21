// ====================================================================
// Réglages du jeu
//
// On peut changer les valeurs ci-dessous sans toucher au reste du code.
// Après un changement : recharger la page (Ctrl+F5). Pour que les amis en
// profitent, il faut remettre le jeu en ligne. Tous les joueurs d'une partie
// doivent avoir les mêmes réglages (sinon ils ne verraient pas le même monde).
//
// Repère : le monde est fait de « tronçons ». L'écran de départ est vide (seulement des
// plates-formes) ; le tronçon 0 commence à son bord droit et entre à l'écran dès le début,
// puis un nouveau tronçon arrive toutes les tronconS secondes (voir juste en dessous).
// Les « apresS » se comptent depuis le début de la partie : avec des tronçons de 15 s,
// apresS: 0 → dès le tronçon 0, apresS: 15 → à partir du tronçon 1, apresS: 45 → du tronçon 3...
// ====================================================================

window.REGLAGES = {
  tronconS: 15,          // durée d'un tronçon (s) : drones, cœurs, potions et trous sont tirés
                         // au sort pour chaque tronçon (plus court = plus souvent)

  boss: {
    actifs: true,        // false : aucun boss
    ordre: "ABC",        // ordre des types, répété en boucle. A : tête géante à lasers,
                         // B : tête qui surgit dans un coin, C : dragon à 3 têtes.
                         // Exemples : "ABC", "AABBC", "CBA", "C" (que des dragons)
    premierS: 45,        // secondes avant l'arrivée du premier boss
    entreDeuxS: 30,      // secondes entre la mort d'un boss et l'arrivée du suivant
    vies: { A: 10, B: 5, C: 3 },   // tirs pour battre chaque type de boss, PAR JOUEUR encore en vie à son
                                   // arrivée (dragon : pour chacune de ses 3 têtes). Ex. : à 4 joueurs en vie,
                                   // A: 10 → 40 tirs, B: 5 → 20, C: 3 → 12 par tête
    accelerationPct: 20, // chaque boss attaque X % plus vite que le précédent du même type
    animation: 1,        // style des yeux et de la bouche : 0 = marionnette d'origine, 1 = marionnette
                         // soignée, 2 = élastique, 3 = cartoon, 4 = muppet, 5 = possédé
                         // (une personne peut avoir le sien : "animation" dans pictures/roles.json)
                         // (comparaison : http://localhost:8000/outils/animations.html)
  },

  drones: {
    actifs: true,        // false : aucun drone (ni rouge, ni violet)
    tirS: 1.5,           // un tir de drone violet toutes les X secondes

    // Le tronçon -1 : la partie droite de l'écran de départ, déjà à l'écran
    // quand la partie commence. Mettre des drones ici : il y en a dès le début.
    tronconMoins1: { rouges: 1, violets: 0 },

    // Les premiers tronçons, réglés à la main : nombre exact de drones dans chacun
    // (tronçon 0, puis 1, 2, 3 ; on peut en ajouter ou en enlever). Ils passent avant
    // les réglages rouges / violets ci-dessous, qui servent pour tous les tronçons suivants.
    premiersTroncons: [
      { rouges: 1, violets: 0 },   // tronçon 0 (de 0 à 15 s)
      { rouges: 0, violets: 1 },   // tronçon 1 (de 15 à 30 s)
      { rouges: 2, violets: 0 },   // tronçon 2 (de 30 à 45 s)
      { rouges: 0, violets: 0 },   // tronçon 3 (de 45 à 60 s)
    ],

    // Pour les tronçons suivants, pour chaque type : nombre de drones par tronçon, tiré au
    // hasard entre min et max, à partir de apresS secondes de jeu (0 : dès le tronçon 0).
    // apres3Boss : autres min et max pour les tronçons qui arrivent après la mort du 3e boss
    // (une fois les trois types de boss découverts). Sans apres3Boss : mêmes min et max.
    // apres6Boss : pareil, après la mort du 6e boss. Sans apres6Boss : ceux d'apres3Boss.
    rouges: {
      actifs: true,      // false : aucun drone rouge
      apresS: 0,
      min: 1,
      max: 3,
      apres3Boss: { min: 2, max: 4 },
      apres6Boss: { min: 2, max: 5 },
    },
    violets: {           // ceux qui tirent
      actifs: true,      // false : aucun drone violet
      apresS: 24,
      min: 0,
      max: 1,
      apres3Boss: { min: 0, max: 2 },
      apres6Boss: { min: 1, max: 2 },
    },
  },

  // Cœurs et potions n'arrivent qu'après la mort du 1er boss
  coeurs: {
    chancePct: 50,       // chance qu'un tronçon contienne un cœur
  },

  potions: {
    chancePct: 50,       // chance qu'un tronçon contienne une potion
  },

  trous: {
    chancePct: 45,       // chance qu'un tronçon ait un trou dans le sol
  },

  musique: {
    volume: 0.35,         // musique de fond (audio/musique.mp3) : 0 = coupée, 1 = plein volume
  },

  fantome: {
    toucherPourRevivre: 1, // un fantôme dont UNE onde bleue touche au moins X joueurs ressuscite,
                           // avec min(X, 3) cœurs (0 = jamais de résurrection)
    inversionS: 10,        // durée (s) des flèches inversées pour les joueurs touchés par l'onde
  },

  joueurs: {
    vies: 3,             // vies (cœurs) au début de la partie, et maximum
    gravite: 2050,       // plus grand = sauts et chutes plus rapides (avant : 1700). La hauteur
                         // du saut ne change pas.
  },

  points: {
    droneRouge: 5,       // points pour un drone rouge détruit
    droneViolet: 10,      // points pour un drone violet (ceux qui tirent) détruit
    toucherBoss: 1,      // points à chaque tir qui touche un boss
  },
};
