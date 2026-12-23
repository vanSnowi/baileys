# @vansnowi/baileys

Self-modified fork of Baileys, updated to upstream **7.3.0**.

## Features

- Based on upstream baileys 7.3.0 (monorepo era)
- Uses `protococktail`, `baileys-core` (Rust/WASM), `libsignal` from upstream
- SQL auth (node:sqlite, better-sqlite3, bun:sqlite all supported natively)
- `participant` support (recipient-only sending)
- `isSecret` (primary device only)
- `protected` (skip linked devices)
- `me` (own devices only)
- `richMenu` (quick reply, open URL, carousel)
- `sendHtml` (render raw HTML)
- `pollImage` (polls with per-option images)
- `botInvoke` content type
- viewOnce auto-wrap for interactive/button messages
- Rich response forwarding (botForwardedMessage)
- In-memory Store (keyed-db, ordered dict, cache manager)
- Offline resume with adaptive batching
- History chunk state machine with dedup and bounded retry
- Pairing code hardening

## Examples

**participant** -- send only to the target's devices, skip your own (recipient-only, no "waiting" on your side):

```js
const message = { conversation: 'hey' }
await sock.relayMessage(jid, message, { participant: { jid } })
```

**isSecret** -- send only to the target's main (primary) device:

```js
await sock.relayMessage(jid, message, { isSecret: true })
```

**protected** -- send to everything except the target's linked (secondary) devices:

```js
await sock.relayMessage(jid, message, { protected: true })
```

**richMenu** -- quick-reply buttons (or a carousel of cards) with an image header and an open-URL footer:

```js
await sock.richMenu(jid, {
  header: {
    title: 'Main Menu',
    image: { url: 'https://example.com/banner.png', inline: false }
  },
  body: {
    title: 'Pick one',
    buttons: ['Profile', 'Settings', 'Help'],
    toast: 'opening...'
  },
  footer: {
    text: 'Join us',
    url: 't.me/example'
  }
})

// carousel of cards instead of buttons
await sock.richMenu(jid, {
  body: {
    carousel: true,
    cards: [
      { title: 'Card 1', buttons: ['A', 'B'], toast: '...' },
      { title: 'Card 2', buttons: ['C', 'D'], toast: '...' }
    ]
  }
})
```

**sendHtml** -- render a raw HTML payload:

```js
await sock.sendHtml(jid, `<h1>Hello</h1><p>rendered from HTML</p>`)
```

**pollImage** -- poll with an image per option:

```js
await sock.pollImage(jid, {
  name: 'Which logo?',
  values: ['Logo A', 'Logo B']
}, {
  images: [
    { url: 'https://example.com/logo-a.png' },
    { url: 'https://example.com/logo-b.png' }
  ]
})
```

## License

MIT -- see [`LICENSE`](./LICENSE). Based on [Baileys](https://github.com/WhiskeySockets/Baileys) by the WhiskeySockets project.
