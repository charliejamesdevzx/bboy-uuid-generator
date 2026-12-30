#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { inspect, MAX, NAMESPACES, NIL, v4, v5, v7, validate } from '../src/index.js';

const MAX_COUNT = 100_000;

const HELP = `Usage: bboy-uuid-generator generate [options]
       bboy-uuid-generator <validate|inspect> <uuid>

generate:
  --version <4|5|7|nil|max>   Kind of UUID (default 4)
  --count <n>                 How many, 1 to ${MAX_COUNT}, for versions 4 and 7 (default 1)
  --namespace <name|uuid>     For version 5: dns, url, oid, x500 or any UUID
  --name <text>               For version 5: the name to identify

  -h, --help                  Show this help

Exit codes: 0 success, 1 invalid UUID, 2 usage error`;

/** @param {string} message @param {number} code */
function stop(message, code) {
  console.error(message);
  process.exitCode = code;
}

/** @param {{ version: string, count: string, namespace?: string, name?: string }} options */
function generate({ version, count, namespace, name }) {
  const total = /^\d{1,6}$/.test(count) ? Number(count) : 0;
  if (total < 1 || total > MAX_COUNT) {
    throw new RangeError(`Count must be a whole number from 1 to ${MAX_COUNT}`);
  }
  if (version === '5') {
    if (namespace === undefined || name === undefined) {
      throw new TypeError('Version 5 needs --namespace and --name');
    }
    if (total !== 1) throw new TypeError('Version 5 always gives the same UUID, so omit --count');
    const known = Object.entries(NAMESPACES).find(([key]) => key === namespace.toLowerCase());
    return [v5(name, known?.[1] ?? namespace)];
  }
  if (namespace !== undefined || name !== undefined) {
    throw new TypeError('--namespace and --name are for version 5');
  }
  if (version === '4' || version === '7') {
    return Array.from({ length: total }, version === '4' ? () => v4() : () => v7());
  }
  if (version !== 'nil' && version !== 'max') {
    throw new RangeError('Version must be 4, 5, 7, nil or max');
  }
  if (total !== 1) throw new TypeError(`The ${version} UUID is a constant, so omit --count`);
  return [version === 'nil' ? NIL : MAX];
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      version: { type: 'string' },
      count: { type: 'string' },
      namespace: { type: 'string' },
      name: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) return console.log(HELP);
  const [command, uuid, ...extra] = positionals;
  if (command === 'generate' && uuid === undefined) {
    const { version = '4', count = '1', namespace, name } = values;
    return console.log(generate({ version, count, namespace, name }).join('\n'));
  }
  const reads = command === 'validate' || command === 'inspect';
  if (!reads || uuid === undefined || extra.length > 0 || Object.keys(values).length > 0) {
    return stop(HELP, 2);
  }

  const result = validate(uuid);
  if (command === 'validate') {
    if (!result.valid) return stop(`Invalid UUID: ${result.error}`, 1);
    const { kind, version } = result.details;
    return console.log(`Valid UUID (${version === null ? kind : `version ${version}`})`);
  }
  try {
    const details = inspect(uuid);
    console.log(`uuid:      ${details.uuid}`);
    console.log(`kind:      ${details.kind}`);
    console.log(`version:   ${details.version ?? 'none'}`);
    console.log(`timestamp: ${details.timestamp ?? 'none'}`);
    if (!result.valid) stop(`Invalid UUID: ${result.error}`, 1);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    stop(`Invalid UUID: ${error.message}`, 1);
  }
}

// A reader such as head may close the pipe early.
process.stdout.on('error', (error) => {
  if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'EPIPE') throw error;
});

try {
  main();
} catch (error) {
  stop(`Error: ${error instanceof Error ? error.message : String(error)}`, 2);
}
