/** Available model catalog shared by every Session selector, including Chat's live main selection. */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ModelCatalog, ModelSelection, ModelProviderGroup } from '@deepseek-ai/dsh-api-remotes/client'
import type { ChatModelRoute } from '@deepseek-ai/dsh-api-session-controller/types'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'

/** Observable lifecycle of the shared model catalog. */
export interface ModelCatalogState {
  value: ModelCatalog | null
  status: 'idle' | 'loading' | 'ready' | 'error'
  error: string | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function record(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? value : undefined
}

/** Map Chat's internal route row ID to the provider's model name. */
function route(value: unknown): ChatModelRoute | null | undefined {
  if (value === null) return null
  const item = record(value)
  if (item === undefined || typeof item.id !== 'string' || typeof item.name !== 'string'
    || typeof item.provider_id !== 'string') return undefined
  return {
    provider: item.provider_id,
    model: item.name,
    name: item.name,
    ...(typeof item.parameter_size_b === 'number' ? { parameterSizeB: item.parameter_size_b } : {}),
  }
}

/** Read provider model names from a Chat catalog event for one role. */
function availableRoutes(
  value: unknown,
  role: 'operational' | 'fast' | 'reasoning',
): ChatModelRoute[] | undefined {
  if (!Array.isArray(value)) return undefined
  return value.flatMap((entry): ChatModelRoute[] => {
    const model = record(entry)
    if (model === undefined || typeof model.id !== 'string' || typeof model.provider_id !== 'string'
      || !Array.isArray(model.roles) || !model.roles.includes(role)) return []
    return [{
      provider: model.provider_id,
      model: model.id,
      name: model.id,
      ...(typeof model.parameter_size_b === 'number' ? { parameterSizeB: model.parameter_size_b } : {}),
    }]
  })
}

function intelligenceLevel(value: unknown): 'fastest' | 'balanced' | 'smartest' | 'custom' | undefined {
  return value === 'fastest' || value === 'balanced' || value === 'smartest' || value === 'custom'
    ? value
    : undefined
}

/** Coalesces catalog reads and applies live Chat route updates within the current Host generation. */
export class ModelCatalogDirectory {
  /** Current shared catalog value and load lifecycle. */
  readonly store: SnapshotStore<ModelCatalogState> = createSnapshotStore({
    value: null,
    status: 'idle',
    error: null,
  })

  private readonly reasoning = new Map<string, ModelProviderGroup['models'][number]['reasoning']>()
  private latestChatModelState: Record<string, unknown> | undefined

  /**
   * Read the last advertised reasoning metadata, including unavailable models.
   * @param selection - provider and model whose effort is displayed.
   * @returns reasoning metadata observed during this Host generation.
   */
  reasoningFor(selection: ModelSelection): ModelProviderGroup['models'][number]['reasoning'] {
    return this.reasoning.get(JSON.stringify([selection.provider, selection.model]))
  }

