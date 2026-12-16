'use strict'

const test = require('japa')
const { Source, EventStream } = require('server-events-nodejs')

const Stream = require('../src/Stream/index.js')
const EventSourceWatcher = require('../src/Stream/Middleware/EventSourceWatcher.js')
const { makeConfig, makeLogger, makeFakeCtx, listen, rawGet, waitFor } = require('./helpers')

// @INFO: a stream that records setup() calls without touching any sockets
function spyStream () {
  return {
    _logger: makeLogger(),
    calls: [],
    setup (source, opts) {
      this.calls.push({ source: source, opts: opts })
      return function (req, res, next) { return next() }
    }
  }
}

test.group('EventSourceWatcher (unit)', () => {
  test('passes ordinary requests straight through without setting up a stream', async (assert) => {
    const stream = spyStream()
    const watcher = new EventSourceWatcher(stream)
    let nextCalled = false

    await watcher.handle(makeFakeCtx({ Accept: 'text/html' }), async () => { nextCalled = true })

    assert.isTrue(nextCalled)
    assert.lengthOf(stream.calls, 0)
  })

  test('sets up a stream for `Accept: text/event-stream` (case-insensitive)', async (assert) => {
    const stream = spyStream()
    const source = new Source()
    const watcher = new EventSourceWatcher(stream)

    await watcher.handle(makeFakeCtx({ Accept: 'Text/Event-Stream' }, {}, {}, source), async () => {})

    assert.lengthOf(stream.calls, 1)
    assert.strictEqual(stream.calls[0].source, source)
    assert.isFalse(stream.calls[0].opts.is_ie_req)
  })

  test('detects Internet Explorer by user agent (Trident/ and MSIE) or UA-CPU header', async (assert) => {
    const agents = [
      { 'User-Agent': 'Mozilla/5.0 (Windows NT 6.1; Trident/7.0; rv:11.0) like Gecko' },
      { 'User-Agent': 'Mozilla/4.0 (compatible; MSIE 8.0; Windows NT 6.1; Trident/4.0)' },
      { 'UA-CPU': 'AMD64', 'User-Agent': 'something' }
    ]

    for (const headers of agents) {
      const stream = spyStream()
      await new EventSourceWatcher(stream).handle(
        makeFakeCtx(Object.assign({ Accept: 'text/event-stream' }, headers), {}, {}),
        async () => {}
      )
      assert.isTrue(stream.calls[0].opts.is_ie_req, JSON.stringify(headers))
    }
  })

  test('does not flag modern browsers as IE', async (assert) => {
    const stream = spyStream()
    await new EventSourceWatcher(stream).handle(
      makeFakeCtx({ Accept: 'text/event-stream', 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) Chrome/120.0' }, {}, {}),
      async () => {}
    )
    assert.isFalse(stream.calls[0].opts.is_ie_req)
  })

  test('falls back to next() and logs when the stream cannot be set up', async (assert) => {
    const logger = makeLogger()
    const watcher = new EventSourceWatcher({
      _logger: logger,
      setup () { throw new Error('bad source') }
    })
    let nextCalled = false

    await watcher.handle(makeFakeCtx({ Accept: 'text/event-stream' }, {}, {}), async () => { nextCalled = true })

    assert.isTrue(nextCalled)
    assert.lengthOf(logger.errors, 1)
    assert.include(logger.errors[0][1], 'bad source')
  })

  test('propagates errors thrown further down the chain', async (assert) => {
    assert.plan(1)
    const watcher = new EventSourceWatcher(spyStream())
    try {
      await watcher.handle(makeFakeCtx({ Accept: 'text/event-stream' }, {}, {}), async () => { throw new Error('route failed') })
    } catch (err) {
      assert.equal(err.message, 'route failed')
    }
  })
})

test.group('EventSourceWatcher with real sockets', (group) => {
  let harness = null

  group.afterEach(async () => {
    if (harness) {
      await harness.close()
      harness = null
    }
  })

  test('answers 200 with event-stream headers flushed before the route returns, and leaves implicitEnd alone', async (assert) => {
    const source = new Source()
    const stream = new Stream(EventStream, makeLogger(), makeConfig({ no_ids: false }))
    const watcher = new EventSourceWatcher(stream)
    let ctx = null
    let headersSentInRoute = null

    harness = await listen((req, res) => {
      ctx = makeFakeCtx(req.headers, req, res, source)
      watcher.handle(ctx, async () => {
        headersSentInRoute = res.headersSent
        ctx.source.send({ hello: 'world' }, null, 'update')
      })
    })

    const { res, body, req } = await rawGet(harness.url('/stream'), { accept: 'text/event-stream' }, (b) => b.indexOf('data:') > -1)

    assert.equal(res.statusCode, 200)
    assert.match(res.headers['content-type'], /^text\/event-stream/)
    assert.isTrue(headersSentInRoute)
    assert.isTrue(ctx.response.implicitEnd)
    assert.match(body, /event: update\ndata: \{"hello":"world"\}\n\n/)
    assert.match(body, /id: [0-9a-f-]+\n/i)
    req.destroy()
  })

  test('unsubscribes the client from the source when it disconnects', async (assert) => {
    const source = new Source()
    const watcher = new EventSourceWatcher(new Stream(EventStream, makeLogger(), makeConfig({})))

    harness = await listen((req, res) => {
      watcher.handle(makeFakeCtx(req.headers, req, res, source), async () => {})
    })

    const { req } = await rawGet(harness.url('/'), { accept: 'text/event-stream' }, (b) => b.indexOf(':ok') > -1)
    assert.equal(source.clientCount, 1)
    req.destroy()
    await waitFor(() => source.clientCount === 0)
    assert.equal(source.clientCount, 0)
  })

  test('sends the IE padding for IE user agents', async (assert) => {
    const source = new Source()
    const watcher = new EventSourceWatcher(new Stream(EventStream, makeLogger(), makeConfig({})))

    harness = await listen((req, res) => {
      watcher.handle(makeFakeCtx(req.headers, req, res, source), async () => {})
    })

    const { body, req } = await rawGet(harness.url('/'), {
      accept: 'text/event-stream',
      'user-agent': 'Mozilla/5.0 (Windows NT 6.1; Trident/7.0; rv:11.0) like Gecko'
    }, (b) => b.indexOf('\n\n') > -1)

    assert.match(body, /^: ;{2048}\n/)
    req.destroy()
  })
})
