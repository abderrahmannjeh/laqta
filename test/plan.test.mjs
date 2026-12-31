// The plan of the automatic film: hearing the pauses, cutting in them, framing the pictures, timing the words.
import test from 'node:test';
import assert from 'node:assert/strict';
import { speech, cutsFor, shotList, focus, glide, captions } from '../app/js/cutplan.js';

const RATE = 200;
let seed = 1;
const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/* The loudness of a pretend voice: it speaks during `spans` and there is a little noise in between. */
function voice(spans, dur, noise = 0.002) {
  const r = new Float32Array(Math.round(dur * RATE));
  for (let i = 0; i < r.length; i++) {
    const t = i / RATE,
      on = spans.some(([a, b]) => t >= a && t < b);
    r[i] = on ? 0.06 + 0.09 * Math.abs(Math.sin(t * 17)) + 0.02 * chance() : noise * (0.6 + 0.4 * chance());
  }
  return r;
}
const SAID = [
  [0.4, 2.6],
  [3.2, 5.1],
  [5.9, 9.4],
  [10.1, 12.8],
  [13.9, 17.2],
];

test('hears where a voice speaks and where it pauses', () => {
  const { spans, clear } = speech(voice(SAID, 18), RATE);
  assert.equal(clear, true);
  assert.equal(spans.length, SAID.length);
  spans.forEach(([a, b], i) => {
    assert.ok(Math.abs(a - SAID[i][0]) < 0.08, `start ${i}: ${a}`);
    assert.ok(Math.abs(b - SAID[i][1]) < 0.08, `end ${i}: ${b}`);
  });
});

test('silence is not a voice, and a sound without pauses is taken whole', () => {
  assert.deepEqual(speech(new Float32Array(2000), RATE).spans, []);
  assert.deepEqual(speech(new Float32Array(0), RATE).spans, []);
  const flat = speech(new Float32Array(2000).fill(0.2), RATE);
  assert.equal(flat.clear, false);
  assert.deepEqual(flat.spans, [[0, 10]]);
});

test('cuts in the pauses, just before the voice starts again', () => {
  const cuts = cutsFor({ dur: 18, spans: SAID, shots: 5 });
  assert.equal(cuts.length, 4);
  cuts.forEach((t, i) => assert.ok(t > SAID[i][1] && t < SAID[i + 1][0], `cut ${i} at ${t}`));
});

test('the shots follow each other from the first second to the last, whatever is given', () => {
  for (const [dur, pics, pace] of [
    [18, 5, 4.4],
    [18, 1, 4.4],
    [18, 40, 2.7],
    [0.9, 3, 4.4],
    [600, 8, 2.7],
  ]) {
    const { shots, used } = shotList({ dur, spans: SAID.filter((s) => s[1] < dur), pics, pace }),
      name = `${pics} pictures in ${dur} s`;
    assert.ok(used >= 1 && used <= pics, name);
    assert.equal(shots[0].a, 0, name);
    assert.equal(shots.at(-1).b, dur, name);
    shots.forEach((s, i) => {
      assert.ok(s.b > s.a, name);
      if (i) assert.equal(s.a, shots[i - 1].b, name);
      assert.ok(s.pic >= 0 && s.pic < used, name);
    });
    assert.equal(new Set(shots.map((s) => s.pic)).size, used, `${name}: every picture is seen`);
  }
});

test('a moving picture never leaves the frame empty', () => {
  for (const [w, h] of [
    [1600, 900],
    [900, 1600],
    [4000, 600],
    [500, 3000],
    [300, 200],
  ])
    for (const [W, H] of [
      [1080, 1920],
      [1920, 1080],
      [1080, 1080],
    ])
      for (let part = 0; part < 6; part++)
        for (let i = 0; i < 3; i++)
          for (const strong of [false, true]) {
            const g = glide({ w, h, W, H, at: [0.05, 0.95], i, part, len: 5, strong }),
              cover = Math.max(W / w, H / h),
              x = (q) => W / 2 + (0.5 - q.c[0]) * w * cover * q.z,
              y = (q) => H / 2 + (0.5 - q.c[1]) * h * cover * q.z;
            for (let u = 0; u <= 1; u += 0.1) {
              const mix = (p, q) => p + (q - p) * u,
                k = cover * mix(g.a.z, g.b.z),
                cx = mix(x(g.a), x(g.b)),
                cy = mix(y(g.a), y(g.b)),
                name = `${w}x${h} in ${W}x${H}, part ${part}, move ${i}`;
              assert.ok(cx - (w * k) / 2 <= 0.5 && cx + (w * k) / 2 >= W - 0.5, name);
              assert.ok(cy - (h * k) / 2 <= 0.5 && cy + (h * k) / 2 >= H - 0.5, name);
            }
          }
});

test('finds the part of a picture that catches the eye', () => {
  const w = 60,
    h = 40,
    px = new Uint8ClampedArray(w * h * 4).fill(128);
  for (let y = 10; y < 20; y++)
    for (let x = 40; x < 50; x++) px.set((x + y) % 2 ? [230, 60, 40, 255] : [250, 220, 60, 255], (y * w + x) * 4);
  const [x, y] = focus(px, w, h);
  assert.ok(Math.abs(x - 0.75) < 0.05 && Math.abs(y - 0.375) < 0.05, `${x}, ${y}`);
});

test('the words of a text appear when they are said', () => {
  const text =
      'The day begins before the sun. The baker opens his shop. ' +
      'The boats come back with the fish that they caught at night. ' +
      'Everybody here knows everybody by name. When the evening comes, the lamps light the white streets.',
    list = captions(text, SAID, 40),
    first = ['The day', 'The baker', 'The boats', 'Everybody', 'When'];
  assert.equal(list.map((c) => c[2]).join(' '), text);
  first.forEach((w, i) => {
    const c = list.find((q) => q[2].startsWith(w));
    assert.ok(Math.abs(c[0] - SAID[i][0]) < 0.15, `"${w}" at ${c[0]}, said at ${SAID[i][0]}`);
  });
  list.forEach((c, i) => {
    assert.ok(c[1] > c[0]);
    if (i) assert.ok(c[0] >= list[i - 1][1] - 1e-9, 'two captions at once');
    assert.ok(c[2].length <= 48, c[2]);
  });
  assert.deepEqual(captions('', SAID), []);
  const [only] = captions('One word.', [[0.5, 60]], 40);
  assert.ok(only[1] < 6, 'a few words do not stay for a whole minute');
});

test('Arabic words are timed as well, and stay together', () => {
  const text =
      'يبدأ اليوم قبل الشمس. يفتح الخباز دكانه. تعود القوارب محملة بصيد الليل كله. الجميع هنا يعرف الجميع. وحين يأتي المساء تضيء المصابيح الشوارع البيضاء.',
    list = captions(text, SAID, 40);
  assert.equal(list.map((c) => c[2]).join(' '), text);
  for (const [i, w] of ['يبدأ', 'يفتح', 'تعود', 'الجميع', 'وحين'].entries())
    assert.ok(Math.abs(list.find((q) => q[2].startsWith(w))[0] - SAID[i][0]) < 0.15, w);
});
