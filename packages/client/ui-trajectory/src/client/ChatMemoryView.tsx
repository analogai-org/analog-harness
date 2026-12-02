/** Paginated view over the local Chat service's History or Procedures. */

import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  ChatHistoryItem, ChatMemoryPage, ChatMemoryPageRequest, ChatProcedureItem,
} from '@deepseek-ai/dsh-api-session-controller/types'
import type { ConvViewProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import css from './ChatMemoryView.module.css'

const PAGE_SIZE = 50

/** Chat page readers injected by the conversation view owner. */
export interface ChatMemoryViewInjected {
  /** Read one Chat history page. */
  readHistory: (request: ChatMemoryPageRequest) => Promise<ChatMemoryPage<ChatHistoryItem>>
  /** Read one Chat procedures page. */
  readProcedures: (request: ChatMemoryPageRequest) => Promise<ChatMemoryPage<ChatProcedureItem>>
}

type MemoryEntry = ChatHistoryItem | ChatProcedureItem

function displayTime(value: string, unavailable: string): string {
  if (!value) return unavailable
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium', timeStyle: 'short',
  }).format(parsed)
}

/**
 * Render one paginated Chat-backed conversation view.
 * @param props - view kind, Chat page readers, and locale copy.
 * @returns History events or saved procedures with scroll-triggered paging.
 */
export function ChatMemoryView({
  kind, readHistory, readProcedures, t,
}: ConvViewProps & ChatMemoryViewInjected & PropsLocale<'chatActivity'> & { kind: 'history' | 'procedures' }) {
  const [items, setItems] = useState<readonly MemoryEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [error, setError] = useState(false)
  const offset = useRef(0)
  const hasMoreRef = useRef(true)
  const loadingRef = useRef(false)
  const generation = useRef(0)
  const fetchHistory = useRef(readHistory)
  const fetchProcedures = useRef(readProcedures)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const sentinelRef = useRef<HTMLDivElement | null>(null)

  fetchHistory.current = readHistory
  fetchProcedures.current = readProcedures

  const loadNext = useCallback(async (reset = false): Promise<void> => {
    if (loadingRef.current || (!reset && !hasMoreRef.current)) return
    loadingRef.current = true
    setLoading(true)
    setError(false)
    const currentGeneration = generation.current
    const pageOffset = reset ? 0 : offset.current
    try {
      const page = kind === 'history'
        ? await fetchHistory.current({ limit: PAGE_SIZE, offset: pageOffset })
        : await fetchProcedures.current({ limit: PAGE_SIZE, offset: pageOffset })
      if (generation.current !== currentGeneration) return
      setItems(current => reset ? page.items : [...current, ...page.items])
      offset.current = page.nextOffset
      hasMoreRef.current = page.hasMore
      setHasMore(page.hasMore)
    } catch {
      if (generation.current === currentGeneration) setError(true)
    } finally {
      if (generation.current === currentGeneration) {
        loadingRef.current = false
        setLoading(false)
      }
    }
  }, [kind])

  useEffect(() => {
    generation.current += 1
    loadingRef.current = false
    hasMoreRef.current = true
    offset.current = 0
    setItems([])
    setHasMore(true)
    setError(false)
    setLoading(false)
    void loadNext(true)
    return () => { generation.current += 1 }
  }, [kind, loadNext])

  useEffect(() => {
    const root = scrollRef.current
    const target = sentinelRef.current
    if (root === null || target === null || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) void loadNext()
    }, { root, rootMargin: '240px 0px' })
    observer.observe(target)
    return () => { observer.disconnect() }
  }, [items.length, loading, hasMore, loadNext])

  const retry = (): void => {
    if (items.length === 0) {
      offset.current = 0
      hasMoreRef.current = true
      void loadNext(true)
    } else {
      void loadNext()
    }
  }

  const loadingLabel = kind === 'history' ? t('history.loading') : t('procedures.loading')
  const errorLabel = kind === 'history' ? t('history.error') : t('procedures.error')
  const emptyLabel = kind === 'history' ? t('history.empty') : t('procedures.empty')
  const retryLabel = kind === 'history' ? t('history.retry') : t('procedures.retry')

  return (
    <div className={css.root}>
      <div
        ref={scrollRef}
        className={css.scroll}
        onScroll={event => {
          const element = event.currentTarget
          if (element.scrollHeight - element.scrollTop - element.clientHeight < 240) void loadNext()
        }}
      >
        {items.map(item => 'kind' in item
          ? <HistoryCard key={`${item.kind}:${item.id}`} item={item} t={t} />
          : <ProcedureCard key={item.id} item={item} t={t} />)}
        {items.length === 0 && !loading && !error && <p className={css.status}>{emptyLabel}</p>}
        {error && (
          <div className={css.error} role="alert">
            <span>{errorLabel}</span>
            <button type="button" onClick={retry}>{retryLabel}</button>
          </div>
        )}
        {loading && <p className={css.status} role="status">{items.length === 0 ? loadingLabel : t(`${kind}.loadingMore`)}</p>}
        {hasMore && !loading && !error && <div ref={sentinelRef} className={css.sentinel} aria-hidden="true" />}
      </div>
    </div>
  )
}

function HistoryCard({ item, t }: { item: ChatHistoryItem; t: PropsLocale<'chatActivity'>['t'] }) {
  return (
    <article className={css.card}>
      <header className={css.cardHeader}>
        <span className={css.kind}>{t(`history.kind.${item.kind}`)}</span>
        {item.title && <strong className={css.title}>{item.title}</strong>}
        <time className={css.time}>{displayTime(item.timestamp, t('timestamp.unavailable'))}</time>
      </header>
      {item.content && <p className={css.content}>{item.content}</p>}
    </article>
  )
}

function ProcedureCard({ item, t }: { item: ChatProcedureItem; t: PropsLocale<'chatActivity'>['t'] }) {
  return (
    <article className={css.card}>
      <header className={css.cardHeader}>
        <strong className={css.title}>{item.name}</strong>
        <time className={css.time}>{displayTime(item.timestamp, t('timestamp.unavailable'))}</time>
      </header>
      {item.description && <p className={css.content}>{item.description}</p>}
      {item.steps.length > 0 && (
        <details className={css.details}>
          <summary>{t('procedures.steps')} · {item.steps.length}</summary>
          <ol>{item.steps.map((step, index) => <li key={`${index}:${step}`}>{step}</li>)}</ol>
        </details>
      )}
      {item.content && <details className={css.details}><summary>{t('procedures.content')}</summary><p>{item.content}</p></details>}
      <div className={css.usage}>{t('procedures.usage', { count: item.usageCount })}</div>
    </article>
  )
}
