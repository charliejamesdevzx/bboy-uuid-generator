import { createHash, randomBytes, randomUUID } from 'node:crypto';

/** The all-zero UUID. */
export const NIL = '00000000-0000-0000-0000-000000000000';
/** The all-one UUID. */
export const MAX = 'ffffffff-ffff-ffff-ffff-ffffffffffff';

/** Namespaces from RFC 9562, section 6.6. */
export const NAMESPACES = Object.freeze({
  dns: '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
  url: '6ba7b811-9dad-11d1-80b4-00c04fd430c8',
  oid: '6ba7b812-9dad-11d1-80b4-00c04fd430c8',
  x500: '6ba7b814-9dad-11d1-80b4-00c04fd430c8',
});

/** Ceiling on the length of a v5 name, in bytes. */
export const MAX_NAME_BYTES = 1_000_000;

/**
 * @typedef {'nil' | 'max' | 'rfc9562' | 'ncs' | 'microsoft' | 'reserved'} Kind
 *   `nil` and `max` are whole values; the others name the variant field.
 * @typedef {{ uuid: string, kind: Kind, version: number | null, timestamp: string | null }} Details
 */

const FORMAT = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const MAX_TIMESTAMP = 2 ** 48 - 1;

/**
 * Converts the 8-4-4-4-12 text form, in either case, to 16 bytes. Braces, the urn:uuid: prefix and
 * missing hyphens are rejected.
 * @param {string} text
 * @returns {Uint8Array}
 */
export function parse(text) {
  if (typeof text !== 'string' || text.length !== 36 || !FORMAT.test(text)) {
    throw new SyntaxError('Not in the form xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx');
  }
  return Uint8Array.from(Buffer.from(text.replaceAll('-', ''), 'hex'));
}

/**
 * Converts 16 bytes to lower-case text. Does not check the version or variant.
 * @param {Uint8Array} bytes
 */
export function stringify(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== 16) {
    throw new TypeError('Expected 16 bytes');
  }
  const hex = Buffer.from(bytes).toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

/** @param {Uint8Array} bytes @param {number} version */
function finish(bytes, version) {
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | (version << 4);
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  return stringify(bytes);
}

/** Creates a random UUID with 122 random bits. */
export function v4() {
  return randomUUID();
}

/**
 * Creates the UUID that always belongs to this name in this namespace.
 * @param {string | Uint8Array} name text is encoded as UTF-8, without normalization
 * @param {string} namespace a UUID, such as NAMESPACES.dns
 */
export function v5(name, namespace) {
  if (typeof name === 'string' && /\p{Surrogate}/u.test(name)) {
    // Encoding would replace lone surrogates, giving different names the same UUID.
    throw new TypeError('Name is not well-formed Unicode');
  }
  if (typeof name !== 'string' && !(name instanceof Uint8Array)) {
    throw new TypeError('Name must be a string or bytes');
  }
  const bytes = typeof name === 'string' ? Buffer.from(name, 'utf8') : name;
  if (bytes.length > MAX_NAME_BYTES) throw new RangeError(`Name exceeds ${MAX_NAME_BYTES} bytes`);
  // RFC 9562 defines version 5 as SHA-1. It is an identifier here, not a security control.
  const digest = createHash('sha1').update(parse(namespace)).update(bytes).digest();
  return finish(Uint8Array.from(digest.subarray(0, 16)), 5);
}

/** The 74 bits after the timestamp, version and variant. */
const TAIL_BITS = 74n;

/**
 * Creates an independent v7 generator. Each result sorts after the one before it, even within one
 * millisecond or when the clock goes backwards (RFC 9562, section 6.2, method 2).
 * @param {{ now?: () => number, random?: (size: number) => Uint8Array }} [sources] for testing
 * @returns {() => string}
 */
