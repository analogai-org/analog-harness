/** Read and update the local Chat service's main model through its task allocations. */
import type {
  ChatModelRoute, ChatModelRouteSelection, ChatModelRoutes, ChatModelUsageMode, ModelSelection,
} from './types.ts'

interface ChatModel {
  id: string
  provider: string
  providerId: string
  type: 'operational' | 'reasoning' | 'fast'
  roles: readonly ('operational' | 'reasoning' | 'fast')[]
  parameterSizeB?: number
  freeOnly: boolean
}

/** Synthetic provider id used by the composer for Chat routing choices. */
export const CHAT_ROUTING_PROVIDER = 'chat-routing'

/** Harness adapter that forwards model requests to the local Chat service. */
const CHAT_TRANSPORT_PROVIDER = 'deepseek-official'

const CHAT_ROUTING_MODEL_TYPES = {
  operational: 'operational',
  tactical: 'fast',
  strategist: 'reasoning',
} as const

type ChatRoutingModel = keyof typeof CHAT_ROUTING_MODEL_TYPES

interface ChatModels {
  origin: string
  models: ChatModel[]
  /** The two user-facing routing choices exposed by the composer. */
  active: ModelSelection
  /** The concrete provider/model route used by the Agent runtime. */
  activeRoute: ModelSelection
  routes: Partial<Record<'operational' | 'fast' | 'reasoning', ModelSelection>>
  chatRoutes: ChatModelRoutes
  autoCycleModels: boolean
  intelligenceLevel: 'fastest' | 'balanced' | 'smartest' | 'custom'
  autoIntelligence: boolean
  usageMode: ChatModelUsageMode
}

function routingSelection(type: 'operational' | 'fast' | 'reasoning'): ModelSelection {
  return { provider: CHAT_ROUTING_PROVIDER, model: type === 'fast' ? 'tactical' : type === 'reasoning' ? 'strategist' : 'operational' }
}

function routingType(selection: ModelSelection): 'operational' | 'fast' | 'reasoning' | undefined {
  if (selection.provider !== CHAT_ROUTING_PROVIDER) return undefined
  return CHAT_ROUTING_MODEL_TYPES[selection.model as ChatRoutingModel]
}

function chatRoleOf(type: ChatModel['type']): 'operational' | 'fast' | 'reasoning' {
  return type
}

function transportSelection(model: ChatModel): ModelSelection {
  return { provider: CHAT_TRANSPORT_PROVIDER, model: model.id }
}

function routeSelection(model: ChatModel): ModelSelection {
  return { provider: model.providerId, model: model.id }
}

function routeView(model: ChatModel): ChatModelRoute {
  return {
    ...routeSelection(model),
    name: model.id,
    freeOnly: model.freeOnly,
    ...(model.parameterSizeB === undefined ? {} : { parameterSizeB: model.parameterSizeB }),
  }
}

function selectedRoute(models: ChatModel[], role: 'operational' | 'fast' | 'reasoning', value: unknown): ChatModel | null {
  if (value === null || typeof value !== 'object') return null
  const name = 'name' in value && typeof value.name === 'string' ? value.name : undefined
  const providerId = 'provider_id' in value && typeof value.provider_id === 'string' ? value.provider_id : undefined
  return models.find(model => model.roles.includes(role) && model.id === name
    && (providerId === undefined || model.providerId === providerId)) ?? null
}

/**
 * Read configured Chat models and resolve the Agent Execution allocation.
 * @returns the current Chat selection, or null when no local Chat service is available.
 */
