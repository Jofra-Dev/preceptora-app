import { useEffect, useMemo, useState } from 'preact/hooks'
import { memoryVersion, notesIntent, showToast } from '../app/state.ts'
import * as db from '../core/db.ts'
import type { NoteRow } from '../core/db.ts'
import { t } from '../core/i18n.ts'
import { buildGraph, limitGraph, neighborhood } from '../knowledge/graph.ts'
import type { GNode } from '../knowledge/graph.ts'
import { backlinks, norm, outlinks, restoreNote, snippet } from '../knowledge/notes.ts'
import { localDate } from '../learning/srs.ts'
import type { Topic } from '../learning/types.ts'
import { GraphView } from './Graph.tsx'
import { Icon } from './icons.tsx'
import { NoteEditor } from './NoteEditor.tsx'

const kindLabel = (k: NoteRow['kind']) => (k === 'source' ? t('kindSource') : t('kindNote'))

function NoteList({ notes, onOpen }: { notes: NoteRow[]; onOpen: (n: NoteRow) => void }) {
  const [q, setQ] = useState('')
  const shown = useMemo(() => {
    const key = norm(q)
    const found = key ? notes.filter((n) => norm(`${n.title} ${n.body}`).includes(key)) : notes
    // as notas da pessoa primeiro; os guias embutidos (fontes) depois
    return [...found.filter((n) => n.trust === 'user'), ...found.filter((n) => n.trust !== 'user')]
  }, [notes, q])
  return (
    <>
      <div class="n-tools">
        <input class="n-search" type="search" value={q} placeholder={t('notesSearch')} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      </div>
      <div class="scroll pad-x">
        {shown.map((n) => (
          <button key={n.id} class="n-row" onClick={() => onOpen(n)}>
            <b>{n.title}{n.kind === 'source' ? <span class="kind">{kindLabel(n.kind)}</span> : null}</b>
            {n.body.trim() ? <p>{snippet(n.body)}</p> : null}
          </button>
        ))}
        {!shown.length ? <p class="muted empty-note">{notes.length ? t('notesNoMatch') : t('notesEmpty')}</p> : null}
      </div>
    </>
  )
}

function Panel({ node, notes, topics, local, onToggleLocal, onOpen }: {
  node: GNode; notes: NoteRow[]; topics: Topic[]; local: boolean; onToggleLocal: () => void; onOpen: (n: NoteRow) => void
}) {
  const note = node.kind === 'topic' ? undefined : notes.find((n) => n.id === node.ref)
  const topic = node.kind === 'topic' ? topics.find((x) => x.id === node.ref) : undefined
  const links = note ? outlinks(notes, note).length + backlinks(notes, note).length : node.degree
  const meta = topic
    ? `${t('kindTopic')} · ${node.hot ? t('graphNeedsReview') : t('graphRecall', { n: Math.round((node.recall ?? 0) * 100) })}`
    : `${note ? kindLabel(note.kind) : ''} · ${t('graphLinks', { n: links })}`
  return (
    <div class="g-panel">
      <div class="tbody grow">
        <b>{node.label}</b>
        <span class="small muted">{meta}</span>
      </div>
      <button class="ghost" onClick={onToggleLocal}>{local ? t('graphAll') : t('graphNearby')}</button>
      {note ? <button class="primary" onClick={() => onOpen(note)}>{t('graphOpen')}</button> : null}
    </div>
  )
}

function MapTab({ notes, topics, onOpen }: { notes: NoteRow[]; topics: Topic[]; onOpen: (n: NoteRow) => void }) {
  const [selected, setSelected] = useState<string | null>(null)
  const [local, setLocal] = useState(false)
  const full = useMemo(() => buildGraph(notes, topics, localDate()), [notes, topics])
  const shown = useMemo(() => (local && selected ? neighborhood(full, selected, 2) : limitGraph(full, 300)), [full, local, selected])
  const node = selected ? full.nodes.find((n) => n.id === selected) : undefined
  if (!full.nodes.length) return <p class="muted empty-note">{t('graphEmpty')}</p>
  return (
    <>
      <GraphView graph={shown} selected={selected} onSelect={(id) => { setSelected(id); if (!id) setLocal(false) }} />
      {node ? <Panel node={node} notes={notes} topics={topics} local={local} onToggleLocal={() => setLocal((v) => !v)} onOpen={onOpen} /> : null}
    </>
  )
}

export function NotesView() {
  const [notes, setNotes] = useState<NoteRow[]>([])
  const [topics, setTopics] = useState<Topic[]>([])
  const [mode, setMode] = useState<'list' | 'map'>('list')
  const [editing, setEditing] = useState<{ note: NoteRow | null } | null>(null)

  const refresh = async () => {
    const [n, tp] = await Promise.all([db.allNotes(), db.allTopics()])
    setNotes(n)
    setTopics(tp)
  }
  useEffect(() => { void refresh() }, [memoryVersion.value])

  // o botao + da barra inferior pede uma nota nova
  useEffect(() => {
    if (notesIntent.value === 'new') {
      notesIntent.value = null
      setEditing({ note: null })
    }
  }, [notesIntent.value])

  const open = (note: NoteRow | null) => setEditing({ note })
  const closeEditor = () => {
    setEditing(null)
    void refresh()
  }
  const deleted = (copy: NoteRow) =>
    showToast(t('noteDeleted'), { label: t('undo'), run: () => void restoreNote(copy).then(refresh) })

  if (editing) {
    return (
      <NoteEditor key={editing.note?.id ?? 'new'} initial={editing.note} notes={notes} topics={topics} onClose={closeEditor} onOpen={(n) => { void refresh(); open(n) }} onDeleted={deleted} />
    )
  }
  return (
    <section class="screen">
      <header class="top">
        <div class="seg">
          <button class={mode === 'list' ? 'on' : ''} onClick={() => setMode('list')}>{t('notesList')}</button>
          <button class={mode === 'map' ? 'on' : ''} onClick={() => setMode('map')}>{t('notesMap')}</button>
        </div>
        <div class="grow" />
        <button class="ic" aria-label={t('notesNew')} title={t('notesNew')} onClick={() => open(null)}><Icon name="plus" /></button>
      </header>
      {mode === 'list' ? <NoteList notes={notes} onOpen={open} /> : <MapTab notes={notes} topics={topics} onOpen={open} />}
    </section>
  )
}
