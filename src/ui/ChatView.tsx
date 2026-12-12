import { useEffect, useRef, useState } from 'preact/hooks'
import {
  activeChat, chats, historyOpen, keyReady, messages, newChat, openChat, removeChat, running, send, stop, streaming, tab,
} from '../app/state.ts'
import type { StoredMessage } from '../core/db.ts'
import { t } from '../core/i18n.ts'
import { langByCode } from '../core/langs.ts'
import { settings } from '../core/settings.ts'
import { overview } from '../learning/service.ts'
import { SttError, listenOnce, sttAvailable, stopListening } from '../voice/stt.ts'
import { LearnCard } from './Cards.tsx'
import { Icon } from './icons.tsx'
import { md } from './md.ts'

function Bubble({ m }: { m: StoredMessage }) {
  if (m.role === 'tool') return <ToolRow m={m} />
  if (m.role === 'notice') return <div class={`notice ${m.level ?? 'info'}`}><Icon name="alert" size={16} />{m.content}</div>
  if (m.role === 'user') return m.meta?.hidden ? null : <div class="msg user"><div class="bubble">{m.content}</div></div>
  if (!m.content.trim()) return null
  return <div class="msg bot"><div class="bubble md" dangerouslySetInnerHTML={{ __html: md(m.content) }} /></div>
}

/** Resultado de ferramenta: cartao interativo (exercicios) ou uma linha discreta (memoria atualizada). */
function ToolRow({ m }: { m: StoredMessage }) {
  const art = m.meta?.artifact as Record<string, unknown> | undefined
  if (art?.type === 'learn' && !m.isError) return <div class="msg card"><LearnCard art={art} /></div>
  if (m.isError) return null // erros de ferramenta sao conversa entre o app e o modelo; ele corrige sozinho
  if (m.name === 'search_knowledge' || m.name === 'read_note') {
    const titles = ((m.meta?.sources as { title: string }[] | undefined) ?? []).map((s) => s.title)
    return titles.length ? <div class="chip"><Icon name="book" size={14} />{t('consulted', { titles: titles.join(', ') })}</div> : null
  }
  if (m.name === 'save_note') {
    const note = m.meta?.note as { title: string } | undefined
    return note ? <div class="chip"><Icon name="note" size={14} />{t('noteSaved', { title: note.title })}</div> : null
  }
  if (m.name === 'learn_record' || m.name === 'learn_profile' || m.name === 'learn_resolve') {
    return <div class="chip"><Icon name="check" size={14} />{t('memoryUpdated')}</div>
  }
  return null
}

function Suggestions() {
  const [due, setDue] = useState(0)
  useEffect(() => {
    void overview().then((o) => setDue(o.due.length))
  }, [])
  const items: [string, string][] = [
    [t('sugAssess'), t('promptAssess')],
    ...(due ? ([[`${t('sugReview')} (${due})`, t('promptReview')]] as [string, string][]) : []),
    [t('sugConversation'), t('promptConversation')],
    [t('sugDictation'), t('promptDictation')],
    [t('sugPronunciation'), t('promptPronunciation')],
  ]
  return (
    <div class="sugs">
      {items.map(([label, prompt]) => <button key={label} class="sug" onClick={() => void send(prompt)}>{label}</button>)}
    </div>
  )
}

function Empty() {
  return (
    <div class="empty">
      <div class="logo big" />
      <h2>{t('emptyTitle')}</h2>
      <p>{t('emptySub')}</p>
      {!keyReady.value ? (
        <div class="notice-card">
          <b>{t('noKeyTitle')}</b>
          <span>{t('noKeyBody')}</span>
          <button class="primary" onClick={() => (tab.value = 'settings')}>{t('noKeyButton')}</button>
        </div>
      ) : <Suggestions />}
    </div>
  )
}

