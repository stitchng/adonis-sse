'use strict'

// @NOTE: mirrors the defaults of [server-events-nodejs >= 0.3.0]
const DEFAULTS = {
  no_ids: false,
  compress_output: false,
  prefer_event_name: false,
  prefered_event_name: 'broadcast',
  heartbeat_interval: 15000,
  retry: null
}

class Stream {
  constructor (EventStream, Logger, Config) {
    if (!EventStream || typeof EventStream.init !== 'function') {
      throw new TypeError('Stream: an `EventStream` (from server-events-nodejs) is required')
    }

    this._logger = Logger
    this._init = EventStream.init.bind(EventStream)

    const get = function (key) {
      return Config && typeof Config.get === 'function'
        ? Config.get(`sse.${key}`, DEFAULTS[key])
        : DEFAULTS[key]
    }

    // @INFO: accept both the original `prefered_event_name` and the correctly spelt key
    const preferredEventName = Config && typeof Config.get === 'function'
      ? Config.get('sse.preferred_event_name', get('prefered_event_name'))
      : DEFAULTS.prefered_event_name

    this.options = {
      no_ids: Boolean(get('no_ids')),
      compress_output: Boolean(get('compress_output')),
      prefer_event_name: Boolean(get('prefer_event_name')),
      prefered_event_name: preferredEventName,
      heartbeat_interval: get('heartbeat_interval')
    }

    const retry = get('retry')
    if (retry !== null && retry !== undefined) {
      this.options.retry = retry
    }
  }

  static set logger (newLogger) {
    this.prototype._logger = newLogger
  }

  /**
   * Returns a connect-style `(req, res, next)` middleware for the given source.
   *
   * @NOTE: builds a fresh options object per call instead of mutating the
   * shared `this.options`.
   */
  setup (source, optionsOverride = {}) {
    const options = Object.assign({}, this.options, {
      pad_for_ie: Boolean(optionsOverride && optionsOverride.is_ie_req)
    })

    return this._init(source, options)
  }
}

module.exports = Stream
