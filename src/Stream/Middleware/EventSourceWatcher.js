'use strict'

// @INFO: IE never had native EventSource; its polyfills need the 2 kB padding
const IE_USER_AGENT_REGEX = /MSIE \d|Trident\/\d/

function isEventStreamRequest (request) {
  return String(request.header('accept', '') || '').toLowerCase().indexOf('text/event-stream') > -1
}

function isInternetExplorer (request) {
  return Boolean(request.header('ua-cpu', '')) ||
    IE_USER_AGENT_REGEX.test(String(request.header('user-agent', '') || ''))
}

class EventSourceWatcher {
  constructor (stream) {
    this.stream = stream
  }

  async handle ({ request, response, source }, next) {
    // @HINT: skip all the setup work for ordinary requests
    if (!isEventStreamRequest(request)) {
      return next()
    }

    const nodeReq = request.request
    const nodeRes = (response && response.response) || request.response

    let middlewareFunc = null

    try {
      middlewareFunc = this.stream.setup(source, {
        is_ie_req: isInternetExplorer(request)
      })
    } catch (err) {
      const logger = this.stream && this.stream._logger
      if (logger && typeof logger.error === 'function') {
        logger.error('adonis-sse: could not set up the event stream: %s', err.message)
      }
      return next()
    }

    return middlewareFunc(nodeReq, nodeRes, function () {
      /**
       * @NOTE: AdonisJS only ends a response implicitly while it is "pending"
       * (headers not yet sent). ssenode >= 0.3.0 flushes the headers right away,
       * which is what keeps AdonisJS from closing the stream once the route
       * handler resolves. Make sure that holds even if something delayed them.
       *
       * @INFO: DO NOT set `response.implicitEnd = false` here - with it, an
       * exception thrown by the route makes the exception handler write to a
       * response whose headers are already sent, and that throws again outside
       * AdonisJS's try/catch (an unhandled rejection that crashes Node >= 15).
       */
      if (nodeRes && !nodeRes.headersSent && typeof nodeRes.flushHeaders === 'function') {
        nodeRes.flushHeaders()
      }

      return next()
    })
  }
}

module.exports = EventSourceWatcher
