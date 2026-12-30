// The render queue: several exports lined up and made one after the other.
import { S, comp } from './model.js';
import { exportComp, FORMATS, range } from './play.js';
import { saveFile, safeName } from './files.js';
import { view, redraw } from './viewer.js';
import { dialog, icon, btn, toast } from './widgets.js';
import { h, uid, bytes, timecode } from './util.js';
import { desk } from './desk.js';
import { T, words } from './text.js';

words({
  queueT: 'Render queue',
  qAdd: 'Add to queue',
  qAdded: 'Added to the render queue',
  qGo: 'Render all',
  qNone: 'The queue is empty. Choose Export, then Add to queue.',
  qWait: 'Waiting',
  qRun: 'Rendering',
  qDone: 'Done',
  qFail: 'Failed',
  qSkip: 'Stopped',
  qRm: 'Remove',
  qStop: 'Stop',
  qSaved: 'Saved',
  qAll: 'files ready',
});
export const queue = [];
export function enqueue(st, dims) {
  const C = comp();
  queue.push({ id: uid(), comp: C.id, name: C.name, st: { ...st }, w: dims[0], h: dims[1], state: 'wait', p: 0 });
  toast(`${T('qAdded')} (${queue.length})`);
}
const span = (q) => {
  const C = S.P.comps[q.comp];
  return C ? (q.st.part === 'wa' && C.wa ? range(C) : [0, C.dur]) : [0, 0];
};

export function queueDialog(R) {
  const list = h('div.qlist'),
    go = h('button.pri', { type: 'button', id: 'q-go' }, icon('export'), T('qGo'));
  let ac = null;
  const row = (q) => {
    const [a, b] = span(q),
      gone = !S.P.comps[q.comp],
      st = h(
        'span.qs.' + q.state,
        null,
        q.state === 'run'
          ? `${Math.round(q.p * 100)}%`
          : T({ wait: 'qWait', done: q.saved ? 'qSaved' : 'qDone', fail: 'qFail', stop: 'qSkip' }[q.state]),
      );
    q.show = () => {
      if (q.state === 'run') {
        st.textContent = `${Math.round(q.p * 100)}%`;
        bar.value = q.p;
      }
    };
    const bar = h('progress', { max: '1', value: String(q.p) });
    return h(
      'div.qi.' + q.state,
      null,
      h(
        'div.mn',
        null,
        h('b', { dir: 'auto' }, q.name),
        h(
          'small',
          { dir: 'ltr' },
          `${FORMATS[q.st.format][0]} · ${q.st.format === 'wav' ? '' : `${q.w}×${q.h} · ${q.st.fps} fps · `}${gone ? '' : timecode(b - a, q.st.fps || 30)}${q.blob ? ' · ' + bytes(q.blob.size) : ''}`,
        ),
        q.err ? h('small.er', null, q.err) : '',
        q.state === 'run' ? bar : '',
      ),
      st,
      q.blob && !q.saved
        ? btn('save', T('saveF'), async () => {
            try {
              if (await saveFile(q.file, q.blob)) {
                q.saved = true;
                draw();
              }
            } catch (e) {
              toast(e.message, 'bad');
            }
          })
        : '',
      q.state !== 'run'
        ? btn(
            'trash',
            T('qRm'),
            () => {
              queue.splice(queue.indexOf(q), 1);
              draw();
            },
            { size: 16 },
          )
        : '',
    );
  };
  const draw = () => {
    list.replaceChildren(...(queue.length ? queue.map(row) : [h('p.hint', null, T('qNone'))]));
    go.disabled = !ac && !queue.some((q) => q.state === 'wait' || q.state === 'fail' || q.state === 'stop');
    go.replaceChildren(icon(ac ? 'x' : 'export'), ac ? T('qStop') : T('qGo'));
  };
  const run = async () => {
    if (ac) return ac.abort();
    const dir = desk?.folder ? await desk.folder() : null;
    if (desk?.folder && !dir) return;
    ac = new AbortController();
    const cur = S.P.cur,
      time = S.time;
    view.hold = true;
    let n = 0;
    try {
      for (const q of [...queue]) {
        if (ac.signal.aborted) break;
        if (q.state === 'done' || !S.P.comps[q.comp]) continue;
        q.state = 'run';
        q.p = 0;
        q.err = '';
        draw();
        S.P.cur = q.comp;
        const [a, b] = span(q);
        try {
          const r = await exportComp(
            R,
            {
              ...q.st,
              w: q.w,
              h: q.h,
              from: a,
              to: b,
              ...(dir
                ? { path: desk.join(dir, `${safeName(q.name)}${q.st.format === 'png' ? '' : '.' + q.st.format}`) }
                : 0),
            },
            (p) => {
              q.p = p;
              q.show?.();
            },
            ac.signal,
          );
          q.state = 'done';
          q.file = `${safeName(q.name)}.${r.ext}`;
          if (r.saved) q.saved = true;
          else q.blob = r.blob;
          n++;
        } catch (e) {
          q.state = e.name === 'AbortError' ? 'stop' : 'fail';
          if (q.state === 'fail') {
            console.error(e);
            q.err = e.message;
          }
        }
        draw();
      }
    } finally {
      ac = null;
      S.P.cur = cur;
      S.time = time;
      view.hold = false;
      redraw();
      draw();
      if (n) toast(`${n} ${T('qAll')}`);
    }
  };
  go.addEventListener('click', run);
  const d = dialog(T('queueT'), [list, h('div.brow.end', null, go)], [], { cls: 'queue', onclose: () => ac?.abort() });
  draw();
  return d;
}
