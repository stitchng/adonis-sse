'use strict'

/**
 * End-to-end: a real AdonisJS 4 HTTP server (@adonisjs/framework) with the
 * provider + EventSourceWatcher middleware, consumed by `eventsource@1.1.1`.
 */

const test = require('japa')
const EventSource = require('eventsource')

const { bootAdonisApp } = require('./helpers/adonisApp')
const { rawGet, waitFor, sleep } = require('./helpers')

function nextEvent (es, type) {
  return new Promise((resolve, reject) => {
    es.addEventListener(type || 'message', (event) => resolve(event))
    es.onerror = (err) => reject(new Error(`EventSource error: ${err && (err.status || err.message)}`))
  })
}

test.group('adonis-sse inside a real AdonisJS server', (group) => {
  let app = null
  const clients = []

  group.afterEach(async () => {
    while (clients.length) clients.pop().close()
    if (app) {
      await app.close()
      app = null
    }
  })

  function connect (path, init) {
    const es = new EventSource(app.url(path), init)
    clients.push(es)
    return es
  }

  test('the stream stays open after the route handler resolves (AdonisJS does not end it)', async (assert) => {
    app = await bootAdonisApp({ no_ids: true, heartbeat_interval: 0 })
    app.Route.get('/stream', () => {})

    const es = connect('/stream')
    await waitFor(() => es.readyState === EventSource.OPEN)
    await sleep(100)

    assert.equal(es.readyState, EventSource.OPEN)
    assert.equal(app.source().clientCount, 1)

    const received = nextEvent(es)
    app.source().send('late hello')
    assert.equal((await received).data, 'late hello')
  })

  test('delivers events sent from the route via ctx.source', async (assert) => {
    app = await bootAdonisApp({ no_ids: false })
    app.Route.get('/stream', ({ source }) => {
      source.send({ msg: 'Hello AdonisJS' }, '!This is a comment!', 'update', 4000)
    })

    const event = await nextEvent(connect('/stream'), 'update')
    assert.deepEqual(JSON.parse(event.data), { msg: 'Hello AdonisJS' })
    assert.match(event.lastEventId, /^[0-9a-f-]{36}$/)
  })

  test('uses the preferred event name from config when the message has none', async (assert) => {
    app = await bootAdonisApp({ prefer_event_name: true, prefered_event_name: 'ping' })
    app.Route.get('/stream', ({ source }) => { source.send('pong') })

    const event = await nextEvent(connect('/stream'), 'ping')
    assert.equal(event.data, 'pong')
  })

  test('a POST handler can broadcast to connected clients through ctx.source', async (assert) => {
    app = await bootAdonisApp({})
    app.Route.get('/stream', () => {})
    app.Route.post('/notify', ({ source, response }) => {
      source.send('from a POST', null, 'update')
      response.send({ ok: true })
    })

    const es = connect('/stream')
    await waitFor(() => app.source().clientCount === 1)
    const received = nextEvent(es, 'update')

    await new Promise((resolve, reject) => {
      const req = require('http').request(app.url('/notify'), { method: 'POST' }, (res) => {
        res.resume()
        res.on('end', resolve)
      })
      req.on('error', reject)
      req.end()
    })

    assert.equal((await received).data, 'from a POST')
  })

  test('use(\'Source\') outside a request reaches connected clients', async (assert) => {
    app = await bootAdonisApp({})
    app.Route.get('/stream', () => {})

    const es = connect('/stream')
    await waitFor(() => app.source().clientCount === 1)
    const received = nextEvent(es)

    app.ioc.use('Source').send('from a background job')
    assert.equal((await received).data, 'from a background job')
  })

  test('broadcasts to several clients and unsubscribes them on disconnect', async (assert) => {
    app = await bootAdonisApp({})
    app.Route.get('/stream', () => {})

    const a = connect('/stream')
    const b = connect('/stream')
    await waitFor(() => app.source().clientCount === 2)

    const both = Promise.all([nextEvent(a), nextEvent(b)])
    app.source().send('everyone')
    const events = await both
    assert.deepEqual(events.map((e) => e.data), ['everyone', 'everyone'])

    a.close()
    b.close()
    await waitFor(() => app.source().clientCount === 0)
  })

  test('ordinary requests through the global middleware still get normal responses', async (assert) => {
    app = await bootAdonisApp({})
    app.Route.get('/json', () => ({ ok: true }))

    const { res, body } = await rawGet(app.url('/json'), { accept: 'application/json' })
    assert.equal(res.statusCode, 200)
    assert.deepEqual(JSON.parse(body), { ok: true })
    assert.equal(app.source().clientCount, 0)
  })

  test('works as a named middleware', async (assert) => {
    app = await bootAdonisApp({}, { named: true })
    app.Route.get('/stream', ({ source }) => { source.send('named') }).middleware(['eventsource'])

    const event = await nextEvent(connect('/stream'))
    assert.equal(event.data, 'named')
  })

  test('source.close() ends every stream cleanly', async (assert) => {
    app = await bootAdonisApp({ no_ids: true, heartbeat_interval: 0 })
    app.Route.get('/stream', ({ source }) => {
      source.send('one')
      source.close('bye')
    })

    const { res, body } = await rawGet(app.url('/stream'), { accept: 'text/event-stream' })
    assert.equal(res.statusCode, 200)
    assert.equal(body, ':ok\n\ndata: one\n\n: bye\n\n')
    assert.equal(app.source().clientCount, 0)
  })

  test('a route that throws after the stream started does not crash the server', async (assert) => {
    app = await bootAdonisApp({ heartbeat_interval: 0 })
    app.Route.get('/stream', () => { throw new Error('route blew up') })
    app.Route.get('/json', () => ({ alive: true }))

    const rejections = []
    const onRejection = (reason) => rejections.push(reason)
    process.on('unhandledRejection', onRejection)

    try {
      const { res, req } = await rawGet(app.url('/stream'), { accept: 'text/event-stream' }, (b) => b.indexOf(':ok') > -1)
      assert.equal(res.statusCode, 200)
      await sleep(50)
      req.destroy()

      const { body } = await rawGet(app.url('/json'), { accept: 'application/json' })
      assert.deepEqual(JSON.parse(body), { alive: true })
      assert.lengthOf(rejections, 0)
      assert.lengthOf(app.handledErrors, 1)
      assert.equal(app.handledErrors[0].message, 'route blew up')
    } finally {
      process.removeListener('unhandledRejection', onRejection)
    }
  })

  test('exposes the Last-Event-ID of a reconnecting client to the route', async (assert) => {
    let seen = 'unset'
    app = await bootAdonisApp({})
    app.Route.get('/stream', ({ request }) => { seen = request.request.lastEventId })

    const { req } = await rawGet(app.url('/stream'), { accept: 'text/event-stream', 'last-event-id': 'abc-123' }, (b) => b.indexOf(':ok') > -1)
    assert.equal(seen, 'abc-123')
    req.destroy()
  })
})
