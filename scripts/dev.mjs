import { createChatGptBridge } from '../server/chatgpt-bridge.mjs'
import { createServer } from 'vite'

const bridge = createChatGptBridge()
const port = await bridge.listen()
process.env.PRECEPTORA_CHATGPT_BRIDGE_URL = `http://127.0.0.1:${port}`
const vite = await createServer()
await vite.listen()
const vitePort = vite.httpServer.address().port
process.env.PRECEPTORA_BROWSER_ORIGINS = `http://127.0.0.1:${vitePort}`
vite.printUrls()
console.log(`ChatGPT local bridge listening on 127.0.0.1:${port}`)

let closing = false
async function close() {
  if (closing) return
  closing = true
  await vite.close()
  await bridge.close()
}
process.once('SIGINT', () => void close().finally(() => process.exit(0)))
process.once('SIGTERM', () => void close().finally(() => process.exit(0)))
