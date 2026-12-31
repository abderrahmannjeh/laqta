# Laqta

[Guide en français](README.md)

A motion graphics and video editor for Windows, in the spirit of After Effects. It is free, needs no subscription and works offline.

![The main window: effects library, preview, properties and timeline](docs/captures/apercu.png)

## What it does

- **Auto film**: a voice and some pictures become an edited film, ready to export
- **Animation**: layers, masks, mattes, keyframes, curves and expressions
- **Effects**: 192 built-in effects and 320 free plugins in the ISF format
- **3D**: solid text and shapes, OBJ and GLB models, cameras, lights and shadows
- **Cinema**: colour looks, film styles, transitions, fire, rain, titles and sounds ready to use
- **Characters**: 15 animated characters and 10 places
- **Tools**: motion tracking, stabilisation, roto brush, puppet, frame-by-frame drawing
- **Import**: After Effects, Photoshop and Lottie projects, SVG and subtitles
- **Sizes**: landscape, square, cinema, and vertical for TikTok, Reels and Shorts, up to 4K
- **Export**: MP4, WebM, GIF, PNG and WAV, with a queue

The interface is in English. For Arabic: menu ☰, then **Language · اللغة**, then **العربية**.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/captures/film-auto.png" alt="The auto film window, with the voice, four pictures and the settings"><br><b>Auto film</b>: the red lines are the cuts, placed in the pauses of the voice</td>
    <td width="50%"><img src="docs/captures/arabe.png" alt="The Arabic interface, with a vertical film and its title"><br><b>Arabic interface</b>: the film that comes out, still editable</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/captures/courbes.png" alt="Scale curve of a subtitle in the timeline"><br><b>Curves</b>: the speed of an animation is set by hand</td>
    <td width="50%"><img src="docs/captures/effets.png" alt="Comic dots over the whole picture"><br><b>Effects</b>: every setting can be animated</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/captures/titre-3d.png" alt="The word LAQTA in 3D, with its shadow on the ground"><br><b>3D</b>: a solid title lit by two lights</td>
    <td width="50%"><img src="docs/captures/vue-3d.png" alt="The same scene from the side, with the camera and the light"><br><b>3D views</b>: the same scene from the side, with its camera</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/captures/cinema.png" alt="A trailer with flames and the title ONE SECRET"><br><b>Cinema</b>: the film trailer template</td>
    <td width="50%"><img src="docs/captures/personnages.png" alt="Two characters talking in a town by the sea"><br><b>Characters</b>: the cartoon template</td>
  </tr>
</table>

![The MP4 export window](docs/captures/export.png)

**Export**: format, size, frames per second and quality

## Make a film from a voice and pictures

1. Open the menu ☰, then **Auto film from a voice and pictures…**
2. Choose the recorded voice, then add pictures or clips. Drag them to change their order.
3. Choose the format, the pace, the transitions and the film style.
4. For words on the screen, paste what the voice says. Laqta shows each sentence at the right moment. An SRT text keeps its own times.
5. Click **Make the film** to retouch it, or **Make and export** to export it straight away.

Laqta hears the pauses of the voice, but it does not understand the words: the text has to come from you.

## Languages

| Part | Language |
| --- | --- |
| Editor | JavaScript (ES modules), with no framework and no build step |
| Interface | HTML and CSS |
| Effects and rendering | GLSL: WebGL 2 shaders written in the JavaScript files |
| Windows program | Electron (Node.js) |
| Installer | NSIS, with a script made by `build/installer.mjs` |

## Run it

