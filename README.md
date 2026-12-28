# Relais GPS pour Approach S6

Page expérimentale à ouvrir dans Bluefy sur iPhone. Elle nécessite le service Bluetooth privé des versions expérimentales 3.62 à 3.65. Une S6 d’origine ne fournit pas ce service.

## Publier gratuitement sur GitHub Pages

1. Crée un dépôt GitHub public nommé `garmin-gps`. N’ajoute que les fichiers de ce dossier. Le firmware, les sauvegardes et les outils du projet parent doivent rester privés.
2. À la racine du dépôt, place `index.html`, `app.js`, `protocole.js`, `sw.js`, `style.css`, `drapeau.svg`, `.nojekyll` et ce fichier. Décompresse l’archive avant l’envoi.
3. Dans **Settings → Pages**, choisis **Deploy from a branch**, puis **main** et **/(root)**. Enregistre avec **Save**.
4. Attends la publication et copie l’adresse HTTPS affichée dans Pages. Ouvre-la directement dans Bluefy.

[Guide GitHub Pages](https://docs.github.com/fr/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Première partie

Avec la 3.65 et un iPhone déjà jumelé, laisse Garmin Connect fermé. Les versions précédentes exigent une session FIT. Garde Bluefy au premier plan et appuie sur **Connecter ma S6**. Si la montre est invisible, ouvre la liste avant de réactiver le Bluetooth de la S6. Sélectionne uniquement ta montre. Lance « Commencer partie » et autorise la localisation précise. Arrête le partage à la fin de la partie.

Les compteurs indiquent les écritures confirmées par Bluetooth. Vérifie sur la S6 que le parcours apparaît et que la distance varie pendant la marche. Si le service est introuvable, relève le message de diagnostic. Si les écritures sont refusées, vérifie le jumelage et le mode golf. La détection par Bluefy et le fonctionnement en partie restent à confirmer sur matériel.

La page ne conserve et ne transmet au réseau aucune position. Les fichiers statiques peuvent être mis en cache si le navigateur accepte les service workers. Vérifie le statut dans **Confidentialité et diagnostic** et teste le rechargement sans Internet avant de partir. Les envois sont suspendus lorsque la page est masquée. L’écran doit rester allumé.

Une altitude absente, une précision supérieure à 25 m ou une mesure vieille de plus de 3,5 secondes suspend les envois. Le format v1 utilise 20 octets, en ordre petit-boutiste. Aucune écriture n’est faite sur le service FIT.

Après une modification des fichiers, incrémente le numéro du cache dans `sw.js` puis ferme les anciens onglets du site et recharge en ligne.
