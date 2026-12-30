# bboy-uuid-generator

Generate, validate and inspect UUIDs as defined by RFC 9562, from the command line or JavaScript. Randomness comes from Node's `node:crypto`, everything runs locally, and there are no runtime dependencies.

## Install

Requires Node.js 22 or later.

```bash
npm install --global github:charliejamesdevzx/bboy-uuid-generator#v1.0.0
```

## Command line

```bash
bboy-uuid-generator generate
bboy-uuid-generator generate --version 7 --count 3
bboy-uuid-generator generate --version 5 --namespace dns --name www.example.com
bboy-uuid-generator validate 2ed6657d-e927-568b-95e1-2665a8aea6a2
bboy-uuid-generator inspect 017F22E2-79B0-7CC3-98C4-DC0C0C07398F
```

- Version 4, the default, is random.
- Version 5 is always the same for one name and namespace. The namespace is `dns`, `url`, `oid`, `x500` or any UUID.
- Version 7 starts with the time, so UUIDs sort in the order they were made.
- `--version nil` and `--version max` print the two special values.

`inspect` prints the fields, and the time for versions 1, 6 and 7:

```text
uuid:      017f22e2-79b0-7cc3-98c4-dc0c0c07398f
kind:      rfc9562
version:   7
timestamp: 2022-02-22T19:22:22.000Z
```

Exit codes are `0` for success, `1` for an invalid UUID, and `2` for a usage error. `--count` accepts up to 100,000.

## Library

```js
import { createV7, inspect, NAMESPACES, v4, v5, v7, validate } from 'bboy-uuid-generator';

v4();
v7();
v5('www.example.com', NAMESPACES.dns); // '2ed6657d-e927-568b-95e1-2665a8aea6a2'
validate('nope'); // { valid: false, error: '…' }
inspect('919108f7-52d1-4320-9bac-f847db4148a8').version; // 4
```

`parse` and `stringify` convert to and from 16 bytes, `NIL` and `MAX` are the special values, and `createV7` makes a separate version 7 generator.

## Limits and security

- Only the standard form with hyphens is accepted, in either case. Braces, `urn:uuid:` and missing hyphens are rejected. Valid means versions 1 to 8 with the RFC 9562 variant, or the nil or max UUID.
- Version 7 order is guaranteed within one process or worker, not between them. If the clock goes backwards, the last time is kept until the clock catches up, so timestamps can run ahead.
- Version 7 reveals when it was made. Within one millisecond, each value is a random step of up to 2^32 from the last, so do not use version 7 as a secret.
- Version 5 uses SHA-1 because the standard requires it. Anyone who can guess the name can compute the UUID, so it does not hide the name.
- A version 5 name is encoded as UTF-8 exactly as given, up to 1,000,000 bytes. Visually identical text in different Unicode forms gives different UUIDs.

See [SECURITY.md](SECURITY.md) to report a vulnerability and [CONTRIBUTING.md](CONTRIBUTING.md) to contribute.

## License

[MIT](LICENSE)
