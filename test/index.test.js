import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createV7,
  inspect,
  MAX,
  NAMESPACES,
  NIL,
  parse,
  stringify,
  v4,
  v5,
  v7,
  validate,
} from '../src/index.js';

const SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-([1-8])[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test('reads the RFC 9562 appendix A and B test vectors', () => {
  const time = '2022-02-22T19:22:22.000Z';
  /** @type {[string, number, string | null][]} */
  const vectors = [
    ['C232AB00-9414-11EC-B3C8-9F6BDECED846', 1, time],
    ['5df41881-3aed-3515-88a7-2f4a814cf09e', 3, null],
    ['919108f7-52d1-4320-9bac-f847db4148a8', 4, null],
    ['2ed6657d-e927-568b-95e1-2665a8aea6a2', 5, null],
    ['1EC9414C-232A-6B00-B3C8-9F6BDECED846', 6, time],
    ['017F22E2-79B0-7CC3-98C4-DC0C0C07398F', 7, time],
    ['2489E9AD-2EE2-8E00-8EC9-32D5F69181C0', 8, null],
    ['5c146b14-3c52-8afd-938a-375d0df1fbf6', 8, null],
  ];
  for (const [text, version, timestamp] of vectors) {
    const details = { uuid: text.toLowerCase(), kind: 'rfc9562', version, timestamp };
    assert.deepEqual(inspect(text), details);
    assert.deepEqual(validate(text), { valid: true, details });
    assert.equal(stringify(parse(text)), text.toLowerCase());
  }
});

test('v5 matches the RFC 9562 vector and is deterministic', () => {
  assert.equal(v5('www.example.com', NAMESPACES.dns), '2ed6657d-e927-568b-95e1-2665a8aea6a2');
  assert.equal(
    v5(new TextEncoder().encode('www.example.com'), NAMESPACES.dns.toUpperCase()),
    '2ed6657d-e927-568b-95e1-2665a8aea6a2',
  );
  assert.notEqual(v5('www.example.com', NAMESPACES.url), v5('www.example.com', NAMESPACES.dns));
  assert.equal(inspect(v5('', NIL)).version, 5);
  assert.throws(() => v5('x', 'dns'), SyntaxError);
  assert.throws(() => v5('\ud800', NIL), TypeError);
  assert.throws(() => v5('x'.repeat(1_000_001), NIL), RangeError);
  assert.throws(() => v5(/** @type {any} */ (5), NIL), TypeError);
});

test('v4 and v7 have the right shape and do not repeat', () => {
  for (const [make, version] of /** @type {[() => string, string][]} */ ([
    [v4, '4'],
    [v7, '7'],
  ])) {
    const made = Array.from({ length: 20_000 }, make);
    assert.equal(new Set(made).size, made.length);
    for (const uuid of made) assert.equal(SHAPE.exec(uuid)?.[1], version);
  }
});

test('v7 carries the current time and sorts in creation order', () => {
  const before = Date.now();
  const fresh = createV7();
  const stamp = Date.parse(inspect(fresh()).timestamp ?? '');
  assert.ok(stamp >= before && stamp <= Date.now());
  const made = Array.from({ length: 50_000 }, v7);
  assert.deepEqual(made, [...made].sort());
});

test('v7 stays ordered when the clock stops or goes backwards', () => {
  const times = [1000, 1000, 1000, 999, 5, 1000, 1001, 1000.9, 2000];
  let i = 0;
  const next = createV7({ now: () => times[i++] ?? 0 });
  const made = times.map(() => next());
  assert.equal(new Set(made).size, made.length);
  assert.deepEqual(made, [...made].sort());
  assert.deepEqual(
    made.map((uuid) => Date.parse(inspect(uuid).timestamp ?? '')),
    [1000, 1000, 1000, 1000, 1000, 1000, 1001, 1001, 2000],
  );
});

test('v7 places its bits as the RFC describes', () => {
  const next = createV7({
    now: () => 0x017f22e279b0,
    // 74 bits: rand_a 0xCC3, then rand_b 0x18C4DC0C0C07398F, padded to 10 bytes.
    random: (size) =>
      Buffer.from(
        ((0xcc3n << 62n) | 0x18c4dc0c0c07398fn).toString(16).padStart(20, '0'),
        'hex',
      ).subarray(0, size),
  });
  assert.equal(next(), '017f22e2-79b0-7cc3-98c4-dc0c0c07398f');
});

test('v7 borrows from the next millisecond when the random part is full', () => {
  let fill = 0xff;
  const next = createV7({ now: () => 7, random: (size) => new Uint8Array(size).fill(fill) });
  assert.equal(next(), '00000000-0007-7fff-bfff-ffffffffffff');
  fill = 0;
  assert.equal(next(), '00000000-0008-7000-8000-000000000000');
  assert.equal(next(), '00000000-0008-7000-8000-000000000001');
});

test('v7 rejects a clock outside 48 bits', () => {
  for (const time of [-1, 2 ** 48, Number.NaN]) {
    assert.throws(() => createV7({ now: () => time })(), RangeError);
  }
  const last = createV7({ now: () => 2 ** 48 - 1 })();
  assert.equal(inspect(last).timestamp, '+010889-08-02T05:31:50.655Z');
});

test('nil and max are valid and have no version', () => {
  assert.equal(validate(NIL).valid, true);
  assert.equal(validate(MAX.toUpperCase()).valid, true);
  assert.deepEqual(inspect(NIL), { uuid: NIL, kind: 'nil', version: null, timestamp: null });
  assert.deepEqual(inspect(MAX), { uuid: MAX, kind: 'max', version: null, timestamp: null });
});

test('reports other variants and undefined versions as invalid', () => {
  const kind = (/** @type {string} */ digit) =>
    inspect(`00000000-0000-4000-${digit}000-000000000001`).kind;
  assert.deepEqual(['0', '7', '8', 'b', 'c', 'd', 'e', 'f'].map(kind), [
    'ncs',
    'ncs',
    'rfc9562',
    'rfc9562',
    'microsoft',
    'microsoft',
    'reserved',
    'reserved',
  ]);
  for (const digit of ['0', '9', 'f']) {
    assert.equal(validate(`00000000-0000-${digit}000-8000-000000000001`).valid, false);
  }
  assert.equal(validate('00000000-0000-4000-c000-000000000001').valid, false);
});

test('rejects anything but the standard text form', () => {
  const good = '919108f7-52d1-4320-9bac-f847db4148a8';
  for (const bad of [
    '',
    good.replaceAll('-', ''),
    `{${good}}`,
    `urn:uuid:${good}`,
    ` ${good}`,
    `${good}\n`,
    good.slice(1),
    good.replace('9', 'g'),
    good.replace('9', '９'),
    '919108f75-2d1-4320-9bac-f847db4148a8',
    'f'.repeat(1_000_000),
  ]) {
    assert.equal(validate(bad).valid, false);
    assert.throws(() => parse(bad), SyntaxError);
  }
  assert.equal(validate(/** @type {any} */ (null)).valid, false);
  assert.throws(() => stringify(new Uint8Array(15)), TypeError);
});