  /** Keep and apply the latest authoritative Chat route snapshot delivered over SSE.
   * @param value - the decoded Chat model-state event payload.
   */
  applyChatModelState(value: unknown): void {
    const event = record(value)
    const status = record(event?.routing_status)
    const selected = record(event?.selected_models)
    const policy = record(event?.routing_policy)
    if (event === undefined || status === undefined || selected === undefined || policy === undefined) return
    this.latestChatModelState = event
    const state = this.store.getSnapshot()
    const catalog = state.value
    if (catalog?.chatMode !== true || catalog.chatRoutes === undefined) return
    const currentOperational = route(status.operational)
    const currentTactical = route(status.fast)
    const currentStrategist = route(status.reasoning)
    const selectedOperational = route(selected.operational)
    const selectedTactical = route(selected.tactical)
    const selectedStrategist = route(selected.strategist)
    const available = 'available_models' in event ? event.available_models : undefined
    const operationalOptions = availableRoutes(available, 'operational')
    const tacticalOptions = availableRoutes(available, 'fast')
    const strategistOptions = availableRoutes(available, 'reasoning')
    const previous = catalog.chatRoutes
    const level = intelligenceLevel(policy.intelligence_level)
    const activeLevel = intelligenceLevel(event.active_intelligence_level)
    const selectedOperationalValue = selectedOperational === undefined ? previous.selectedOperational : selectedOperational
    const currentOperationalValue = currentOperational === undefined ? previous.currentOperational : currentOperational
    const autoCycleModels = typeof policy.auto_cycle_models === 'boolean' ? policy.auto_cycle_models : previous.autoCycleModels
    const intelligence = level ?? previous.intelligenceLevel
    const autoIntelligence = typeof policy.auto_intelligence === 'boolean' ? policy.auto_intelligence : previous.autoIntelligence
    const activeIntelligence = activeLevel ?? previous.activeIntelligenceLevel
    this.store.set({
      ...state,
      value: {
        ...catalog,
        chatRoutes: {
          ...previous,
          ...(operationalOptions === undefined ? {} : { operational: operationalOptions }),
          ...(tacticalOptions === undefined ? {} : { tactical: tacticalOptions }),
          ...(strategistOptions === undefined ? {} : { strategist: strategistOptions }),
          ...(selectedOperationalValue === undefined ? {} : { selectedOperational: selectedOperationalValue }),
          selectedTactical: selectedTactical === undefined ? previous.selectedTactical : selectedTactical,
          selectedStrategist: selectedStrategist === undefined ? previous.selectedStrategist : selectedStrategist,
          ...(currentOperationalValue === undefined ? {} : { currentOperational: currentOperationalValue }),
          currentTactical: currentTactical === undefined ? previous.currentTactical : currentTactical,
          currentStrategist: currentStrategist === undefined ? previous.currentStrategist : currentStrategist,
          lastServedTactical: route(record(status.fast)?.last_served) ?? null,
          lastServedStrategist: route(record(status.reasoning)?.last_served) ?? null,
          ...(autoCycleModels === undefined ? {} : { autoCycleModels }),
          ...(intelligence === undefined ? {} : { intelligenceLevel: intelligence }),
          ...(autoIntelligence === undefined ? {} : { autoIntelligence }),
          ...(activeIntelligence === undefined ? {} : { activeIntelligenceLevel: activeIntelligence }),
        },
      },
    })
  }

  private generation = 0
  private inflight: Promise<ModelCatalog> | undefined

  /**
   * @param ctx - the providing plugin's context, whose `remote.session`
   * namespace carries the Host-generation catalog.
   */
  constructor(private readonly ctx: ClientContext) {}

  /**
   * Return the current generation's catalog, sharing its one in-flight load.
   * @param refresh - refetch the catalog even if this Host generation already loaded it.
   * @returns the loaded global catalog.
   */
  load(refresh = false): Promise<ModelCatalog> {
    const state = this.store.getSnapshot()
    if (state.status === 'ready' && state.value !== null && !refresh) return Promise.resolve(state.value)
    if (this.inflight !== undefined) return this.inflight
    const generation = this.generation
    this.store.update((draft) => {
      draft.status = 'loading'
      draft.error = null
    })
    const operation = this.ctx.remote.session.modelCatalog().then((response) => {
      if (!response.ok) {
        throw new Error(`${response.error.code}: ${response.error.message}`)
      }
      if (generation === this.generation) {
        for (const group of response.value.groups) {
          for (const model of group.models) {
            this.reasoning.set(JSON.stringify([group.id, model.id]), model.reasoning)
          }
        }
        this.store.set({ value: response.value, status: 'ready', error: null })
        if (response.value.chatMode === true && this.latestChatModelState !== undefined) {
          this.applyChatModelState(this.latestChatModelState)
        }
      }
      return response.value
    }).catch((error: unknown) => {
      if (generation === this.generation) {
        this.store.update((draft) => {
          draft.status = 'error'
          draft.error = error instanceof Error ? error.message : String(error)
        })
      }
      throw error
    }).finally(() => {
      if (generation === this.generation && this.inflight === operation) this.inflight = undefined
    })
    this.inflight = operation
    return operation
  }

  /**
   * Invalidate the loaded catalog; the next explicit menu read reloads it.
   * @param clear - whether values from the previous Host generation must be hidden.
   */
  private invalidate(clear = false): void {
    this.generation += 1
    this.inflight = undefined
    const value = clear ? null : this.store.getSnapshot().value
    this.store.set({ value, status: 'idle', error: null })
  }

  /** Invalidate and reload the catalog after a Host-side model input changes. */
  refresh(): void {
    this.invalidate()
    void this.load().catch(() => { /* the selector exposes the shared error */ })
  }

  /** Clear Host-specific values and load the replacement Host generation. */
  resetGeneration(): void {
    this.reasoning.clear()
    this.latestChatModelState = undefined
    this.invalidate(true)
    void this.load().catch(() => { /* the selector exposes the shared error */ })
  }
}
