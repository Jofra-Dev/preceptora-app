// Markdown minimo e seguro para as mensagens (negrito, italico, codigo, listas, titulos, links). Sempre escapa o HTML primeiro.

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function inline(s: string, wiki: boolean): string {
  // [[Titulo]] e [[Titulo|texto]] viram links internos; ficam guardados a parte para o resto da formatacao nao mexer neles
  const links: string[] = []
  if (wiki) {
    s = s.replace(/\[\[([^[\]\n|]+)(?:\|([^\]\n]*))?\]\]/g, (_m, title: string, alias?: string) => {
      links.push(`<a href="#" class="wl" data-wl="${title.trim()}">${alias?.trim() || title.trim()}</a>`)
      return `\u0001${links.length - 1}\u0001`
    })
  }
  return s
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<i>$2</i>')
    .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?]|$)/g, '$1<i>$2</i>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\u0001(\d+)\u0001/g, (_m, i: string) => links[Number(i)])
}

/** `wiki: true` (notas) transforma [[Titulo]] em link interno (`a.wl` com `data-wl`). Nas mensagens do chat fica desligado. */
export function md(src: string, wiki = false): string {
  const blocks: string[] = []
  const text = esc(src).replace(/```(\w*)\n([\s\S]*?)```/g, (_m, _l, code: string) => {
    blocks.push(`<pre><code>${code}</code></pre>`)
    return `\u0000${blocks.length - 1}\u0000`
  })
  const out: string[] = []
  let list: 'ul' | 'ol' | null = null
  let para = false
  const close = () => {
    if (list) out.push(`</${list}>`)
    list = null
    para = false
  }
  for (const line of text.split('\n')) {
    let m: RegExpMatchArray | null
    if ((m = line.match(/^(#{1,3})\s+(.*)/))) {
      close()
      out.push(`<h${m[1].length + 2}>${inline(m[2], wiki)}</h${m[1].length + 2}>`)
    } else if ((m = line.match(/^\s*[-*•]\s+(.*)/))) {
      if (list !== 'ul') {
        close()
        out.push('<ul>')
        list = 'ul'
      }
      out.push(`<li>${inline(m[1], wiki)}</li>`)
    } else if ((m = line.match(/^\s*\d+[.)]\s+(.*)/))) {
      if (list !== 'ol') {
        close()
        out.push('<ol>')
        list = 'ol'
      }
      out.push(`<li>${inline(m[1], wiki)}</li>`)
    } else if (!line.trim()) close()
    else if (para) out[out.length - 1] = out[out.length - 1].replace(/<\/p>$/, `<br>${inline(line, wiki)}</p>`)
    else {
      close()
      out.push(`<p>${inline(line, wiki)}</p>`)
      para = true
    }
  }
  close()
  return out.join('').replace(/\u0000(\d+)\u0000/g, (_m, i: string) => blocks[Number(i)])
}
