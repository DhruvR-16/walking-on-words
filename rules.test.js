const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const R = require('./rules.js');

const dict = new Set([...fs.readFileSync(__dirname + '/words.csv', 'utf8').trim().split('\n').slice(1), ...R.COMMON, ...R.MODERN]);
const flat = (over = {}) => {
  const run = R.start(0);
  run.level = { ...run.level, length: 20, pace: 1, sky: Array(20).fill(null), sea: Array(20).fill(null), ...over };
  return run;
};
const row = marks => Object.assign(Array(20).fill(null), marks);

test('letters sort into three shapes', () => {
  assert.deepEqual([...'bay'].map(R.shape), ['tall', 'small', 'hang']);
  assert.equal(R.shape('i'), 'small');
});

test('dictionary takes real words, endings and modern words, and refuses nonsense', () => {
  for (const w of ['a', 'i', 'walk', 'walked', 'jumping', 'running', 'dogs', 'happily', 'stories', 'hoping', 'biggest', 'email', 'pizza', 'boxes'])
    assert.ok(R.isWord(dict, w), w);
  for (const w of ['blorf', 'zzz', 'b', 'q', 'xing', 'sdfgh', 'thhe', '']) assert.ok(!R.isWord(dict, w), w);
});

test('a word fills its columns plus one space', () => {
  const run = flat();
  const { letters } = R.lay(run, 'dog', dict);
  assert.deepEqual(letters.map(l => l.col), [0, 1, 2]);
  assert.equal(run.len, 4);
});

test('tall rings, hanging hooks, and small does neither', () => {
  const run = flat({ sky: row({ 0: 'bell', 1: 'bell' }), sea: row({ 2: 'fish' }) });
  assert.deepEqual(R.lay(run, 'dog', dict).letters.map(l => l.hit), ['bell', null, 'fish']);
  assert.deepEqual([run.bells, run.fish, run.strikes], [1, 1, 0]);
});

test('clouds strike tall letters and jellyfish sting hanging ones', () => {
  const run = flat({ sky: row({ 0: 'cloud', 1: 'cloud' }), sea: row({ 2: 'jelly' }) });
  assert.deepEqual(R.lay(run, 'dog', dict).letters.map(l => l.hit), ['cloud', null, 'jelly']);
  assert.equal(run.strikes, 2);
});

test('catches push the tide back, strikes pull it in but never past the word just laid', () => {
  const good = flat({ sky: row({ 0: 'bell' }) });
  R.lay(good, 'dog', dict);
  assert.equal(good.front, -10);
  const bad = flat({ sky: row({ 4: 'cloud', 5: 'cloud' }) });
  R.lay(bad, 'sun', dict);
  bad.front = 1;
  R.lay(bad, 'lt', new Set(['lt']));
  assert.equal(bad.front, 2);
});

test('each word works once, and a refused word changes nothing', () => {
  const run = flat();
  R.lay(run, 'dog', dict);
  const before = JSON.stringify(run);
  assert.equal(R.lay(run, 'dog', dict).error, 'used');
  assert.equal(R.lay(run, 'blorf', dict).error, 'unknown');
  assert.equal(JSON.stringify(run), before);
});

test('the tide waits for the first word and stops once the bridge is done', () => {
  const run = flat();
  R.tick(run, 5);
  assert.equal(run.front, -8);
  R.lay(run, 'dog', dict);
  R.tick(run, 2);
  assert.equal(run.front, -6);
  run.len = 20;
  R.tick(run, 5);
  assert.equal(run.front, -6);
});

test('crossings are the same every time and never ask for two things in one column', () => {
  for (let n = 0; n < 40; n++) {
    const a = R.level(n);
    assert.deepEqual(a, R.level(n));
    assert.ok(a.bells + a.fish > 0);
    a.sky.forEach((s, i) => assert.ok(!(s && a.sea[i]), `crossing ${n} column ${i}`));
  }
});

test('every crossing can be won using only everyday words', () => {
  for (let n = 0; n < 40; n++) {
    const run = R.start(n), rnd = R.random(n);
    while (!R.bridged(run)) R.lay(run, R.suggest(run, rnd), dict);
    const caught = (run.bells + run.fish) / (run.level.bells + run.level.fish);
    assert.ok(caught >= 0.75, `crossing ${n} caught ${caught.toFixed(2)}`);
    assert.equal(run.strikes, 0, `crossing ${n} strikes`);
  }
});

test('every crossing contains each thing it is meant to teach', () => {
  for (let n = 0; n < 40; n++) {
    const l = R.level(n), seen = new Set([...l.sky, ...l.sea]);
    for (const kind of l.kinds) assert.ok(seen.has(kind), `crossing ${n} has no ${kind}`);
  }
});