export function createV7({ now = Date.now, random = randomBytes } = {}) {
  let last = -1;
  let tail = 0n;

  /** @param {number} size */
  const randomInteger = (size) => BigInt(`0x${Buffer.from(random(size)).toString('hex')}`);
  const reseed = () => {
    tail = randomInteger(10) & ((1n << TAIL_BITS) - 1n);
  };

  return () => {
    const time = Math.floor(now());
    if (!(time >= 0 && time <= MAX_TIMESTAMP)) throw new RangeError('Clock is out of range for v7');
    if (time > last) {
      last = time;
      reseed();
    } else {
      // A random step keeps neighbours from being guessable by adding one.
      tail += randomInteger(4) + 1n;
      if (tail >> TAIL_BITS) {
        if (last === MAX_TIMESTAMP) throw new RangeError('Clock is out of range for v7');
        last++;
        reseed();
      }
    }
    const bytes = Buffer.alloc(16);
    bytes.writeUIntBE(last, 0, 6);
    bytes.writeUInt16BE(Number(tail >> 62n), 6);
    bytes.writeBigUInt64BE(tail & ((1n << 62n) - 1n), 8);
    return finish(bytes, 7);
  };
}

/** Creates a time-ordered UUID. Order is guaranteed within this process or worker only. */
export const v7 = createV7();

/** @param {number} byte @returns {Kind} */
function variantOf(byte) {
  if (byte < 0x80) return 'ncs';
  if (byte < 0xc0) return 'rfc9562';
  return byte < 0xe0 ? 'microsoft' : 'reserved';
}

/**
 * Milliseconds since 1970 for the time-based versions 1, 6 and 7.
 * @param {Uint8Array} bytes
 * @param {number} version
 */
function milliseconds(bytes, version) {
  const view = Buffer.from(bytes);
  if (version === 7) return view.readUIntBE(0, 6);
  const low = BigInt(view.readUInt32BE(0));
  const mid = BigInt(view.readUInt16BE(4));
  const high = BigInt(view.readUInt16BE(6) & 0x0fff);
  if (version !== 1 && version !== 6) return undefined;
  const ticks =
    version === 1 ? (high << 48n) | (mid << 32n) | low : (low << 28n) | (mid << 12n) | high;
  // Versions 1 and 6 count 100 ns steps from 1582-10-15. Shift before dividing so it rounds down.
  return Number(ticks / 10_000n) - 12_219_292_800_000;
}

/**
 * Reads the fields of any UUID in text form, including ones that validate() rejects. The version
 * is null unless the variant is rfc9562, because other variants do not define it.
 * @param {string} text
 * @returns {Details}
 */
export function inspect(text) {
  const bytes = parse(text);
  const uuid = stringify(bytes);
  if (uuid === NIL || uuid === MAX) {
    return { uuid, kind: uuid === NIL ? 'nil' : 'max', version: null, timestamp: null };
  }
  const kind = variantOf(bytes[8] ?? 0);
  if (kind !== 'rfc9562') return { uuid, kind, version: null, timestamp: null };
  const version = (bytes[6] ?? 0) >> 4;
  const time = milliseconds(bytes, version);
  return {
    uuid,
    kind,
    version,
    timestamp: time === undefined ? null : new Date(time).toISOString(),
  };
}

/**
 * Accepts versions 1 to 8 with the RFC 9562 variant, plus the nil and max UUIDs.
 * @param {string} text
 * @returns {{ valid: true, details: Details } | { valid: false, error: string }}
 */
export function validate(text) {
  try {
    const details = inspect(text);
    const { kind, version } = details;
    if (version !== null && (version < 1 || version > 8)) {
      return { valid: false, error: `Version ${version} is not defined by RFC 9562` };
    }
    if (version === null && kind !== 'nil' && kind !== 'max') {
      return { valid: false, error: `Variant is ${kind}, not rfc9562` };
    }
    return { valid: true, details };
  } catch (error) {
    if (error instanceof SyntaxError) return { valid: false, error: error.message };
    throw error;
  }
}
