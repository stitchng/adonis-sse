'use strict'

/**
 * Boots a real AdonisJS 4 HTTP server (@adonisjs/framework) with the
 * adonis-sse provider registered, so tests exercise the actual
 * request -> middleware -> route -> implicit response end flow.
 */

const http = require('http')
const { ioc, resolver } = require('@adonisjs/fold')

const Context = require('@adonisjs/framework/src/Context')
const Request = require('@adonisjs/framework/src/Request')
const Response = require('@adonisjs/framework/src/Response')
const Server = require('@adonisjs/framework/src/Server')
const Exception = require('@adonisjs/framework/src/Exception')
const Route = require('@adonisjs/framework/src/Route/Manager')
const RouteStore = require('@adonisjs/framework/src/Route/Store')

const ServerSentEventsProvider = require('../../providers/ServerSentEventsProvider.js')
const { makeConfig, makeLogger } = require('./index')

async function bootAdonisApp (sseConfig, options) {
  options = options || {}
  ioc.restore()
  RouteStore.clear()
  Context._getters = {}
  Context._macros = {}
  Context._readyFns = []

  // @NOTE: AdonisJS resolves middleware/route handlers through the resolver
  resolver.appNamespace('App')
  resolver.directories({ httpControllers: 'Controllers/Http', exceptions: 'Exceptions', middleware: 'Middleware' })

  const config = makeConfig(sseConfig)
  const logger = makeLogger()

  ioc.singleton('Adonis/Src/Config', () => config)
  ioc.singleton('Logger', () => logger)
  ioc.singleton('Adonis/Src/HttpContext', () => Context)

  Context.getter('request', function () {
    return new Request(this.req, this.res, config)
  }, true)

  Context.getter('response', function () {
    return new Response(this.request, config)
  }, true)

  const provider = new ServerSentEventsProvider(ioc)
  provider.register()
  provider.boot()

  // @INFO: records every exception the server handles, then answers like the default handler
  const handledErrors = []
  ioc.singleton('Test/ExceptionHandler', () => {
    return class ExceptionHandler {
      report (error) { handledErrors.push(error) }
      async handle (error, { response }) {
        response.status(error.status || 500).send(error.message)
      }
    }
  })

  const server = new Server(Context, Route, logger, Exception)
  server._exceptionHandlerNamespace = 'Test/ExceptionHandler'

  if (options.named) {
    server.registerNamed({ eventsource: 'Adonis/Middleware/EventSourceWatcher' })
  } else {
    server.registerGlobal(['Adonis/Middleware/EventSourceWatcher'])
  }

  const httpServer = http.createServer((req, res) => server.handle(req, res))
  const sockets = new Set()
  httpServer.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })

  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve))

  return {
    Route: Route,
    ioc: ioc,
    logger: logger,
    handledErrors: handledErrors,
    source: () => ioc.use('Adonis/Src/EventSource'),
    url: (path) => `http://127.0.0.1:${httpServer.address().port}${path}`,
    close: () => new Promise((resolve) => {
      sockets.forEach((socket) => socket.destroy())
      httpServer.close(() => resolve())
    })
  }
}

module.exports = { bootAdonisApp }
