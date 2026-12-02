/** Paginated History and Procedures views backed by the local Chat service. */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type {
  ChatHistoryItem, ChatMemoryPage, ChatMemoryPageRequest, ChatProcedureItem, ChatProcedureVersion,
} from '@deepseek-ai/dsh-api-session-controller/types'
import type { ConvViewProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { MarkdownText } from '@deepseek-ai/dsh-client-ui-primitives'
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives'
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
type Translate = PropsLocale<'chatActivity'>['t']

function displayTime(value: string, unavailable: string): string {
  if (!value) return unavailable
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium', timeStyle: 'short',
  }).format(parsed)
}

function markdownLabels(t: Translate): MarkdownLabels {
  return {
    code: { copyLabel: t('markdown.copy'), copiedLabel: t('markdown.copied') },
    footnotes: t('markdown.footnotes'),
  }
}

/**
 * Render one paginated Chat-backed conversation view.
 * @param props - view kind, Chat page readers, and locale copy.
 * @returns Event timeline or saved procedure cards with scroll-triggered paging.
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
  const labels = useMemo(() => markdownLabels(t), [t])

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
      setItems(current => reset ? page.items : kind === 'history'
        ? mergeHistoryPages(current, page.items)
        : [...current, ...page.items])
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
    <div className={css.root} data-chat-memory-view={kind} data-conversation-composer-overlay="">
      <div
        ref={scrollRef}
        className={css.scroll}
        data-chat-memory-scroll={kind}
        onScroll={event => {
          const element = event.currentTarget
          if (element.scrollHeight - element.scrollTop - element.clientHeight < 240) void loadNext()
        }}
      >
        {kind === 'history'
          ? <div className={css.timeline}>{items.filter(isHistoryItem).map(item => (
            <HistoryCard key={`${item.kind}:${item.id}`} item={item} labels={labels} t={t} />
          ))}</div>
          : <div className={css.procedures}>{items.filter(isProcedureItem).map(item => (
            <ProcedureCard key={item.id} item={item} labels={labels} t={t} />
          ))}</div>}
        {items.length === 0 && !loading && !error && <p className={css.empty}>{emptyLabel}</p>}
        {error && (
          <div className={items.length === 0 ? css.emptyError : css.inlineError} role="alert">
            <span>{errorLabel}</span>
            <button type="button" onClick={retry}>{retryLabel}</button>
          </div>
        )}
        {loading && <LoadingCards kind={kind} label={items.length === 0 ? loadingLabel : t(`${kind}.loadingMore`)} />}
        {hasMore && !loading && !error && <div ref={sentinelRef} className={css.sentinel} aria-hidden="true" />}
      </div>
    </div>
  )
}
function isHistoryItem(item: MemoryEntry): item is ChatHistoryItem {
  return 'kind' in item
}

function isProcedureItem(item: MemoryEntry): item is ChatProcedureItem {
  return !('kind' in item)
}

function mergeHistoryPages(current: readonly MemoryEntry[], incoming: readonly MemoryEntry[]): readonly MemoryEntry[] {
  const items = [...current, ...incoming]
  const results = new Map(items.flatMap(item => isHistoryItem(item) && item.role === 'tool' && item.toolCallId !== undefined
    ? [[item.toolCallId, item.content] as const]
    : []))
  return items.map(item => {
    if (!isHistoryItem(item) || item.toolCalls.length === 0) return item
    return {
      ...item,
      toolCalls: item.toolCalls.map(call => {
        const result = results.get(call.id)
        return result === undefined ? call : { ...call, result }
      }),
    }
  })
}

function LoadingCards({ kind, label }: { kind: 'history' | 'procedures'; label: string }) {
  return (
    <div className={kind === 'history' ? css.timeline : css.procedures} role="status" aria-label={label}>
      {[0, 1, 2].map(index => (
        <div key={index} className={kind === 'history' ? css.historySkeleton : css.procedureSkeleton} aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      ))}
    </div>
  )
}

function HistoryCard({
  item, labels, t,
}: { item: ChatHistoryItem; labels: MarkdownLabels; t: Translate }) {
  if (item.kind === 'turn' && item.role === 'tool') return null
  const roleLabel = item.role === 'user' ? t('history.role.user')
    : item.role === 'assistant' ? t('history.role.assistant')
      : item.role === 'system' ? t('history.role.system') : t('history.kind.turn')
  const heading = item.trigger || (item.kind === 'turn' ? roleLabel : t(`history.kind.${item.kind}`))
  return (
    <article className={css.timelineItem} data-history-kind={item.kind} data-history-role={item.role}>
      <span className={css.timelineDot} aria-hidden="true" />
      <section className={css.historyCard}>
        <header className={css.cardHeader}>
          <div className={css.headingGroup}>
            <span className={css.eventHeading}>{heading}</span>
            {item.model && <span className={css.model}>{item.model}</span>}
          </div>
          <time className={css.time}>{displayTime(item.timestamp, t('timestamp.unavailable'))}</time>
        </header>
        <HistoryContent item={item} labels={labels} t={t} />
      </section>
    </article>
  )
}

function HistoryContent({ item, labels, t }: { item: ChatHistoryItem; labels: MarkdownLabels; t: Translate }) {
  switch (item.kind) {
    case 'turn':
      return (
        <div className={css.turnContent}>
          {item.content && <MarkdownText text={item.content} labels={labels} variant="compact" />}
          {item.toolCalls.map(call => (
            <details key={call.id} className={css.toolCall}>
              <summary>{t('history.toolCall', { name: call.name })}</summary>
              <div className={css.toolPayload}>
                <strong>{t('history.arguments')}</strong>
                <pre>{call.arguments || '{}'}</pre>
                {call.result !== undefined && <>
                  <strong>{t('history.result')}</strong>
                  <pre>{call.result}</pre>
                </>}
              </div>
            </details>
          ))}
        </div>
      )
    case 'cognition':
      return (
        <div className={css.inset}>
          <div className={css.metadataRow}>
            <span className={css.kindBadge}>{t(`history.kind.${item.kind}`)} · {item.title}</span>
            {item.status && <span className={css.metadata}>{t('history.status', { status: item.status })}</span>}
            <span className={css.metadata}>{t('history.validity', { percent: Math.round((item.validity ?? 1) * 100) })}</span>
          </div>
          {item.content && <p className={css.eventContent}>{item.content}</p>}
        </div>
      )
    case 'procedure':
      return (
        <div className={css.inset}>
          <div className={css.procedureTitle}><span className={css.procedureBadge}>{t('history.procedure')}</span><strong>{item.title || t('procedures.untitled')}</strong></div>
          {item.content && <p className={css.eventContent}>{item.content}</p>}
          {(item.steps.length > 0 || item.triggerConditions.length > 0) && (
            <details className={css.procedureDetails}>
              <summary>{t('history.procedureDetails')}</summary>
              <ProcedureSections
                steps={item.steps}
                triggerConditions={item.triggerConditions}
                pitfalls={[]}
                guardrails={[]}
                content=""
                labels={labels}
                t={t}
              />
            </details>
          )}
        </div>
      )
    case 'deduction':
      return (
        <div className={css.inset}>
          <div className={css.metadataRow}><span className={css.kindBadge}>{t('history.kind.deduction')}</span>{item.title && <span className={css.metadata}>{item.title}</span>}</div>
          <PremiseList title={t('history.majorPremises')} items={item.majorPremises} />
          <PremiseList title={t('history.minorPremises')} items={item.minorPremises} />
          {item.content && item.majorPremises.length === 0 && item.minorPremises.length === 0
            && <p className={css.eventContent}>{item.content}</p>}
        </div>
      )
    case 'event':
      return <p className={css.eventContent}>{item.content}</p>
    default:
      return null
  }
}

function PremiseList({ title, items }: { title: string; items: readonly string[] }) {
  if (items.length === 0) return null
  return <div className={css.premiseList}><strong>{title}</strong><ul>{items.map((value, index) => <li key={`${index}:${value}`}>{value}</li>)}</ul></div>
}

function ProcedureCard({
  item, labels, t,
}: { item: ChatProcedureItem; labels: MarkdownLabels; t: Translate }) {
  const [showRevisions, setShowRevisions] = useState(false)
  const revisionsId = useId()
  return (
    <article className={css.procedureCard}>
      <header className={css.procedureHeader}>
        <div className={css.procedureNameGroup}>
          <span className={css.version}>{t('procedures.version', { version: item.version })}</span>
          <strong className={css.procedureName}>{item.name}</strong>
          {item.activationState === 'pending' && <span className={css.pendingState}>{t('procedures.pendingActivation', {
            count: String(item.candidateObservations), threshold: String(item.activationThreshold),
          })}</span>}
          {item.versionHistory.length > 0 && <button type="button" className={css.revisions}
            aria-expanded={showRevisions} aria-controls={revisionsId}
            onClick={() => { setShowRevisions(value => !value) }}>
            {t('procedures.revisions', { count: item.versionHistory.length })}
          </button>}
        </div>
        <div className={css.procedureMeta}>
          <span className={css.usage}>{t('procedures.usage', { count: item.usageCount })}</span>
          <time className={css.time}>{displayTime(item.timestamp, t('timestamp.unavailable'))}</time>
        </div>
      </header>
      <p className={css.description}>{item.description || t('procedures.noDescription')}</p>
      {item.versionHistory.length > 0 && (
        <div id={revisionsId} className={css.archivedVersions} hidden={!showRevisions}>
          <h4>{t('procedures.archivedVersions')}</h4>
          {item.versionHistory.map(version => (
            <details key={`${version.version}:${version.timestamp}`} className={css.versionDetails}>
              <summary>{t('procedures.version', { version: version.version })} · {version.name} · {displayTime(version.timestamp, t('timestamp.unavailable'))}</summary>
              <VersionContent version={version} labels={labels} t={t} />
            </details>
          ))}
        </div>
      )}
      <details className={css.procedureDetails}>
        <summary>{t('procedures.details')}</summary>
        {item.description && <p className={css.fullDescription}>{item.description}</p>}
        <ProcedureSections
          steps={item.steps}
          triggerConditions={item.triggerConditions}
          pitfalls={item.pitfalls}
          guardrails={item.guardrails}
          content={item.content}
          labels={labels}
          t={t}
        />
      </details>
    </article>
  )
}

function ProcedureSections({
  steps, triggerConditions, pitfalls, guardrails, content, labels, t,
}: {
  steps: readonly string[]
  triggerConditions: readonly string[]
  pitfalls: readonly string[]
  guardrails: readonly string[]
  content: string
  labels: MarkdownLabels
  t: Translate
}) {
  return (
    <div className={css.procedureSections}>
      <StringList title={t('procedures.triggerConditions')} items={triggerConditions} />
      <StringList title={t('procedures.steps')} items={steps} ordered />
      <StringList title={t('procedures.pitfalls')} items={pitfalls} />
      <StringList title={t('procedures.guardrails')} items={guardrails} />
      {content && <div className={css.procedureBody}><h4>{t('procedures.content')}</h4><MarkdownText text={content} labels={labels} variant="compact" /></div>}
    </div>
  )
}

function VersionContent({ version, labels, t }: { version: ChatProcedureVersion; labels: MarkdownLabels; t: Translate }) {
  return (
    <div className={css.versionContent}>
      {version.description && <p className={css.description}>{version.description}</p>}
      <ProcedureSections
        steps={version.steps}
        triggerConditions={version.triggerConditions}
        pitfalls={version.pitfalls}
        guardrails={version.guardrails}
        content={version.content}
        labels={labels}
        t={t}
      />
    </div>
  )
}

function StringList({ title, items, ordered = false }: { title: string; items: readonly string[]; ordered?: boolean }) {
  if (items.length === 0) return null
  const List = ordered ? 'ol' : 'ul'
  return (
    <section className={css.detailSection}>
      <h4>{title}</h4>
      <List>{items.map((item, index) => <li key={`${index}:${item}`}>{item}</li>)}</List>
    </section>
  )
}
