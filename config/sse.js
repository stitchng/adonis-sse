'use strict'

const Env = use('Env')

module.exports = {
  /*!
   |--------------------------------------------------
   | No IDs
   |--------------------------------------------------
   |
   | Whether id: field should be included
   | for the text-stream response
   |
   | flag to determine if server-sent events should
   | OMIT the 'id: xxxx' line (true = no ids)
   |
   */
  no_ids: false,

  /*!
   |--------------------------------------------------
   | Compress Output
   |--------------------------------------------------
   |
   | Reserved - currently has no effect (no compression
   | is applied to the text-stream response)
   |
   */
  compress_output: false,

  /*!
   |--------------------------------------------------
   | Prefer Event Name
   |--------------------------------------------------
   |
   | Whether the event: field should be included
   | for the text-stream response
   |
   | flag to determine if the `prefered_event_name`
   | should be in server-sent events
   | HTTP entity body / payload
   |
   */
  prefer_event_name: false,

  /*!
   |--------------------------------------------------
   | Prefered Event Name
   |--------------------------------------------------
   |
   | event name used when a message has none and
   | `prefer_event_name` is true
   |
   | default event name: 'broadcast'
   |
   */
  prefered_event_name: Env.get('SSE_PREFERED_EVENT_NAME', 'broadcast'),

  /*!
   |--------------------------------------------------
   | Heartbeat Interval
   |--------------------------------------------------
   |
   | Milliseconds between keep-alive comment pings sent
   | to every connected client so that browsers and
   | proxies do not drop idle connections.
   |
   | Set to 0 to disable. Default: 15000 (15 seconds)
   |
   */
  heartbeat_interval: Number(Env.get('SSE_HEARTBEAT_INTERVAL', 15000)),

  /*!
   |--------------------------------------------------
   | Retry
   |--------------------------------------------------
   |
   | Reconnection delay (milliseconds) sent to each
   | client when it connects. null = browser default
   |
   */
  retry: null

}
