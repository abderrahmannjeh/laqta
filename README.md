# Laqta

[English guide](README.en.md)

Éditeur d'animation et de montage vidéo pour Windows, dans l'esprit d'After Effects. Il est gratuit, sans abonnement, et marche sans connexion.

![La fenêtre principale : bibliothèque d'effets, aperçu, propriétés et timeline](docs/captures/apercu.png)

## Ce qu'il sait faire

- **Film automatique** : une voix et des images deviennent un film monté, prêt à exporter
- **Animation** : calques, masques, caches, images clés, courbes et expressions
- **Effets** : 192 effets intégrés et 320 plugins gratuits au format ISF
- **3D** : textes et formes en volume, modèles OBJ et GLB, caméras, lumières et ombres
- **Cinema** : rendus de couleur, styles de film, transitions, feu, pluie, titres et sons prêts à poser
- **Personnages** : 15 personnages animés et 10 décors
- **Outils** : suivi de mouvement, stabilisation, détourage, marionnette, dessin image par image
- **Import** : projets After Effects, Photoshop, Lottie, SVG et sous-titres
- **Formats** : horizontal, carré, cinéma, et vertical pour TikTok, Reels et Shorts, jusqu'à la 4K
- **Export** : MP4, WebM, GIF, PNG et WAV, avec une file d'attente

L'interface est en anglais. Pour la mettre en arabe : menu ☰, puis **Language · اللغة**, puis **العربية**.

## Captures d'écran

<table>
  <tr>
    <td width="50%"><img src="docs/captures/film-auto.png" alt="La fenêtre du film automatique, avec la voix, quatre images et les réglages"><br><b>Film automatique</b> : les traits rouges sont les coupes, posées dans les pauses de la voix</td>
    <td width="50%"><img src="docs/captures/arabe.png" alt="L'interface en arabe, avec un film vertical et son titre"><br><b>Interface en arabe</b> : le film obtenu, encore modifiable</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/captures/courbes.png" alt="Courbe de l'échelle d'un sous-titre dans la timeline"><br><b>Courbes</b> : la vitesse d'une animation se règle à la main</td>
    <td width="50%"><img src="docs/captures/effets.png" alt="Trame de bande dessinée posée sur toute l'image"><br><b>Effets</b> : chaque réglage peut être animé</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/captures/titre-3d.png" alt="Le mot LAQTA en volume, avec son ombre au sol"><br><b>3D</b> : un titre en volume, éclairé par deux lumières</td>
    <td width="50%"><img src="docs/captures/vue-3d.png" alt="La même scène vue de côté, avec la caméra et la lumière"><br><b>Vues 3D</b> : la même scène vue de côté, avec sa caméra</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/captures/cinema.png" alt="Bande-annonce avec des flammes et le titre ONE SECRET"><br><b>Cinema</b> : le modèle de bande-annonce</td>
    <td width="50%"><img src="docs/captures/personnages.png" alt="Deux personnages parlent dans une ville au bord de la mer"><br><b>Personnages</b> : le modèle de dessin animé</td>
  </tr>
</table>

![La fenêtre d'export en MP4](docs/captures/export.png)

**Export** : format, taille, images par seconde et qualité

## Faire un film avec une voix et des images

1. Ouvre le menu ☰, puis **Auto film from a voice and pictures…**
2. Choisis l'enregistrement de la voix, puis ajoute des images ou des vidéos. Fais-les glisser pour changer leur ordre.
3. Choisis le format, le rythme, les transitions et le style de film.
4. Si tu veux du texte à l'écran, colle ce que dit la voix. Laqta place chaque phrase au bon moment. Un texte SRT garde ses propres temps.
5. Clique sur **Make the film** pour le retoucher, ou sur **Make and export** pour l'exporter tout de suite.

Laqta entend les pauses de la voix, mais il ne comprend pas les mots : c'est à toi de donner le texte.

## Langages

| Partie | Langage |
| --- | --- |
| Éditeur | JavaScript (modules ES), sans framework et sans étape de compilation |
| Interface | HTML et CSS |
| Effets et rendu | GLSL, c'est-à-dire des shaders WebGL 2 écrits dans les fichiers JavaScript |
| Programme Windows | Electron (Node.js) |
| Installateur | NSIS, avec un script produit par `build/installer.mjs` |

## Lancer le programme

Il faut [Node.js](https://nodejs.org) 22.12 ou plus récent. Dans ce dossier :

```
npm install
npm start
```

Le premier démarrage télécharge Electron (environ 150 Mo). Ensuite, modifie un fichier dans `app/`, puis recharge la fenêtre avec `location.reload()` dans la console, ou relance `npm start`. La touche **F12** ouvre les outils de développement.

Pour travailler dans Chrome ou Edge, sans Electron :

```
npm run web
```

puis ouvre http://localhost:8123. Tous les effets y sont, avec les 320 plugins. Les fichiers s'enregistrent par téléchargement.

## Fabriquer le programme Windows

```
npm run build win32
npm run installer
```

La première commande crée `dist/Laqta-win32-x64/Laqta.exe`, qui marche sans installation. La seconde crée `dist/Laqta-Setup.exe` en quelques minutes. Elle a besoin de [NSIS](https://nsis.sourceforge.io), qui est gratuit.

Le numéro de version se change dans `package.json`, `package-lock.json`, `preload.cjs` et `app/js/dialogs.js`. `npm test` vérifie que les quatre sont d'accord.

## Tester

```
npm test
npm run test:app
```

La première commande vérifie en une seconde le projet, le plan du film automatique, les plugins, le petit serveur et la liste arabe. La seconde ouvre le vrai programme et s'en sert : elle dessine tous les effets, exporte un film dans chaque format, enregistre puis rouvre un projet et passe l'interface en arabe. Elle dure une à trois minutes. Pour essayer un programme déjà fabriqué :

```
node test/app.mjs dist/Laqta-win32-x64/Laqta.exe
```

Sur GitHub, `.github/workflows/tests.yml` lance ces tests sur chaque pull request et à chaque envoi sur `main`, sous Linux et sous Windows. Le résultat s'affiche dans la pull request et dans l'onglet **Actions**.

## Organisation du dossier

```
main.cjs, preload.cjs   la fenêtre Electron et l'accès aux fichiers du PC
plugins.cjs             lit les plugins de app/plugins/, pour la fenêtre et pour le navigateur
app/index.html          la page
app/css/                les styles, et les polices déclarées dans fonts.css
app/js/                 l'éditeur (voir plus bas)
app/fonts/              les polices
app/plugins/            320 effets gratuits au format ISF
app/vendor/             les bibliothèques externes
build/                  les scripts de fabrication
test/                   les tests
.github/workflows/      les tests lancés par GitHub
docs/captures/          les images de cette page
```

### Les fichiers de `app/js`

**Cœur**

- `main.js` : démarrage, fenêtre, menus, raccourcis clavier
- `model.js` : le projet (scènes, calques, propriétés, images clés, historique)
- `expr.js` : l'interpréteur des expressions
- `util.js` : outils communs
- `text.js`, `ar.js` : textes de l'interface, et leur traduction en arabe

**Rendu**

- `render.js` : transforme une scène à un instant donné en image
- `gl.js` : la couche WebGL 2 (programmes, textures, flous)
- `raster.js`, `vector.js` : texte et formes vectorielles
- `mesh.js`, `light.js` : objets 3D, modèles importés, lumières et ombres
- `play.js`, `ram.js`, `queue.js` : lecture, export, aperçu en mémoire, file d'export

**Effets**

- `effects.js`, `effects2.js`, `effects3.js` : les 192 effets intégrés
- `fxkit.js` : raccourcis pour déclarer les réglages d'un effet
- `isf.js` : les plugins ISF et le code Shadertoy
- `trans.js`, `cuts.js` : les transitions
- `looks.js` : les rendus de couleur
- `audiofx.js` : les effets sonores

**Interface**

- `viewer.js` : l'aperçu et les poignées
- `timeline.js` : la timeline et les courbes
- `props.js` : le panneau des propriétés
- `library.js`, `cinema.js` : la bibliothèque et l'onglet Cinema
- `dialogs.js`, `widgets.js`, `rulers.js`, `scopes.js`, `contents.js`, `kit.js` : dialogues, boutons, règles, oscilloscopes, panneaux spéciaux

**Contenus prêts à l'emploi**

- `presets.js`, `ready.js`, `shapes.js`, `mine.js` : mouvements, styles, titres, formes, préréglages personnels
- `actor.js`, `sets.js` : les personnages et les décors
- `autofilm.js`, `cutplan.js` : le film automatique, et le calcul de ses coupes, de ses cadrages et de ses textes
- `sfx.js` : les sons fabriqués par le programme

**Outils**

- `tools.js`, `paint.js`, `onion.js`, `puppet.js` : pinceau, dessin image par image, marionnette
- `roto.js`, `seg.js`, `matte.js` : détourage
- `track.js`, `solve.js`, `cv.js`, `flow.js`, `feed.js`, `worker.js` : suivi, caméra 3D, stabilisation, ralenti fluide
- `trace.js`, `outline.js`, `arrange.js`, `assist.js`, `beat.js` : vectorisation, alignement, assistants, musique

**Fichiers**

- `files.js`, `media.js`, `desk.js` : projets, médias, accès au disque
- `imports.js`, `aep.js`, `aemap.js`, `psd.js`, `lottie.js`, `svg.js`, `subs.js` : import d'After Effects, Photoshop, Lottie, SVG et des sous-titres

## Comprendre le modèle

Le projet est un simple objet JSON, `S.P` dans `model.js` :

- `S.P.comps` contient les scènes. Une scène a une taille, une durée et une liste `layers`, le calque du dessus en premier.
- Chaque réglage d'un calque est un objet `{ v, k, x }` : la valeur, les images clés, l'expression.
- Après une modification, appelle `commit()` : il enregistre l'étape dans l'historique et redessine.

Dans la console (F12), `laqta.S.P` montre le projet ouvert.

Les appels à `window.claude` et les balises `claude-…` ne servent qu'à la version en ligne sur claude.ai. Ailleurs, ils ne font rien : tu peux les laisser ou les retirer.

## Ajouter un effet

Le plus simple : dépose un fichier `.fs` au format [ISF](https://isf.video) dans `app/plugins/`. Il apparaît dans la catégorie Plugins au démarrage suivant.

Pour un effet intégré, ajoute une entrée dans l'objet `FX` de `app/js/effects.js` :

```js
  nightBlue: {
    c: 'color',
    n: 'Night blue',
    p: [n('amount', 'Amount', 60, pct)],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec3 b=vec3(.12,.22,.5)*lum(a.rgb)*1.6; return pr(mix(a.rgb,b,amount*.01),a.a); }`,
  },
```

`c` est la catégorie, `n` le nom affiché, `p` la liste des réglages et `f` le shader. Le panneau, les images clés et les expressions se créent tout seuls à partir de `p`.

## Traduire l'interface

Chaque fichier déclare ses textes en anglais avec `words({ clé: 'Texte' })`, et le reste du code les lit avec `T('clé')`. Les noms des effets et des réglages sont dans leurs déclarations.

La traduction arabe est dans `app/js/ar.js`, une ligne par texte :

```js
  'Render queue': 'قائمة التصدير',
```

Pour corriger un mot, change sa ligne. Un texte absent de la liste reste en anglais : c'est le cas des noms des 320 plugins. Une ligne qui commence par `#` ne vaut que pour une clé, quand un même mot anglais a deux sens. Pour une autre langue, crée une liste semblable et ajoute-la dans `LANGS` et `LISTS`, au début de `text.js`.

## Nouveautés de la version 2.2

- Le film automatique
- L'interface en arabe
- Le format TikTok, Reels et Shorts, et la 4K verticale
- Les 320 plugins dans la version navigateur
- Deux corrections : la première image d'une scène avec caméra et flou de mouvement, et la liste **Weight** qui restait vide pour certaines polices

## Licences

`THIRD-PARTY.txt` contient les licences des bibliothèques, des polices et des plugins. Si tu distribues Laqta, garde ce fichier avec le programme : certaines parties l'exigent (MPL-2.0 pour Mediabunny, LGPL-2.1 pour l'encodeur AAC de FFmpeg).

`package.json` indique `UNLICENSED`, c'est-à-dire privé. Si tu publies le code, choisis une licence et change cette ligne.
