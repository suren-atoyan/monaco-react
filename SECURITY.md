# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem.

Report it privately through GitHub: open the repository's **Security** tab and choose
**Report a vulnerability**, or go straight to
<https://github.com/suren-atoyan/monaco-react/security/advisories/new>. Only the maintainer sees
the report. Say what is affected, how to reproduce it, and which versions you tested.

A problem in the editor itself (`monaco-editor`) belongs to Microsoft:
<https://github.com/microsoft/monaco-editor/security>. A problem in how Monaco is fetched and started
belongs to [`@monaco-editor/loader`](https://github.com/suren-atoyan/monaco-loader/security).

## Supported versions

Security fixes go into the latest `4.x` release.

## What this package runs in your page

By default the editor is not bundled with your application: `@monaco-editor/loader` adds a
`<script>` tag that loads `monaco-editor` from the jsDelivr CDN at a pinned version, and Monaco then
loads its own modules and web workers from the same place. Your page therefore trusts that CDN.

If that is not acceptable for your application, serve Monaco yourself. Either install
`monaco-editor` and hand it over with `loader.config({ monaco })`, or host the `min/vs` folder and
point `loader.config({ paths: { vs } })` at it. Both are described in the
[README](./README.md#loader-config). With a Content Security Policy, allow the origin you load
Monaco from in `script-src`, `style-src`, `font-src` and `worker-src`.

If you stay with the CDN, `@monaco-editor/loader` 1.8.0 and later can set attributes on the script
tag it adds, with `loader.config({ script: { nonce, crossOrigin, integrity } })`:

- `nonce` lets the tag pass a nonce-based `script-src`; it is also handed to Monaco's own loader for
  the scripts that one adds.
- `crossOrigin: 'anonymous'` makes errors thrown by Monaco's code reach `window.onerror` with their
  message and stack instead of `Script error.`.
- `integrity` pins the content of that one file, `loader.js`. It does not cover the modules and
  workers that Monaco loads afterwards, so it is not a substitute for serving Monaco yourself.

## Releases

Releases are published to npm by the `Release` workflow in this repository, from a version tag,
with a provenance attestation. `npm audit signatures` verifies it for an installed copy.