function Composer() {
  const [text, setText] = useState('')
  const [listening, setListening] = useState(false)
  const [canListen, setCanListen] = useState(false)
  const ta = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    void sttAvailable().then(setCanListen)
  }, [])
  const fit = () => {
    const el = ta.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 140) + 'px'
  }
  const go = () => {
    if (running.value) return stop()
    const v = text.trim()
    if (!v) return
    setText('')
    requestAnimationFrame(fit)
    void send(v)
  }
  const talk = async () => {
    if (listening) return void stopListening()
    setListening(true)
    try {
      const h = await listenOnce(langByCode(settings.value.native).locale)
      setText((x) => (x ? x + ' ' : '') + h.text)
      requestAnimationFrame(fit)
    } catch (e) {
      if (!(e instanceof SttError && e.code === 'nospeech')) console.warn(e)
    }
    setListening(false)
  }
  return (
    <div class="composer">
      <div class="cbox">
        <textarea
          ref={ta} rows={1} value={text} placeholder={listening ? t('listening') : t('placeholder')} aria-label={t('placeholder')} enterkeyhint="send"
          onInput={(e) => { setText((e.currentTarget as HTMLTextAreaElement).value); fit() }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); go() } }}
        />
        {canListen ? (
          <button class={`ic ${listening ? 'rec' : ''}`} aria-label={t('voiceInput')} onClick={() => void talk()}><Icon name="mic" size={20} /></button>
        ) : null}
        <button class="sendbtn" aria-label={running.value ? t('stop') : t('send')} disabled={!running.value && !text.trim()} onClick={go}>
          <Icon name={running.value ? 'stop' : 'send'} size={20} filled={running.value} />
        </button>
      </div>
    </div>
  )
}

function History() {
  if (!historyOpen.value) return null
  return (
    <div class="sheet-wrap" onClick={() => (historyOpen.value = false)}>
      <div class="sheet" role="dialog" aria-label={t('history')} onClick={(e) => e.stopPropagation()}>
        <div class="sheet-head"><b>{t('history')}</b><button class="ic" aria-label="close" onClick={() => (historyOpen.value = false)}><Icon name="x" /></button></div>
        <button class="primary full" onClick={() => void newChat()}><Icon name="plus" size={18} />{t('newChat')}</button>
        <div class="chat-list">
          {chats.value.length === 0 ? <p class="muted pad">{t('noChats')}</p> : null}
          {chats.value.map((c) => (
            <div key={c.id} class={`chat-item ${c.id === activeChat.value ? 'on' : ''}`}>
              <button class="chat-open" onClick={() => void openChat(c.id)}>
                <span class="ct">{c.title || '…'}</span>
                <span class="cd">{new Date(c.updated).toLocaleDateString(settings.value.uiLang, { day: '2-digit', month: 'short' })}</span>
              </button>
              <button class="ic danger" aria-label={t('deleteChat')} onClick={() => void removeChat(c.id)}><Icon name="trash" size={18} /></button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function ChatView() {
  const list = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const rows = messages.value
  const live = streaming.value
  useEffect(() => {
    const el = list.current
    const last = rows[rows.length - 1]
    if (last?.role === 'user' && !last.meta?.hidden) stick.current = true // acabou de enviar: sempre desce
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [rows.length, live, running.value, activeChat.value])
  useEffect(() => {
    stick.current = true // trocar de conversa abre no fim
  }, [activeChat.value])
  // cartoes e imagens crescem depois de aparecer: enquanto a pessoa nao rolar para cima, a lista continua colada no fim
  const inner = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = list.current
    if (!el || !inner.current || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => {
      if (stick.current) el.scrollTop = el.scrollHeight
    })
    ro.observe(inner.current)
    return () => ro.disconnect()
  }, [])
  // so a rolagem feita pela pessoa decide se a lista continua colada no fim (o navegador tambem rola sozinho quando o conteudo cresce)
  const userAt = useRef(0)
  const touch = () => {
    userAt.current = performance.now()
  }
  const onScroll = () => {
    const el = list.current
    if (el && performance.now() - userAt.current < 1500) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120
  }
  const empty = rows.filter((m) => !(m.role === 'user' && m.meta?.hidden)).length === 0 && !live && !running.value
  return (
    <section class="screen chat">
      <header class="top">
        <button class="ic" aria-label={t('history')} onClick={() => (historyOpen.value = true)}><Icon name="history" /></button>
        <div class="title" role="img" aria-label={settings.value.assistantName}><span class="logo mid" /></div>
        <button class="ic" aria-label={t('newChat')} onClick={() => void newChat()}><Icon name="plus" /></button>
      </header>
      <div class="messages" ref={list} onScroll={onScroll} onWheel={touch} onTouchStart={touch} onTouchMove={touch} onTouchEnd={touch} onPointerDown={touch} onKeyDown={touch}>
        <div class="mi" ref={inner}>
          {empty ? <Empty /> : rows.map((m) => <Bubble key={m.id} m={m} />)}
          {live ? <div class="msg bot"><div class="bubble md" dangerouslySetInnerHTML={{ __html: md(live) }} /></div> : null}
          {running.value && !live ? <div class="msg bot"><div class="bubble typing" aria-label={t('thinking')}><i /><i /><i /></div></div> : null}
        </div>
      </div>
      <Composer />
      <History />
    </section>
  )
}
