import { timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { hookEnvelopeSchema, type HookEnvelope } from '@shared/ccEvents'

export const DEFAULT_PORT = 47821
const PORT_ATTEMPTS = 20
const MAX_BODY_BYTES = 1024 * 1024

export interface EventServerOptions {
  token: string
  onEvent: (envelope: HookEnvelope) => void
  /** First port to try; the next free one is used if it is taken (spec 5.5). */
  port?: number
  host?: string
}

export interface RunningEventServer {
  port: number
  close: () => Promise<void>
}

function tokenMatches(expected: Buffer, given: unknown): boolean {
  if (typeof given !== 'string') return false
  const buf = Buffer.from(given)
  return buf.length === expected.length && timingSafeEqual(buf, expected)
}

function reply(res: ServerResponse, status: number): void {
  res.statusCode = status
  res.end()
}

function handler(options: EventServerOptions) {
  const expected = Buffer.from(options.token)
  return (req: IncomingMessage, res: ServerResponse) => {
    if (req.method !== 'POST' || req.url !== '/event') return reply(res, 404)
    if (!tokenMatches(expected, req.headers['x-cc-token'])) return reply(res, 401)
    const declared = Number(req.headers['content-length'] ?? 0)
    if (declared > MAX_BODY_BYTES) return reply(res, 413)

    const chunks: Buffer[] = []
    let size = 0
    let aborted = false
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        aborted = true
        reply(res, 413)
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (aborted) return
      let parsed: HookEnvelope
      try {
        parsed = hookEnvelopeSchema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        return reply(res, 400)
      }
      // Answer first: the hook must never wait for our processing.
      reply(res, 204)
      try {
        options.onEvent(parsed)
      } catch (err) {
        console.error('[events] processing failed:', err)
      }
    })
  }
}

function listen(server: Server, port: number, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const onError = (err: Error) => {
      server.off('listening', onListening)
      reject(err)
    }
    const onListening = () => {
      server.off('error', onError)
      const address = server.address()
      resolve(typeof address === 'object' && address ? address.port : port)
    }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(port, host)
  })
}

/** Starts the loopback-only event server on the first free port from `port` on. */
export async function startEventServer(options: EventServerOptions): Promise<RunningEventServer> {
  const host = options.host ?? '127.0.0.1'
  const first = options.port ?? DEFAULT_PORT
  let lastError: unknown
  for (let i = 0; i < PORT_ATTEMPTS; i++) {
    const server = createServer(handler(options))
    server.requestTimeout = 5000
    server.headersTimeout = 5000
    try {
      const port = await listen(server, first === 0 ? 0 : first + i, host)
      return {
        port,
        close: () => new Promise((done) => server.close(() => done()))
      }
    } catch (err) {
      lastError = err
      if ((err as NodeJS.ErrnoException).code !== 'EADDRINUSE') break
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Event-Server konnte nicht starten.')
}