You need [Node.js](https://nodejs.org) 22.12 or later. In this folder:

```
npm install
npm start
```

The first start downloads Electron (about 150 MB). After that, change a file in `app/`, then reload the window with `location.reload()` in the console, or run `npm start` again. **F12** opens the developer tools.

To work in Chrome or Edge, without Electron:

```
npm run web
```

then open http://localhost:8123. All the effects are there, with the 320 plugins. Files are saved as downloads.

## Build the Windows program

```
npm run build win32
npm run installer
```

The first command makes `dist/Laqta-win32-x64/Laqta.exe`, which runs without being installed. The second makes `dist/Laqta-Setup.exe` in a few minutes. It needs [NSIS](https://nsis.sourceforge.io), which is free.

The version number is in `package.json`, `package-lock.json`, `preload.cjs` and `app/js/dialogs.js`. `npm test` checks that the four agree.

## Test it

```
npm test
npm run test:app
```

The first command takes a second. It checks the project, the plan of the auto film, the plugins, the small server and the Arabic list. The second opens the real program and uses it: it draws every effect, exports a film in every format, saves a project and opens it again, and switches the interface to Arabic. It takes one to three minutes. To try a program that is already built:

```
node test/app.mjs dist/Laqta-win32-x64/Laqta.exe
```

On GitHub, `.github/workflows/tests.yml` runs these tests on every pull request and on every push to `main`, on Linux and on Windows. The result shows in the pull request and in the **Actions** tab.

## What is in the folder

```
main.cjs, preload.cjs   the Electron window and the access to the files of the PC
plugins.cjs             reads the plugins of app/plugins/, for the window and for the browser
app/index.html          the page
app/css/                the styles, and the fonts declared in fonts.css
app/js/                 the editor (see below)
app/fonts/              the fonts
app/plugins/            320 free effects in the ISF format
app/vendor/             outside libraries
build/                  the scripts that make the program
test/                   the tests
.github/workflows/      the tests that GitHub runs
docs/captures/          the pictures of this page
```

### The files of `app/js`

**Core**

- `main.js`: start, window, menus, keyboard shortcuts
- `model.js`: the project (scenes, layers, properties, keyframes, history)
- `expr.js`: the interpreter of expressions
- `util.js`: shared tools
- `text.js`, `ar.js`: the texts of the interface, and their Arabic translation

**Rendering**

- `render.js`: turns a scene at a given moment into a picture
- `gl.js`: the WebGL 2 layer (programs, textures, blurs)
- `raster.js`, `vector.js`: text and vector shapes
- `mesh.js`, `light.js`: 3D objects, imported models, lights and shadows
- `play.js`, `ram.js`, `queue.js`: playback, export, preview in memory, export queue

**Effects**

- `effects.js`, `effects2.js`, `effects3.js`: the 192 built-in effects
- `fxkit.js`: shortcuts to declare the settings of an effect
- `isf.js`: ISF plugins and Shadertoy code
- `trans.js`, `cuts.js`: transitions
- `looks.js`: colour looks
- `audiofx.js`: sound effects

**Interface**

- `viewer.js`: the preview and its handles
- `timeline.js`: the timeline and the curves
- `props.js`: the properties panel
- `library.js`, `cinema.js`: the library and the Cinema tab
- `dialogs.js`, `widgets.js`, `rulers.js`, `scopes.js`, `contents.js`, `kit.js`: windows, buttons, rulers, scopes, special panels

**Ready-made material**

- `presets.js`, `ready.js`, `shapes.js`, `mine.js`: movements, styles, titles, shapes, personal presets
- `actor.js`, `sets.js`: characters and places
- `autofilm.js`, `cutplan.js`: the auto film, and the calculation of its cuts, framings and words
- `sfx.js`: the sounds that the program makes

**Tools**

- `tools.js`, `paint.js`, `onion.js`, `puppet.js`: brush, frame-by-frame drawing, puppet
- `roto.js`, `seg.js`, `matte.js`: roto brush
- `track.js`, `solve.js`, `cv.js`, `flow.js`, `feed.js`, `worker.js`: tracking, 3D camera, stabilisation, smooth slow motion
- `trace.js`, `outline.js`, `arrange.js`, `assist.js`, `beat.js`: tracing, alignment, helpers, music

**Files**

- `files.js`, `media.js`, `desk.js`: projects, media, access to the disk
- `imports.js`, `aep.js`, `aemap.js`, `psd.js`, `lottie.js`, `svg.js`, `subs.js`: import from After Effects, Photoshop, Lottie, SVG and subtitles

## How a project is made

A project is a plain JSON object, `S.P` in `model.js`:

- `S.P.comps` holds the scenes. A scene has a size, a duration and a list `layers`, with the top layer first.
- Each setting of a layer is an object `{ v, k, x }`: the value, the keyframes, the expression.
- After a change, call `commit()`: it records the step in the history and draws again.

In the console (F12), `laqta.S.P` shows the open project.

The calls to `window.claude` and the `claude-…` tags are only for the online version on claude.ai. Elsewhere they do nothing: keep them or remove them.

## Add an effect

The easiest way: put a `.fs` file in the [ISF](https://isf.video) format into `app/plugins/`. It appears in the Plugins category at the next start.

For a built-in effect, add an entry to the `FX` object in `app/js/effects.js`:

```js
  nightBlue: {
    c: 'color',
    n: 'Night blue',
    p: [n('amount', 'Amount', 60, pct)],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec3 b=vec3(.12,.22,.5)*lum(a.rgb)*1.6; return pr(mix(a.rgb,b,amount*.01),a.a); }`,
  },
```

`c` is the category, `n` the name on the screen, `p` the list of settings and `f` the shader. The panel, the keyframes and the expressions come from `p` by themselves.

## Translate the interface

Each file declares its texts in English with `words({ key: 'Text' })`, and the rest of the code reads them with `T('key')`. The names of effects and settings are in their declarations.

The Arabic translation is in `app/js/ar.js`, one line per text:

```js
  'Render queue': 'قائمة التصدير',
```

To correct a word, change its line. A text that is not in the list stays in English: this is the case of the names of the 320 plugins. A line that begins with `#` is for one key only, when the same English word has two meanings. For another language, make a similar list and add it to `LANGS` and `LISTS`, at the top of `text.js`.

## New in version 2.2

- Auto film
- Arabic interface
- The size of TikTok, Reels and Shorts, and vertical 4K
- The 320 plugins in the browser version
- Two fixes: the first picture of a scene with a camera and motion blur, and the **Weight** list that stayed empty for some fonts

## Licences

`THIRD-PARTY.txt` holds the licences of the libraries, fonts and plugins. If you share Laqta, keep this file with the program: some parts require it (MPL-2.0 for Mediabunny, LGPL-2.1 for the FFmpeg AAC encoder).

`package.json` says `UNLICENSED`, which means private. If you publish the code, choose a licence and change that line.
