<a name="0.2.0"></a>
# 0.2.0 (2026-12-16)

### Breaking / behaviour changes
- Requires `server-events-nodejs` `^0.3.0`
- `ctx.source` is now the shared source for **every** HTTP method (it was a no-op object for non-GET requests, which broke the documented `Route.post(...)` example)
- `Adonis/Src/EventSource` (`use('Source')`) is now a singleton: the same broadcast channel the middleware subscribes clients to
- WebSocket contexts always get the shared source

### Bug Fixes
- Streams are no longer ended by AdonisJS right after the route handler resolves (ssenode now answers `200` and flushes headers immediately, instead of `204` with unsent headers)
- `require('adonisjs-sse')` works (package `main` pointed at a missing `index.js`)
- `instructions.js` is now published (`files` listed `instruction.js`), so `adonis install` creates `config/sse.js`
- IE detection matched `Trident <n>` instead of `Trident/<n>` and never fired
- `pad_for_ie` no longer leaks between requests through shared options
- Stream set-up failures are logged instead of being swallowed
- Non-SSE requests skip all stream set-up work

### Features
- `heartbeat_interval` and `retry` config keys; `preferred_event_name` alias; defaults for keys missing from older config files
- `request.request.lastEventId` for replaying missed events

### Tests
- Unit tests for the provider, `Stream` and `EventSourceWatcher`
- End-to-end tests against a real AdonisJS 4 server (`@adonisjs/framework`) with `eventsource@1.1.1`

<a name="0.1.2"></a>
# 0.1.2 (2020-12-28)

### Bug Fixes
- Fix for [Issue 1](https://github.com/stitchng/adonis-sse/issues/1) by [@rumoru](https://github.com/rumoru)

<a name="0.1.1"></a>
# 0.1.1 (2019-10-22)

_Initial Release_

### Bug Fixes
- None
