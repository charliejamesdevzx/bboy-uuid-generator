import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../bin/cli.js', import.meta.url));

/** @param {string[]} args */
const run = (...args) =>
  spawnSync(process.execPath, [CLI, ...args], {
    encoding: 'utf8',
    timeout: 10_000,
    maxBuffer: 10_000_000,
  });

test('generates each kind', () => {
  assert.match(run('generate').stdout, /^[0-9a-f-]{14}4[0-9a-f-]{21}\n$/);
  const many = run('generate', '--version', '7', '--count', '100000').stdout.trimEnd().split('\n');
  assert.equal(many.length, 100_000);
  assert.deepEqual(many, [...many].sort());
  const five = ['generate', '--version', '5', '--name', 'www.example.com', '--namespace'];
  for (const namespace of ['dns', 'DNS', '6ba7b810-9dad-11d1-80b4-00c04fd430c8']) {
    assert.equal(run(...five, namespace).stdout, '2ed6657d-e927-568b-95e1-2665a8aea6a2\n');
  }
  assert.match(run('generate', '--version', 'nil').stdout, /^[0-]+\n$/);
  assert.match(run('generate', '--version', 'max').stdout, /^[f-]+\n$/);
});

test('validates and inspects', () => {
  const good = run('validate', '017F22E2-79B0-7CC3-98C4-DC0C0C07398F');
  assert.equal(good.status, 0);
  assert.equal(good.stdout, 'Valid UUID (version 7)\n');
  const bad = run('validate', 'nope');
  assert.equal(bad.status, 1);
  assert.equal(bad.stdout, '');
  assert.match(
    run('inspect', '017F22E2-79B0-7CC3-98C4-DC0C0C07398F').stdout,
    /timestamp: 2022-02-22T19:22:22\.000Z/,
  );
  const foreign = run('inspect', '00000000-0000-4000-c000-000000000001');
  assert.equal(foreign.status, 1);
  assert.match(foreign.stdout, /microsoft/);
  assert.equal(run('inspect', 'nope').status, 1);
});

test('usage errors exit with 2', () => {
  assert.equal(run('--help').status, 0);
  for (const args of [
    [],
    ['explode'],
    ['validate'],
    ['validate', 'a', 'b'],
    ['validate', 'a', '--count', '2'],
    ['generate', 'extra'],
    ['generate', '--version', '6'],
    ['generate', '--count', '0'],
    ['generate', '--count', '100001'],
    ['generate', '--count', '1e3'],
    ['generate', '--version', '5'],
    ['generate', '--version', '5', '--name', 'a', '--namespace', 'constructor'],
    ['generate', '--name', 'a'],
    ['generate', '--version', 'nil', '--count', '2'],
    ['generate', '--unknown'],
  ]) {
    assert.equal(run(...args).status, 2, args.join(' '));
  }
});
