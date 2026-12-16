'use strict'

/*
 * adonis-sse
 *
 * (c) Harminder Virk <virk@adonisjs.com>
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
*/

const test = require('japa')
const { ioc } = require('@adonisjs/fold')
const { Source } = require('server-events-nodejs')

const ServerSentEventsProvider = require('../providers/ServerSentEventsProvider.js')
const Stream = require('../src/Stream/index.js')
const EventSourceWatcher = require('../src/Stream/Middleware/EventSourceWatcher.js')
const { makeConfig, makeLogger, makeFakeContextClass } = require('./helpers')

test.group('ServerSentEventsProvider', (group) => {
  let HttpContext

  group.beforeEach(() => {
    HttpContext = makeFakeContextClass()

    ioc.singleton('Adonis/Src/Config', () => makeConfig({
      no_ids: true,
      compress_output: false,
      prefer_event_name: false,
      prefered_event_name: 'ping'
    }))
    ioc.singleton('Logger', () => makeLogger())
    ioc.singleton('Adonis/Src/HttpContext', () => HttpContext)
    ioc.singleton('Adonis/Addons/WsContext', () => { throw new Error('websocket not installed') })
  })

  test('registers the stream, the source and the middleware', (assert) => {
    const provider = new ServerSentEventsProvider(ioc)
    provider.register()

    assert.instanceOf(ioc.use('Adonis/Addon/EventStream'), Stream)
    assert.instanceOf(ioc.use('Stream'), Stream)
    assert.instanceOf(ioc.use('Adonis/Src/EventSource'), Source)
    assert.instanceOf(ioc.use('Adonis/Middleware/EventSourceWatcher'), EventSourceWatcher)
  })

  test('the source is a singleton shared by every consumer (one broadcast channel)', (assert) => {
    const provider = new ServerSentEventsProvider(ioc)
    provider.register()

    assert.strictEqual(ioc.use('Adonis/Src/EventSource'), ioc.use('Source'))
    assert.strictEqual(ioc.use('Source'), ioc.use('Source'))
  })

  test('the source has unlimited max listeners (one listener per connected client)', (assert) => {
    const provider = new ServerSentEventsProvider(ioc)
    provider.register()

    assert.equal(ioc.use('Source').getMaxListeners(), 0)
  })

  test('the source generates uuid v4 ids', (assert) => {
    const provider = new ServerSentEventsProvider(ioc)
    provider.register()

    const payload = ioc.use('Source').send('hello')
    assert.match(payload.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })

  test('the middleware is passed the stream singleton', (assert) => {
    const provider = new ServerSentEventsProvider(ioc)
    provider.register()

    assert.strictEqual(ioc.use('Adonis/Middleware/EventSourceWatcher').stream, ioc.use('Stream'))
  })

  test('boot adds a singleton `source` getter on the HTTP context', (assert) => {
    const provider = new ServerSentEventsProvider(ioc)
    provider.register()
    provider.boot()

    const getter = HttpContext.getters.source
    assert.isDefined(getter)
    assert.isTrue(getter.singleton)
  })

  test('ctx.source is the shared source for GET *and* non-GET requests', (assert) => {
    const provider = new ServerSentEventsProvider(ioc)
    provider.register()
    provider.boot()

    const getter = HttpContext.getters.source.fn
    const getCtx = { request: { method: () => 'GET' } }
    const postCtx = { request: { method: () => 'POST' } }

    assert.strictEqual(getter.call(getCtx), ioc.use('Source'))
    assert.strictEqual(getter.call(postCtx), ioc.use('Source'))
  })

  test('boot does not fail when websockets are not installed', (assert) => {
    const provider = new ServerSentEventsProvider(ioc)
    provider.register()
    assert.doesNotThrow(() => provider.boot())
  })

  test('boot adds the same `source` getter on the websocket context when available', (assert) => {
    const WsContext = makeFakeContextClass()
    ioc.singleton('Adonis/Addons/WsContext', () => WsContext)

    const provider = new ServerSentEventsProvider(ioc)
    provider.register()
    provider.boot()

    const getter = WsContext.getters.source.fn
    assert.strictEqual(getter.call({ request: { header: () => '' } }), ioc.use('Source'))
  })
})
