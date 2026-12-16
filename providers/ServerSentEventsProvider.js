'use strict'

const { ServiceProvider } = require('@adonisjs/fold')

class ServerSentEventsProvider extends ServiceProvider {
  /**
   * Registers instance under `Adonis/Addon/EventStream`
   * namespace.
   *
   * @method _registerEventStream
   *
   * @return {void}
   *
   * @private
   */
  _registerEventStream () {
    this.app.singleton('Adonis/Addon/EventStream', () => {
      const Config = this.app.use('Adonis/Src/Config')
      const Logger = this.app.use('Logger')
      const EventStream = require('server-events-nodejs').EventStream

      const Stream = require('../src/Stream/index.js')
      return new Stream(EventStream, Logger, Config)
    })

    this.app.alias('Adonis/Addon/EventStream', 'Stream')
  }

  /**
   * Registers instance under `Adonis/Src/EventSource`
   * namespace.
   *
   * @NOTE: this is a singleton - it is the one broadcast channel that every
   * connected SSE client listens on. It used to be a `bind()`, so each
   * `use('Source')` returned a brand new source with no listeners and
   * anything sent through it (from jobs, listeners, controllers) went nowhere.
   *
   * @method _registerEventSource
   *
   * @return {void}
   *
   * @private
   */
  _registerEventSource () {
    this.app.singleton('Adonis/Src/EventSource', () => {
      const Source = require('server-events-nodejs').Source
      const source = new Source(require('uuid/v4'))

      // @HINT: one listener per connected client; ssenode raises this as clients
      // connect, so start from "unlimited" to avoid MaxListenersExceededWarning noise
      source.setMaxListeners(0)

      return source
    })

    this.app.alias('Adonis/Src/EventSource', 'Source')
  }

  /**
   * Register method called by ioc container
   *
   * @method register
   *
   * @return {void}
   */
  register () {
    this._registerEventStream()
    this._registerEventSource()

    this.app.bind('Adonis/Middleware/EventSourceWatcher', () => {
      const EventSourceWatcher = require('../src/Stream/Middleware/EventSourceWatcher.js')
      return new EventSourceWatcher(this.app.use('Adonis/Addon/EventStream'))
    })
  }

  /**
   * Boot the provider
   *
   * @method boot
   *
   * @return {void}
   */
  boot () {
    const HttpContext = this.app.use('Adonis/Src/HttpContext')
    const app = this.app

    /**
     * `ctx.source` is the shared broadcast source for every HTTP method,
     * so e.g. a POST handler can push an event to all connected SSE clients.
     *
     * @NOTE: it used to be a no-op `{ send () {} }` for non-GET requests,
     * which silently broke the documented `Route.post(...)` example.
     */
    HttpContext.getter('source', function () {
      return app.use('Adonis/Src/EventSource')
    }, true)

    /**
     * Websocket is optional, so wrap the lookup in a try/catch.
     * Websocket handlers get the same broadcast source.
     */
    let WsContext = null

    try {
      WsContext = this.app.use('Adonis/Addons/WsContext')
    } catch (error) {
      WsContext = null
    }

    if (WsContext && typeof WsContext.getter === 'function') {
      WsContext.getter('source', function () {
        return app.use('Adonis/Src/EventSource')
      }, true)
    }
  }
}

module.exports = ServerSentEventsProvider
