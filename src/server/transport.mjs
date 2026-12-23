/**
 * HTTP transport limits shared by server.mjs and vite.config.mjs.
 */

// Well under the 30 s proxy_read_timeout in docs/deployment/nginx.conf.
export const SSE_HEARTBEAT_MS = 15_000

// How long a client may keep sending a body the server has already answered.
export const UNREAD_BODY_GRACE_MS = 2_000

/** Concurrent SSE client ceiling (OFFICE_MAX_SSE_CLIENTS): a resource backstop, not a normal-use limit. */
export function maxSseClients(env = process.env) {
  const raw = parseInt(env.OFFICE_MAX_SSE_CLIENTS, 10)
  return Number.isFinite(raw) && raw > 0 ? raw : 500
}

/**
 * Call before routing: if a response (413, 401, 429 ...) ends while the request body is still
 * arriving, close the connection after a short drain. Closing at once would reset the socket
 * before a normal client has read the answer; not closing lets a client stream for as long as
 * requestTimeout allows.
 */
export function closeUnreadRequest(req, res) {
  res.once('finish', () => {
    if (req.complete) return
    const { socket } = req
    setTimeout(() => { if (!req.complete) socket.destroy() }, UNREAD_BODY_GRACE_MS).unref()
  })
}
