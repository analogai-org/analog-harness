/**
 * ModelDirectoryResolver (`ctx.modelDirectories`): the root owner of per-session
 * {@link ModelDirectory} instances. Both selection entries (the /model popup
 * and the composer model seat) resolve their session's directory through
 * this service, which is what makes the dual entry one shared state.
 *
 * Per-session storage follows the client service pattern (InputTriggerService /
 * CommandUiRuntime): a lazy service-internal map whose entry is deleted by the
 * owning scope's disposer. The host `dsh-scope` ScopedLayers registry does
 * does not belong here: it derives scope from the host carrier mechanism
 * (object-keyed), while client scopes tag contexts with branded SessionId
 * strings, and it models global+shadow named registries — this is a
 * per-session singleton with no global layer to merge.
 */
import type {} from '@deepseek-ai/dsh-client-product-analytics/client'
import { Service } from '@deepseek-ai/cordis'
import type { Context } from '@deepseek-ai/cordis'
import type { SessionBinding } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { WeakMapWithValues } from '@deepseek-ai/dsh-util-values'
import { ModelCatalogDirectory } from './catalog.ts'
import { ModelDirectory } from './directory.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    modelDirectories: ModelDirectoryResolver
  }

  interface Events {
    /**
     * A client edit committed to Chat's models or task allocations.
     * @mode emit
     */
    'session/model-catalog-invalidated'(): void
  }
}

/** Live mutable state in one holder (service methods run behind the caller-ctx tracker). */
interface LiveState {
  /** Directories keyed by Client binding, removed by their scope disposer. */
  readonly directories: WeakMapWithValues<SessionBinding, ModelDirectory>
}

/** The `ctx.modelDirectories` session model-selection service. */
export class ModelDirectoryResolver extends Service {
  static inject = ['sessions', 'remote', 'remote.session']

  private readonly live: LiveState = { directories: new WeakMapWithValues() }
  private readonly catalog: ModelCatalogDirectory

  /**
   * @param ctx - owning root context (the service registers itself as `models`).
   */
  constructor(ctx: Context) {
    super(ctx, 'modelDirectories')
    this.catalog = new ModelCatalogDirectory(ctx)
    void this.catalog.load().then(() => this.ensureChatModelEvents()).catch(() => { /* selectors expose the shared error */ })
    ctx.on('connection/reset', () => {
      this.closeChatModelEvents()
      this.catalog.resetGeneration()
      void this.catalog.load().then(() => this.ensureChatModelEvents()).catch(() => { /* selectors expose the shared error */ })
      for (const directory of this.live.directories.values) directory.resetConnected()
    })
    ctx.remote.$on('llm/adapters-updated', () => { this.refreshCatalog() })
    ctx.remote.$on('settings/document-updated', () => { this.refreshCatalog() })
    ctx.remote.$on('credentials/record-updated', () => { this.refreshCatalog() })
    ctx.remote.$on('credentials/reference-updated', () => { this.refreshCatalog() })
    ctx.on('session/model-catalog-invalidated', () => { this.refreshCatalog() })
    if (typeof window !== 'undefined') ctx.effect(() => {
      this.chatModelEventsEnabled = true
      this.ensureChatModelEvents()
      const refresh = (): void => { this.refreshCatalog() }
      window.addEventListener('focus', refresh)
      return () => {
        this.chatModelEventsEnabled = false
        this.closeChatModelEvents()
        window.removeEventListener('focus', refresh)
      }
    }, 'ui-model-selection: stream shared Chat model updates')
  }

  private chatModelEvents: EventSource | undefined
  private chatModelEventsEnabled = false

  private closeChatModelEvents(): void {
    this.chatModelEvents?.close()
    this.chatModelEvents = undefined
  }

  private refreshCatalog(): void {
    this.catalog.refresh()
    void this.catalog.load().then(() => this.ensureChatModelEvents()).catch(() => { /* selectors expose the shared error */ })
  }

  private ensureChatModelEvents(): void {
    if (typeof window === 'undefined' || !this.chatModelEventsEnabled || this.chatModelEvents !== undefined
      || this.catalog.store.getSnapshot().value?.chatMode !== true) return
    const source = new EventSource('http://127.0.0.1:8071/v1/agents/default/models/events')
    this.chatModelEvents = source
    source.addEventListener('model-state', (event: MessageEvent<string>) => {
      let value: unknown
      try {
        value = JSON.parse(event.data)
      } catch (error) {
        console.warn('ui-model-selection: ignored invalid Chat model event', error)
        return
      }
      this.catalog.applyChatModelState(value)
      window.dispatchEvent(new CustomEvent('analogai:chat-model-state', { detail: value }))
      if (value !== null && typeof value === 'object' && 'catalog_changed' in value && value.catalog_changed === true) {
        this.refreshCatalog()
      }
    })
  }

  /**
   * Resolve the per-session shared directory (lazy; the scope disposer
   * removes and disposes it). Unknown sessions fail loud.
   * @param sessionId - the owning session.
   * @returns the resident directory both entries share.
   */
  directoryFor(sessionId: SessionId): ModelDirectory {
    const { live } = this
    const sessions = this.ctx.sessions
    const actx = sessions.scope(sessionId)
    if (actx === undefined) throw new Error(`ui-model-selection: session "${String(sessionId)}" resolved no scope`)
    const binding = sessions.binding(sessionId)
    if (binding === undefined) throw new Error(`ui-model-selection: session "${String(sessionId)}" resolved no binding`)
    const existing = live.directories.get(binding)
    if (existing !== undefined) return existing
    const directory = new ModelDirectory(
      this.ctx.remote.session,
      sessionId,
      () => sessions.subagentAddress(sessionId) === undefined,
      this.catalog,
      binding.session.projections.faceOf('modelSelection'),
      () => binding.session.getSnapshot().blank,
      (name, attributes) => this.ctx.get('productAnalytics')?.track(name, attributes),
    )
    live.directories.set(binding, directory)
    actx.effect(() => () => {
      directory.dispose()
      live.directories.delete(binding)
    }, 'ui-model-selection: session directory')
    return directory
  }
}
