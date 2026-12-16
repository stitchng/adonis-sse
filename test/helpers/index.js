'use strict'

const http = require('http')
const { Config, Logger } = require('@adonisjs/sink')

// @INFO: a Config instance seeded with `sse.*` keys
function makeConfig (sse) {
  const config = new Config()
  Object.keys(sse || {}).forEach(function (key) {
    config.set(`sse.${key}`, sse[key])
  })
  config.set('app.http.etag', false)
  return config
}

// @INFO: a Logger that records what was logged
function makeLogger () {
  const logger = new Logger()
  logger.errors = []
  logger.error = function () { logger.errors.push([].slice.call(arguments)) }
  return logger
}

// @INFO: a minimal stand-in for an AdonisJS HttpContext getter host
function makeFakeContextClass () {
  class FakeContext {}
  FakeContext.getters = {}
  FakeContext.getter = function (name, fn, singleton) {
    FakeContext.getters[name] = { fn: fn, singleton: singleton }
  }
  return FakeContext
}

// @INFO: a fake AdonisJS ctx around real or mocked node req/res objects
function makeFakeCtx (headers, nodeReq, nodeRes, source) {
  const lowered = {}
  Object.keys(headers || {}).forEach(function (k) { lowered[k.toLowerCase()] = headers[k] })

  return {
    request: {
      request: nodeReq,
      response: nodeRes,
      header: function (key, defaultValue) {
        const value = lowered[key.toLowerCase()]
        return value === undefined ? defaultValue : value
      },
      method: function () { return 'GET' }
    },
    response: { response: nodeRes, implicitEnd: true },
    source: source
  }
}

function listen (handler) {
  return new Promise(function (resolve) {
    const server = http.createServer(handler)
    const sockets = new Set()
    server.on('connection', function (socket) {
      sockets.add(socket)
      socket.on('close', function () { sockets.delete(socket) })
    })
    server.listen(0, '127.0.0.1', function () {
      resolve({
        server: server,
        url: function (path) { return `http://127.0.0.1:${server.address().port}${path || '/'}` },
        close: function () {
          return new Promise(function (resolve) {
            sockets.forEach(function (socket) { socket.destroy() })
            server.close(function () { resolve() })
          })
        }
      })
    })
  })
}

// @INFO: raw GET that resolves once `until(body)` holds, or the response ends
function rawGet (url, headers, until) {
  return new Promise(function (resolve, reject) {
    const req = http.get(url, { headers: headers }, function (res) {
      let body = ''
      let settled = false
      const finish = function () {
        if (settled) return
        settled = true
        resolve({ res: res, body: body, req: req })
      }
      res.setEncoding('utf8')
      res.on('data', function (chunk) {
        body += chunk
        if (typeof until === 'function' && until(body)) finish()
      })
      res.on('end', finish)
      res.on('close', finish)
    })
    req.on('error', reject)
  })
}

function waitFor (predicate, timeoutMs) {
  const started = Date.now()
  return new Promise(function (resolve, reject) {
    (function check () {
      if (predicate()) return resolve()
      if (Date.now() - started > (timeoutMs || 2000)) return reject(new Error('waitFor: timed out'))
      setTimeout(check, 5)
    })()
  })
}

function sleep (ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms) })
}

module.exports = { makeConfig, makeLogger, makeFakeContextClass, makeFakeCtx, listen, rawGet, waitFor, sleep }