export async function readChatModels(): Promise<ChatModels | null> {
  if (process.env.VITEST) return null
  for (const origin of ['http://127.0.0.1:8071', 'http://localhost:8071']) {
    try {
      const response = await fetch(`${origin}/v1/models`, { signal: AbortSignal.timeout(1500) })
      if (!response.ok) continue
      const body: unknown = await response.json()
      if (body === null || typeof body !== 'object' || !('data' in body) || !Array.isArray(body.data)) continue
      const models = body.data.map((entry: unknown): ChatModel => {
        if (entry === null || typeof entry !== 'object' || !('id' in entry) || typeof entry.id !== 'string'
          || !('type' in entry) || (entry.type !== 'operational' && entry.type !== 'reasoning' && entry.type !== 'fast')) {
          throw new Error('Invalid Chat model entry')
        }
        const provider = 'provider' in entry ? entry.provider : 'owned_by' in entry ? entry.owned_by : undefined
        if (typeof provider !== 'string' || !provider) throw new Error('Missing Chat model provider')
        const providerId = 'provider_id' in entry && typeof entry.provider_id === 'string' ? entry.provider_id : provider
        const parameterSizeB = 'parameter_size_b' in entry && typeof entry.parameter_size_b === 'number'
          ? entry.parameter_size_b
          : undefined
        const roles: ChatModel['roles'] = 'roles' in entry && Array.isArray(entry.roles)
          ? entry.roles.filter((role): role is 'operational' | 'reasoning' | 'fast' => role === 'operational' || role === 'reasoning' || role === 'fast')
          : []
        return {
          id: entry.id,
          provider: provider.toLowerCase(),
          providerId,
          type: entry.type,
          roles,
          freeOnly: 'provider_free_only' in entry && entry.provider_free_only === true,
          ...(parameterSizeB === undefined ? {} : { parameterSizeB }),
        }
      })
      if (models.length === 0) return null
      const tasksResponse = await fetch(`${origin}/v1/agents/default/task-models`, { signal: AbortSignal.timeout(1500) })
      if (!tasksResponse.ok) throw new Error('Could not read Chat task allocations')
      const tasks: unknown = await tasksResponse.json()
      if (tasks === null || typeof tasks !== 'object' || !('agent_execution' in tasks)
        || tasks.agent_execution === null || typeof tasks.agent_execution !== 'object'
        || !('model_type' in tasks.agent_execution)
        || (tasks.agent_execution.model_type !== 'operational'
          && tasks.agent_execution.model_type !== 'reasoning'
          && tasks.agent_execution.model_type !== 'fast')) {
        throw new Error('Invalid Chat Agent Execution allocation')
      }
      const mainModelType = tasks.agent_execution.model_type
      const routesResponse = await fetch(`${origin}/v1/agents/default/selected-models`, { signal: AbortSignal.timeout(1500) })
      if (!routesResponse.ok) throw new Error('Could not read Chat selected models')
      const selectedRoutesBody: unknown = await routesResponse.json()
      if (selectedRoutesBody === null || typeof selectedRoutesBody !== 'object') throw new Error('Invalid Chat selected models')
      const configuredRoutes = {
        operational: 'operational' in selectedRoutesBody ? selectedRoutesBody.operational : null,
        tactical: 'tactical' in selectedRoutesBody ? selectedRoutesBody.tactical : null,
        strategist: 'strategist' in selectedRoutesBody ? selectedRoutesBody.strategist : null,
      }
      const selectedOperational = selectedRoute(models, 'operational', configuredRoutes.operational)
      const selectedTactical = selectedRoute(models, 'fast', configuredRoutes.tactical)
      const selectedStrategist = selectedRoute(models, 'reasoning', configuredRoutes.strategist)
      if (selectedTactical === null || selectedStrategist === null) throw new Error('Chat selected models are incomplete')
      const routingResponse = await fetch(`${origin}/v1/agents/default/models/routing-status`, { signal: AbortSignal.timeout(1500) })
      if (!routingResponse.ok) throw new Error('Could not read Chat current routes')
      const routingBody: unknown = await routingResponse.json()
      if (routingBody === null || typeof routingBody !== 'object') throw new Error('Invalid Chat current routes')
      const autoCycleModels = 'auto_cycle_models' in routingBody && typeof routingBody.auto_cycle_models === 'boolean'
        ? routingBody.auto_cycle_models
        : true
      const intelligenceLevel = 'intelligence_level' in routingBody && (routingBody.intelligence_level === 'fastest' || routingBody.intelligence_level === 'balanced' || routingBody.intelligence_level === 'smartest' || routingBody.intelligence_level === 'custom')
        ? routingBody.intelligence_level : 'fastest'
      const autoIntelligence = 'auto_intelligence' in routingBody && typeof routingBody.auto_intelligence === 'boolean'
        ? routingBody.auto_intelligence : true
      const usageMode: ChatModelUsageMode = 'usage_mode' in routingBody && routingBody.usage_mode === 'free' ? 'free' : 'paid'
      const currentOperational = selectedRoute(models, 'operational', 'operational' in routingBody ? routingBody.operational : null)
      const currentTactical = selectedRoute(models, 'fast', 'fast' in routingBody ? routingBody.fast : null)
      const currentStrategist = selectedRoute(models, 'reasoning', 'reasoning' in routingBody ? routingBody.reasoning : null)
      const active = mainModelType === 'operational'
        ? selectedOperational ?? selectedTactical
        : mainModelType === 'reasoning' ? selectedStrategist : selectedTactical
      const availableModels = usageMode === 'free' ? models.filter(model => model.freeOnly) : models
      const visibleOperational = usageMode === 'free'
        ? currentOperational ?? availableModels.find(model => model.roles.includes('operational')) ?? null
        : selectedOperational
      const visibleTactical = usageMode === 'free'
        ? currentTactical ?? availableModels.find(model => model.roles.includes('fast')) ?? null
        : selectedTactical
      const visibleStrategist = usageMode === 'free'
        ? currentStrategist ?? availableModels.find(model => model.roles.includes('reasoning')) ?? null
        : selectedStrategist
      const visibleActive = usageMode === 'free'
        ? mainModelType === 'operational' ? visibleOperational
          : mainModelType === 'reasoning' ? visibleStrategist : visibleTactical
        : active
      const effectiveActive = visibleActive ?? active
      const lastServedTactical = selectedRoute(
        models,
        'fast',
        'fast' in routingBody && routingBody.fast !== null && typeof routingBody.fast === 'object' && 'last_served' in routingBody.fast
          ? routingBody.fast.last_served : null,
      )
      const lastServedStrategist = selectedRoute(
        models,
        'reasoning',
        'reasoning' in routingBody && routingBody.reasoning !== null && typeof routingBody.reasoning === 'object' && 'last_served' in routingBody.reasoning
          ? routingBody.reasoning.last_served : null,
      )
      const routes: Partial<Record<'operational' | 'fast' | 'reasoning', ModelSelection>> = {}
      for (const type of ['operational', 'fast', 'reasoning'] as const) {
        const route = type === 'operational' ? visibleOperational : type === 'fast' ? visibleTactical : visibleStrategist
        if (route !== null) routes[type] = transportSelection(route)
      }
      return {
        origin,
        models,
        active: routingSelection(chatRoleOf(effectiveActive.type)),
        activeRoute: transportSelection(effectiveActive),
        routes,
        chatRoutes: {
          operational: availableModels.filter(model => model.roles.includes('operational')).map(routeView),
          tactical: availableModels.filter(model => model.roles.includes('fast')).map(routeView),
          strategist: availableModels.filter(model => model.roles.includes('reasoning')).map(routeView),
          selectedOperational: visibleOperational === null ? null : routeView(visibleOperational),
          selectedTactical: visibleTactical === null ? null : routeView(visibleTactical),
          selectedStrategist: visibleStrategist === null ? null : routeView(visibleStrategist),
          currentTactical: currentTactical === null
            ? usageMode === 'free' ? null : routeView(selectedTactical)
            : routeView(currentTactical),
          currentStrategist: currentStrategist === null
            ? usageMode === 'free' ? null : routeView(selectedStrategist)
            : routeView(currentStrategist),
          lastServedTactical: lastServedTactical === null ? null : routeView(lastServedTactical),
          lastServedStrategist: lastServedStrategist === null ? null : routeView(lastServedStrategist),
          autoCycleModels,
          intelligenceLevel,
          autoIntelligence,
          usageMode,
        },
        autoCycleModels,
        intelligenceLevel,
        autoIntelligence,
        usageMode,
      }
    } catch (_unavailableChatService) {
      // Both loopback names address the same local service; try the other address.
    }
  }
  return null
}

