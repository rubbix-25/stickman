"""Serveur local de développement (uniquement sur ce PC, 127.0.0.1).

- Sert les fichiers du jeu, comme `python -m http.server`.
- GET  /outils/photos          -> liste des photos de pictures/people/<personne>/
- POST /outils/tetes/commencer  -> prépare un dossier à part (pictures/tetes_en_cours/)
- POST /outils/tetes/<nom>.webp -> enregistre une tête découpée dans ce dossier à part
- POST /outils/tetes/liste.json -> enregistre la liste des têtes dans ce dossier à part
- POST /outils/tetes/terminer   -> copie l'ancien tetes/ dans pictures/sauvegardes/tetes-<date>/,
                                   puis met les nouvelles têtes à sa place
- POST /outils/sources          -> enregistre pictures/tetes_sources.json (quelle photo a donné
                                   quelle tête de boss), écrit par l'extraction
- POST /outils/roles            -> outil expressions.html : enregistre les rôles des photos dans
                                   pictures/roles.json et les applique à tetes/liste.json
                                   (sans nouvelle extraction ; les deux fichiers sont sauvegardés avant)

Le dossier tetes/ n'est donc jamais vidé : une extraction interrompue ne change rien,
et chaque extraction terminée laisse une sauvegarde de la version d'avant.

Lancement : python outils/serveur.py 8000
"""
import json
import os
import re
import shutil
import sys
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PERSONNES = os.path.join(RACINE, "pictures", "people")  # un sous-dossier par personne
TETES = os.path.join(RACINE, "tetes")
EN_COURS = os.path.join(RACINE, "pictures", "tetes_en_cours")   # préparation (privé, jamais publié)
SAUVEGARDES = os.path.join(RACINE, "pictures", "sauvegardes")
ROLES = os.path.join(RACINE, "pictures", "roles.json")
SOURCES = os.path.join(RACINE, "pictures", "tetes_sources.json")
CLES_ROLES = ("yeux", "bouche", "ha", "he", "ho")
EXTENSIONS = (".jpg", ".jpeg", ".png", ".webp", ".mp3")   # photos, et sons des boss
NOM_VALIDE = re.compile(r"^[a-z0-9_-]{1,60}\.(webp|mp3)$|^liste\.json$")


class Gestionnaire(SimpleHTTPRequestHandler):
    # Connexions gardées ouvertes : en les fermant après chaque fichier (HTTP/1.0),
    # Windows coupait parfois la fin des gros fichiers
    protocol_version = "HTTP/1.1"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=RACINE, **kwargs)

    def end_headers(self):
        # Pas de cache en local : on voit toujours la dernière version
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def repondre_json(self, code, donnees):
        corps = json.dumps(donnees).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(corps)))
        self.end_headers()
        self.wfile.write(corps)

    def do_GET(self):
        if self.path.split("?")[0] == "/outils/photos":
            photos = []
            if os.path.isdir(PERSONNES):
                for personne in sorted(os.listdir(PERSONNES)):
                    dossier = os.path.join(PERSONNES, personne)
                    if os.path.isdir(dossier):
                        # taille et date : l'extraction s'en sert pour savoir si une photo a changé
                        for f in sorted(os.listdir(dossier)):
                            if f.lower().endswith(EXTENSIONS):
                                st = os.stat(os.path.join(dossier, f))
                                photos.append({"personne": personne, "fichier": f, "taille": st.st_size, "date": int(st.st_mtime)})
            return self.repondre_json(200, photos)
        return super().do_GET()

    def do_POST(self):
        chemin = self.path.split("?")[0]
        if chemin == "/outils/tetes/commencer":
            # seul le dossier de préparation est remis à zéro, jamais tetes/
            shutil.rmtree(EN_COURS, ignore_errors=True)
            os.makedirs(EN_COURS)
            return self.repondre_json(200, {"ok": True})

        if chemin == "/outils/tetes/terminer":
            if not os.path.isfile(os.path.join(EN_COURS, "liste.json")):
                return self.repondre_json(409, {"ok": False, "erreur": "extraction incomplète : tetes/ n'est pas touché"})
            sauvegarde = None
            if os.path.isdir(TETES) and os.listdir(TETES):
                sauvegarde = os.path.join(SAUVEGARDES, "tetes-" + time.strftime("%Y%m%d-%H%M%S"))
                shutil.copytree(TETES, sauvegarde)        # copie d'abord...
            os.makedirs(TETES, exist_ok=True)
            for f in os.listdir(EN_COURS):                # ...puis remplace fichier par fichier
                os.replace(os.path.join(EN_COURS, f), os.path.join(TETES, f))
            nouveaux = set(os.listdir(TETES))
            gardes = json.load(open(os.path.join(TETES, "liste.json"), encoding="utf-8"))
            utiles = {"liste.json"} | {t["fichier"] for t in gardes.get("tetes", [])} \
                | {i["fichier"] for b in gardes.get("boss", []) for i in b.get("images", [])} \
                | {s["fichier"] for b in gardes.get("boss", []) for s in b.get("sons", [])}
            for f in nouveaux - utiles:                   # anciennes têtes devenues inutiles (elles sont dans la sauvegarde)
                os.remove(os.path.join(TETES, f))
            os.rmdir(EN_COURS)
            return self.repondre_json(200, {"ok": True, "sauvegarde": sauvegarde and os.path.relpath(sauvegarde, RACINE)})

        if chemin == "/outils/sources":
            donnees = self.lire_json()
            if not isinstance(donnees, dict):
                return self.repondre_json(400, {"erreur": "format"})
            ecrire_json(SOURCES, donnees)
            return self.repondre_json(200, {"ok": True})

        if chemin == "/outils/roles":
            donnees = self.lire_json()
            if not isinstance(donnees, dict):
                return self.repondre_json(400, {"erreur": "format"})
            try:
                return self.repondre_json(200, appliquer_roles(donnees))
            except Exception as e:  # noqa: BLE001
                return self.repondre_json(500, {"ok": False, "erreur": str(e)})

        if chemin.startswith("/outils/tetes/"):
            nom = chemin[len("/outils/tetes/"):]
            if not NOM_VALIDE.match(nom):
                return self.repondre_json(400, {"erreur": "nom invalide"})
            taille = int(self.headers.get("Content-Length", 0))
            if taille > 2_000_000:
                return self.repondre_json(413, {"erreur": "trop gros"})
            if not os.path.isdir(EN_COURS):
                return self.repondre_json(409, {"erreur": "appeler d'abord /outils/tetes/commencer"})
            with open(os.path.join(EN_COURS, nom), "wb") as f:
                f.write(self.rfile.read(taille))
            return self.repondre_json(200, {"ok": True, "fichier": nom})

        return self.repondre_json(404, {"erreur": "inconnu"})

    def lire_json(self):
        taille = int(self.headers.get("Content-Length", 0))
        if taille > 2_000_000:
            return None
        try:
            return json.loads(self.rfile.read(taille).decode("utf-8"))
        except ValueError:
            return None


