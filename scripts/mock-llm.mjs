// Servidor de IA de mentira (compativel com OpenAI) para desenvolver e testar a interface sem gastar chave.
//   node scripts/mock-llm.mjs        -> http://127.0.0.1:8787/v1   (no app: provedor "Outro", modelo qualquer, sem chave)
// Responde de forma previsivel: faz avaliacao, ditado, pronuncia, conversacao e comenta os resultados dos exercicios.

import { createServer } from 'node:http'

const PORT = Number(process.env.PORT || 8787)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function reply(body) {
  const msgs = body.messages || []
  const system = msgs.find((m) => m.role === 'system')?.content || ''
  const convo = msgs.filter((m) => m.role !== 'system')
  const last = convo[convo.length - 1] || {}
  const text = typeof last.content === 'string' ? last.content : ''
  const inConversation = system.includes('ACTIVE CONVERSATION SESSION')
  const call = (name, args, say = '') => ({ say, calls: [{ id: 'call_' + Math.random().toString(36).slice(2, 9), name, args }] })

  if (last.role === 'tool') {
    if (/Quiz created|Written exercise created|Dictation created|Pronunciation exercise created/.test(text)) return { say: 'Ready, it is right above. 👆' }
    if (/Session ended/.test(text)) return { say: 'Nice work! Check the terms and corrections above. Next time, practise the preterite tense.' }
    if (/Conversation session started/.test(text)) return { say: '¡Buenas tardes! Bienvenida. ¿Qué le gustaría pedir hoy?' }
    return { say: 'Saved to your memory.' }
  }
  if (/^\[Quiz answered/.test(text)) {
    return call('learn_record', { topic: 'Preterite tense', skill: 'grammar', strengths: ['Recognises everyday sentences'], difficulties: ['Irregular preterite: ir / ser'], notes: 'Initial assessment.' },
      'Good start! The mistakes were with the irregular preterite of *ir*. I will note it and bring it back soon.')
  }
  if (/^\[Written exercise answered/.test(text)) {
    return call('learn_record', { topic: 'Polite requests', skill: 'writing', score: 0.75, strengths: ['Polite and clear'], difficulties: ['Missing article'] },
      'Your meaning was clear! Just remember the article: **una** mesa.')
  }
  if (/^\[(Dictation|Pronunciation) answered/.test(text)) return { say: 'Great work! Look at the highlighted words and try again tomorrow.' }
  if (inConversation && /end the session/i.test(text)) {
    return call('learn_conversation_end', {
      score: 0.7,
      terms: [{ term: 'la cuenta', meaning: 'the bill', example: 'La cuenta, por favor.' }, { term: 'para llevar', meaning: 'to take away' }],
      corrections: [{ said: 'Yo quiero un agua', better: 'Quiero un vaso de agua', why: 'agua takes el, and a glass is natural' }],
      difficulties: ['gender of nouns'],
    })
  }
  if (inConversation) return { say: 'Muy bien. ¿Y para beber? ¿Quiere agua, vino o un refresco?' }
  if (/dictation/i.test(text)) return call('learn_dictation', { topic: 'Listening: restaurant', title: 'Short dictation', sentences: ['Quisiera una mesa para dos, por favor.', 'La cuenta, por favor.'] }, 'Let us train your ears.')
  if (/pronunciation/i.test(text)) return call('learn_pronunciation', { topic: 'Pronunciation: restaurant', title: 'At the restaurant', phrases: ['Quisiera una mesa para dos.', 'Me gustaría el menú, por favor.'] }, 'Let us practise speaking.')
  if (/conversation/i.test(text)) return call('learn_conversation_start', {
    topic: 'At the restaurant', scenario: 'You are ordering dinner at a restaurant in Madrid.', role: 'Waiter', terms: ['la cuenta', 'para llevar'], opening: '¡Buenas tardes! Bienvenida. ¿Qué le gustaría pedir hoy?',
  }, 'Deal!')
  if (/written|translate/i.test(text)) return call('learn_written', { topic: 'Polite requests', title: 'Ask politely', items: [{ prompt: 'Translate: "I would like a table for two, please."', type: 'translate' }] })
  return call('learn_quiz', {
    topic: 'Preterite tense', skill: 'grammar', title: 'Quick check', purpose: 'assessment',
    questions: [
      { q: 'Ayer yo ___ a la oficina.', options: ['voy', 'fui', 'iré'], answer: 1, explain: 'Ayer = past. The preterite of ir is fui.' },
      { q: 'Choose the natural sentence:', options: ['Quisiera una mesa para dos.', 'Quiero una mesa por dos.'], answer: 0, explain: 'Quisiera is the polite form; para dos = for two.' },
      { q: 'Ella ___ terminado el informe.', options: ['han', 'ha', 'has'], answer: 1, explain: 'With ella / él we use ha.' },
    ],
  }, 'Let us start with a quick check.')
}

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' }

createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return res.writeHead(204, cors).end()
  if (req.url?.endsWith('/models')) return res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'mock-1' }, { id: 'mock-2' }] }))
  if (!req.url?.endsWith('/chat/completions')) return res.writeHead(404, cors).end()
  let raw = ''
  for await (const c of req) raw += c
  const body = JSON.parse(raw || '{}')
  const out = reply(body)
  res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' })
  const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`)
  for (const word of (out.say || '').split(/(?<= )/)) {
    send({ choices: [{ delta: { content: word } }] })
    await sleep(25)
  }
  for (const [i, c] of (out.calls || []).entries()) {
    const args = JSON.stringify(c.args)
    send({ choices: [{ delta: { tool_calls: [{ index: i, id: c.id, type: 'function', function: { name: c.name, arguments: args.slice(0, 40) } }] } }] })
    send({ choices: [{ delta: { tool_calls: [{ index: i, function: { arguments: args.slice(40) } }] } }] })
  }
  send({ choices: [{ delta: {}, finish_reason: out.calls?.length ? 'tool_calls' : 'stop' }] })
  send({ choices: [], usage: { prompt_tokens: 100, completion_tokens: 20 } })
  res.write('data: [DONE]\n\n')
  res.end()
}).listen(PORT, '127.0.0.1', () => console.log(`mock LLM em http://127.0.0.1:${PORT}/v1`))