/**
 * Save Chat's paid or free provider allowance without changing paid route preferences.
 * @param usageMode - whether Chat may use paid providers.
 * @returns after Chat persists the selected request-cost mode.
 */
export async function setChatUsageMode(usageMode: ChatModelUsageMode): Promise<void> {
  const chat = await readChatModels()
  if (chat === null) throw new Error('Chat model routing is unavailable')
  const response = await fetch(`${chat.origin}/v1/model-usage-mode`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usage_mode: usageMode }),
    signal: AbortSignal.timeout(1500),
  })
  if (!response.ok) throw new Error('Could not save Chat model usage mode')
}

/**
 * Persist concrete Chat routes and routing preferences without changing the active task role.
 * @param routes - selected operational, tactical, and strategist models.
 * @param autoCycleModels - whether routes cycle after retryable provider errors.
 * @param intelligenceLevel - model-size profile used when automatic adjustment is off.
 * @param autoIntelligence - whether requests try profiles from Fastest to Smartest after retryable errors.
 * @returns A promise that resolves after the selections are saved.
 */
export async function selectChatRoutes(routes: ChatModelRouteSelection, autoCycleModels?: boolean, intelligenceLevel?: ChatModelRouteSelection['intelligenceLevel'], autoIntelligence?: boolean): Promise<void> {
  const chat = await readChatModels()
  if (chat === null) throw new Error('The selected Chat models are unavailable')
  const operational = routes.operational === undefined ? undefined : chat.models.find(model => model.id === routes.operational?.model
    && model.providerId === routes.operational?.provider && model.roles.includes('operational'))
  if (routes.operational !== undefined && operational === undefined) throw new Error('The selected operational model is unavailable')
  const tactical = chat.models.find(model => model.id === routes.tactical.model
    && model.providerId === routes.tactical.provider && model.roles.includes('fast'))
  const strategist = chat.models.find(model => model.id === routes.strategist.model
    && model.providerId === routes.strategist.provider && model.roles.includes('reasoning'))
  if (tactical === undefined) throw new Error('The selected tactical model is unavailable')
  if (strategist === undefined) throw new Error('The selected strategist model is unavailable')
  const response = await fetch(`${chat.origin}/v1/agents/default/selected-models`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...(operational === undefined ? {} : { operational: { provider_id: operational.providerId, model_name: operational.id } }),
      tactical: { provider_id: tactical.providerId, model_name: tactical.id },
      strategist: { provider_id: strategist.providerId, model_name: strategist.id },
      ...(autoCycleModels === undefined ? {} : { auto_cycle_models: autoCycleModels }),
      ...(intelligenceLevel === undefined ? {} : { intelligence_level: intelligenceLevel }),
      ...(autoIntelligence === undefined ? {} : { auto_intelligence: autoIntelligence }),
    }),
    signal: AbortSignal.timeout(1500),
  })
  if (!response.ok) {
    throw new Error('Could not save Chat model routes')
  }
}

/**
 * Set Chat's main task allocation to the exact configured model the user chose.
 * @param selection - provider and model from the live Chat catalog.
 * @returns after Chat commits its Agent Execution allocation; rejects unavailable selections or failed writes.
 */
export async function selectChatMainModel(selection: ModelSelection): Promise<void> {
  const chat = await readChatModels()
  if (chat === null) throw new Error('The selected Chat model is unavailable')
  const selectedType = routingType(selection)
    ?? chat.models.find(model => model.id === selection.model
      && (selection.provider === CHAT_TRANSPORT_PROVIDER || model.provider === selection.provider))
      ?.type
  if (selectedType === undefined) throw new Error('The selected Chat model is unavailable')
  const routeType = chatRoleOf(selectedType)
  if (chat.routes[routeType] === undefined) throw new Error('The selected Chat model is unavailable')
  const response = await fetch(`${chat.origin}/v1/agents/default/task-models/agent_execution`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model_type: routeType }),
    signal: AbortSignal.timeout(1500),
  })
  if (!response.ok) throw new Error('Could not save Chat main model')
}
