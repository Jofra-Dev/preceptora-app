import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { tab } from '../app/state.ts'
import * as db from '../core/db.ts'
import type { NoteRow } from '../core/db.ts'
import { t } from '../core/i18n.ts'
import { backlinks, createNote, extractLinks, findByTitle, norm, outlinks, removeNote, snippet, updateNote } from '../knowledge/notes.ts'
import type { Topic } from '../learning/types.ts'
import { Icon } from './icons.tsx'
import { md } from './md.ts'

const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

/** Markdown da nota; links [[...]] sem destino (nenhuma nota nem assunto com esse nome) ganham a marca "new". */
function renderBody(body: string, known: Set<string>): string {
  return md(body, true).replace(/class="wl" data-wl="([^"]*)"/g, (all, title: string) => (known.has(norm(decode(title))) ? all : `class="wl new" data-wl="${title}"`))
}

export interface EditorProps {
  initial: NoteRow | null // null = nota nova (so e criada quando houver algo escrito)
  notes: NoteRow[]
  topics: Topic[]
  onClose: () => void
  onOpen: (n: NoteRow) => void
  onDeleted: (copy: NoteRow) => void
}

export function NoteEditor({ initial, notes, topics, onClose, onOpen, onDeleted }: EditorProps) {
  const readonly = initial?.trust === 'curated'
  const [title, setTitle] = useState(initial?.title ?? '')
  const [body, setBody] = useState(initial?.body ?? '')
  const [mode, setMode] = useState<'edit' | 'read'>(initial && initial.body.trim() ? 'read' : 'edit')
  const idRef = useRef(initial?.id ?? null)
  const latest = useRef({ title, body })
  const dirty = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  /** Grava o que esta na tela. Em fila, para duas gravacoes seguidas nunca criarem a nota duas vezes. */
  const flush = (): Promise<unknown> => {
    clearTimeout(timer.current)
    if (!dirty.current || readonly) return queue.current
    dirty.current = false
    const { title: ti, body: bo } = latest.current
    queue.current = queue.current.then(async () => {
      const name = ti.trim() || snippet(bo, 60)
      if (!idRef.current) {
        if (!name && !bo.trim()) return
        idRef.current = (await createNote({ title: name || t('noteUntitled'), body: bo })).id
      } else {
        await updateNote(idRef.current, { title: name || undefined, body: bo })
      }
    }).catch(() => undefined)
    return queue.current
  }

  const touch = (next: { title?: string; body?: string }) => {
    latest.current = { ...latest.current, ...next }
    dirty.current = true
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), 700)
  }

  useEffect(() => () => void flush(), []) // ao sair da tela, nada fica sem gravar

  const close = async () => {
    await flush()
    onClose()
  }

  const del = async () => {
    await flush()
    if (!idRef.current) return onClose()
    const copy = await removeNote(idRef.current)
    if (copy) onDeleted(copy)
    onClose()
  }

  const known = useMemo(() => new Set([...notes.map((n) => norm(n.title)), ...topics.map((x) => norm(x.name))]), [notes, topics])
  const saved = idRef.current ? notes.find((n) => n.id === idRef.current) : undefined
  const to = saved ? outlinks(notes, { ...saved, body }) : []
  const from = saved ? backlinks(notes, saved) : []
  const topicLinks = extractLinks(body).filter((l) => !findByTitle(notes, l) && topics.some((x) => norm(x.name) === norm(l)))

  const follow = async (name: string) => {
    await flush()
    const all = await db.allNotes()
    const hit = findByTitle(all, name)
    if (hit) return onOpen(hit)
    if (topics.some((x) => norm(x.name) === norm(name))) {
      tab.value = 'progress'
      return
    }
    onOpen(await createNote({ title: name }))
  }

  return (
    <section class="screen">
      <header class="top">
        <button class="ic" aria-label={t('back')} onClick={() => void close()}><Icon name="back" /></button>
        <div class="grow" />
        {!readonly ? (
          <div class="seg">
            <button class={mode === 'edit' ? 'on' : ''} onClick={() => setMode('edit')}>{t('noteEdit')}</button>
            <button class={mode === 'read' ? 'on' : ''} onClick={() => { void flush(); setMode('read') }}>{t('noteRead')}</button>
          </div>
        ) : null}
        {!readonly && idRef.current ? <button class="ic danger" aria-label={t('remove')} onClick={() => void del()}><Icon name="trash" /></button> : null}
      </header>
      <div class="scroll pad-x">
        {readonly ? <p class="hint">{t('noteReadonly')}</p> : null}
        {mode === 'edit' && !readonly ? (
          <>
            <input class="ed-title" value={title} placeholder={t('noteTitlePh')} maxLength={120} onInput={(e) => { const v = (e.target as HTMLInputElement).value; setTitle(v); touch({ title: v }) }} />
            <textarea class="ed-body" value={body} placeholder={t('noteBodyPh')} onInput={(e) => { const v = (e.target as HTMLTextAreaElement).value; setBody(v); touch({ body: v }) }} />
          </>
        ) : (
          <>
            <h2 class="ed-title">{title || snippet(body, 60) || t('noteUntitled')}</h2>
            {body.trim() ? (
              <div
                class="md note-md"
                dangerouslySetInnerHTML={{ __html: renderBody(body, known) }}
                onClick={(e) => {
                  const a = (e.target as HTMLElement).closest('a.wl') as HTMLElement | null
                  if (!a) return
                  e.preventDefault()
                  void follow(decode(a.dataset.wl ?? ''))
                }}
              />
            ) : <p class="muted">{t('noteEmptyBody')}</p>}
          </>
        )}

        <h3 class="sec">{t('noteLinksTo')}</h3>
        {to.length || topicLinks.length ? (
          <div class="rel">
            {to.map((n) => <button key={n.id} onClick={() => { void flush(); onOpen(n) }}>{n.title}</button>)}
            {topicLinks.map((l) => <button key={l} onClick={() => (tab.value = 'progress')}>{l}</button>)}
          </div>
        ) : <p class="hint">{t('noteNoLinks')}</p>}

        <h3 class="sec">{t('noteLinkedFrom')}</h3>
        {from.length ? <div class="rel">{from.map((n) => <button key={n.id} onClick={() => { void flush(); onOpen(n) }}>{n.title}</button>)}</div> : <p class="hint">{t('noteNoLinks')}</p>}
      </div>
    </section>
  )
}
