"""Serveur local de développement (uniquement sur ce PC, 127.0.0.1).

- Sert les fichiers du jeu, comme `python -m http.server`.
- GET  /outils/photos          -> liste des photos de pictures/people/<personne>/
- POST /outils/tetes/commencer  -> prépare un dossier à part (pictures/tetes_en_cours/)
- POST /outils/tetes/<nom>.webp -> enregistre une tête découpée dans ce dossier à part
- POST /outils/tetes/liste.json -> enregistre la liste des têtes dans ce dossier à part
- POST /outils/tetes/terminer   -> copie l'ancien tetes/ dans pictures/sauvegardes/tetes-<date>/,
                                   puis met les nouvelles têtes à sa place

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


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    print(f"Serveur local sur http://localhost:{port}")
    ThreadingHTTPServer(("127.0.0.1", port), Gestionnaire).serve_forever()
