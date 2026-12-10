import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'

const ROOT = '/workspace/frontend/dist'
const PORT = Number(process.env.PORT ?? 4173)
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`)
    let pathname = decodeURIComponent(url.pathname)
    let filePath = normalize(join(ROOT, pathname))
    if (!filePath.startsWith(ROOT)) {
      res.writeHead(403).end('forbidden')
      return
    }
    let body
    try {
      body = await readFile(filePath)
    } catch {
      // SPA history fallback
      filePath = join(ROOT, 'index.html')
      body = await readFile(filePath)
    }
    res.writeHead(200, { 'content-type': MIME[extname(filePath)] ?? 'application/octet-stream' })
    res.end(body)
  } catch (err) {
    res.writeHead(500).end(String(err))
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`static server on http://127.0.0.1:${PORT}`)
})
