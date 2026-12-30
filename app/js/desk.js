// The desktop program: native windows for saving, media read from where it lies on disk, exports written straight to disk.
// In a browser there is no bridge and `desk` is null, so everything else keeps its web behaviour.
const D = globalThis.laqtaDesk;
let n = 0;
export const desk = D
  ? {
      project: null,
      pathOf: (f) => {
        try {
          return (f instanceof File && D.pathOf(f)) || '';
        } catch {
          return '';
        }
      },
      /* Real File objects for paths on disk: nothing is read or copied until somebody asks for the bytes. */
      async files(paths) {
        if (!paths.length) return [];
        const id = 'desk-in-' + n++,
          i = document.createElement('input');
        i.type = 'file';
        i.multiple = true;
        i.id = id;
        i.style.display = 'none';
        document.body.append(i);
        try {
          const got = new Promise((r) => {
              i.addEventListener('change', () => r([...i.files]), { once: true });
            }),
            ok = await D.setFiles(id, paths);
          if (!ok) return [];
          return await Promise.race([got, new Promise((r) => setTimeout(() => r([...i.files]), 8000))]);
        } finally {
          i.remove();
        }
      },
      exists: (p) => D.exists(p),
      resolve: (list, base) => D.resolve(list, base),
      relative: (base, list) => D.relative(base, list),
      locate: async (f, needs) => desk.files(await D.locate(desk.pathOf(f) || desk.project || '', needs)),
      saveAs: (name, label) => D.saveAs(name, label),
      folder: () => D.folder(),
      join: (a, b) => D.join(a, b),
      reveal: (p) => D.reveal(p),
      theme: (...a) => D.theme(...a),
      title: (s, d) => D.title(s, d),
      plugins: () => D.plugins(),
      onOpen: (f) => D.onOpen(f),
      ready: () => D.ready(),
      version: D.version,
      licences: D.licences && (() => D.licences()),
      busy: (p) => {
        D.busy?.(p);
      },
      onBye: (f) =>
        D.onBye?.(async () => {
          try {
            await f();
          } finally {
            D.bye();
          }
        }),
      /* A file being written, at any position, in pieces. */
      async writer(path) {
        const id = await D.open(path),
          CH = 4194304;
        let end = 0,
          bad = null;
        const put = async (at, data) => {
          for (let o = 0; o < data.length; o += CH) await D.write(id, at + o, data.slice(o, o + CH));
          end = Math.max(end, at + data.length);
        };
        return {
          path,
          stream: new WritableStream({
            write: (c) => put(c.position ?? end, c.data instanceof Uint8Array ? c.data : new Uint8Array(c.data)),
          }),
          async put(blob) {
            for (let o = 0; o < blob.size; o += CH)
              await put(o, new Uint8Array(await blob.slice(o, o + CH).arrayBuffer()));
          },
          close: () => D.close(id, true),
          drop: () => (bad ||= D.close(id, false)),
        };
      },
      async write(path, blob) {
        const w = await desk.writer(path);
        try {
          await w.put(blob);
          await w.close();
          return true;
        } catch (e) {
          await w.drop();
          throw e;
        }
      },
    }
  : null;
if (desk) document.documentElement.classList.add('desk');