def ecrire_json(chemin, donnees, indent=2):
    tmp = chemin + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(donnees, f, ensure_ascii=False, indent=indent)
    os.replace(tmp, chemin)


def appliquer_roles(choix):
    """choix = { personne: { "roles": { yeux: [photos], bouche: [...], ha/he/ho: [...] },
                             "ignorees": [photos] } }"""
    roles = json.load(open(ROLES, encoding="utf-8")) if os.path.isfile(ROLES) else {}
    sources = json.load(open(SOURCES, encoding="utf-8")) if os.path.isfile(SOURCES) else {}
    liste_chemin = os.path.join(TETES, "liste.json")
    liste = json.load(open(liste_chemin, encoding="utf-8"))
    date = time.strftime("%Y%m%d-%H%M%S")
    os.makedirs(SAUVEGARDES, exist_ok=True)
    if os.path.isfile(ROLES):
        shutil.copy(ROLES, os.path.join(SAUVEGARDES, f"roles-{date}.json"))
    shutil.copy(liste_chemin, os.path.join(SAUVEGARDES, f"liste-{date}.json"))

    a_extraire = []
    for personne, c in choix.items():
        if not isinstance(c, dict):
            continue
        rp = roles.setdefault(personne, {})
        for k in CLES_ROLES:
            rp[k] = [f for f in c.get("roles", {}).get(k, []) if isinstance(f, str)]
        ignorees = {f for f in c.get("ignorees", []) if isinstance(f, str)}
        reglages = rp.setdefault("reglages", {})
        for f, r in list(reglages.items()):
            if r.get("ignorer") and f not in ignorees:      # photo remise en service
                r.pop("ignorer")
                if not r:
                    reglages.pop(f)
                a_extraire.append(f"{personne}/{f}")
        for f in ignorees:
            reglages.setdefault(f, {})["ignorer"] = True
        # liste.json : on retire les photos écartées et on recalcule les rôles (numéros d'images)
        src = sources.get(personne, {})
        for b in liste.get("boss", []):
            if not b.get("images") or b["images"][0]["fichier"] not in src:
                continue
            b["images"] = [i for i in b["images"] if src.get(i["fichier"]) not in ignorees]
            num = {src.get(i["fichier"]): n for n, i in enumerate(b["images"])}
            b["roles"] = {k: [num[f] for f in rp[k] if f in num] for k in CLES_ROLES}
    ecrire_json(ROLES, roles)
    ecrire_json(liste_chemin, liste, indent=1)
    return {"ok": True, "aExtraire": a_extraire}


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    print(f"Serveur local sur http://localhost:{port}")
    ThreadingHTTPServer(("127.0.0.1", port), Gestionnaire).serve_forever()
