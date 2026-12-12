// Divide uma nota em trechos para a busca: por titulo de secao, depois por paragrafo, ate ~600 caracteres.

export interface Chunk {
  id: string // "<idDaNota>#<n>"
  noteId: string
  title: string // titulo da nota
  heading: string // secao dentro da nota ("" no inicio)
  text: string
}

const HEADING = /^#{1,4}\s+(.*)$/

/** Quebra um paragrafo grande em frases, agrupando ate `max`. */
function splitLong(p: string, max: number): string[] {
  if (p.length <= max) return [p]
  const out: string[] = []
  let cur = ''
  for (const s of p.split(/(?<=[.!?])\s+/)) {
    if (cur && cur.length + s.length + 1 > max) {
      out.push(cur)
      cur = s
    } else cur = cur ? `${cur} ${s}` : s
  }
  if (cur) out.push(cur)
  return out.flatMap((x) => (x.length > max * 1.5 ? x.match(new RegExp(`[\\s\\S]{1,${max}}`, 'g')) ?? [x] : [x]))
}

export function chunkNote(note: { id: string; title: string; body: string }, max = 600): Chunk[] {
  const sections: { heading: string; paras: string[] }[] = [{ heading: '', paras: [] }]
  let para: string[] = []
  const endPara = () => {
    if (para.length) sections[sections.length - 1].paras.push(para.join('\n'))
    para = []
  }
  for (const line of note.body.split('\n')) {
    const h = line.match(HEADING)
    if (h) {
      endPara()
      sections.push({ heading: h[1].trim(), paras: [] })
    } else if (!line.trim()) endPara()
    else para.push(line)
  }
  endPara()

  const out: Chunk[] = []
  for (const sec of sections) {
    let cur = ''
    const push = () => {
      if (cur.trim()) out.push({ id: `${note.id}#${out.length}`, noteId: note.id, title: note.title, heading: sec.heading, text: cur.trim() })
      cur = ''
    }
    for (const p of sec.paras.flatMap((x) => splitLong(x, max))) {
      if (cur && cur.length + p.length + 2 > max) push()
      cur = cur ? `${cur}\n\n${p}` : p
    }
    push()
  }
  return out
}
