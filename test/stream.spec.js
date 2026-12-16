'use strict'

const test = require('japa')
const { EventStream } = require('server-events-nodejs')

const Stream = require('../src/Stream/index.js')
const { makeConfig, makeLogger } = require('./helpers')

// @INFO: captures the options ssenode's init() is called with
function fakeEventStream () {
  const calls = []
  return {
    calls: calls,
    init (source, options) {
      calls.push({ source: source, options: options })
      return function middleware () {}
    }
  }
}

test.group('Stream', () => {
  test('throws without an EventStream', (assert) => {
    assert.throws(() => new Stream(null, makeLogger(), makeConfig({})), TypeError)
  })

  test('reads options from config/sse.js', (assert) => {
    const stream = new Stream(fakeEventStream(), makeLogger(), makeConfig({
      no_ids: true,
      compress_output: false,
      prefer_event_name: true,
      prefered_event_name: 'ping',
      heartbeat_interval: 5000,
      retry: 3000
    }))

    assert.deepEqual(stream.options, {
      no_ids: true,
      compress_output: false,
      prefer_event_name: true,
      prefered_event_name: 'ping',
      heartbeat_interval: 5000,
      retry: 3000
    })
  })

  test('falls back to ssenode defaults for keys missing from an older config file', (assert) => {
    const stream = new Stream(fakeEventStream(), makeLogger(), makeConfig({}))

    assert.deepEqual(stream.options, {
      no_ids: false,
      compress_output: false,
      prefer_event_name: false,
      prefered_event_name: 'broadcast',
      heartbeat_interval: 15000
    })
    assert.notProperty(stream.options, 'retry')
  })

  test('accepts the correctly spelt `preferred_event_name` config key', (assert) => {
    const stream = new Stream(fakeEventStream(), makeLogger(), makeConfig({ preferred_event_name: 'update' }))
    assert.equal(stream.options.prefered_event_name, 'update')
  })

  test('setup() passes the source and a per-call pad_for_ie flag to init()', (assert) => {
    const es = fakeEventStream()
    const stream = new Stream(es, makeLogger(), makeConfig({}))
    const source = {}

    const middleware = stream.setup(source, { is_ie_req: true })

    assert.isFunction(middleware)
    assert.strictEqual(es.calls[0].source, source)
    assert.isTrue(es.calls[0].options.pad_for_ie)
  })

  test('setup() does not leak one request\'s IE flag into the shared options', (assert) => {
    const es = fakeEventStream()
    const stream = new Stream(es, makeLogger(), makeConfig({}))

    stream.setup({}, { is_ie_req: true })
    stream.setup({})

    assert.notProperty(stream.options, 'pad_for_ie')
    assert.isFalse(es.calls[1].options.pad_for_ie)
    assert.notStrictEqual(es.calls[0].options, es.calls[1].options)
  })

  test('works with the real server-events-nodejs EventStream', (assert) => {
    const stream = new Stream(EventStream, makeLogger(), makeConfig({}))
    const { Source } = require('server-events-nodejs')
    assert.isFunction(stream.setup(new Source()))
  })

  test('logger can be swapped through the static setter', (assert) => {
    const logger = makeLogger()
    const original = Stream.prototype._logger
    Stream.logger = logger
    const stream = Object.create(Stream.prototype)
    assert.strictEqual(stream._logger, logger)
    Stream.logger = original
  })
})
