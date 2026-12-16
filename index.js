'use strict'

module.exports = {
  ServerSentEventsProvider: require('./providers/ServerSentEventsProvider.js'),
  Stream: require('./src/Stream/index.js'),
  EventSourceWatcher: require('./src/Stream/Middleware/EventSourceWatcher.js')
}
