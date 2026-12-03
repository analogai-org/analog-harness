/** Chat main-model resolution ignores Harness defaults and follows task allocations. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { buildModelCatalog } from '../src/catalog.ts'
import { readChatModels, selectChatMainModel, selectChatRoutes } from '../src/chat-models.ts'

beforeEach(() => { vi.stubEnv('VITEST', '') })
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

interface AvailableModel { id: string; provider: string; provider_id: string; type: string; roles: string[] }

const models: AvailableModel[] = [
  { id: 'fast-current', provider: 'OpenAI', provider_id: 'OpenAI', type: 'fast', roles: ['fast'] },
  { id: 'reasoning-current', provider: 'Anthropic', provider_id: 'Anthropic', type: 'reasoning', roles: ['reasoning'] },
]

function route(model: AvailableModel | undefined) {
  return model === undefined ? null : { id: model.id, name: model.id, provider_id: model.provider_id }
}

function snapshot(main: 'reasoning' | 'fast' | 'operational', availableModels: AvailableModel[] = models) {
  return {
    available_models: availableModels,
    task_models: { agent_execution: { model_type: main } },
    selected_models: {
      operational: route(availableModels.find(model => model.type === 'operational')),
      tactical: route(availableModels.find(model => model.type === 'fast')),
      strategist: route(availableModels.find(model => model.type === 'reasoning')),
    },
    routing_status: {
      operational: route(availableModels.find(model => model.type === 'operational')),
      fast: route(availableModels.find(model => model.type === 'fast')),
      reasoning: route(availableModels.find(model => model.type === 'reasoning')),
      auto_cycle_models: true,
      intelligence_level: 'balanced',
      auto_intelligence: true,
    },
    routing_policy: { intelligence_level: 'balanced', auto_intelligence: true, auto_cycle_models: true },
    active_intelligence_level: 'balanced',
  }
}

function backend(main: 'reasoning' | 'fast', failSave = false) {
  const send = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(input)).pathname
    if (path === '/v1/agents/default/models/state') return Response.json(snapshot(main))
    if (path === '/v1/agents/default/selected-models' && init?.method === 'PUT') {
      return Response.json({ tactical: { name: 'fast-current' }, strategist: { name: 'reasoning-current' } })
    }
    if (path === '/v1/agents/default/task-models/agent_execution' && init?.method === 'PUT') {
      return Response.json({ status: failSave ? 'failed' : 'success' }, { status: failSave ? 500 : 200 })
    }
    throw new Error(`Unexpected Chat request: ${path}`)
  })
  vi.stubGlobal('fetch', send)
  return send
}

it.each(['reasoning', 'fast'] as const)('uses the %s allocation rather than a saved model or catalog order', async (main) => {
  const send = backend(main)
  const selected = { provider: 'deepseek-official', model: `${main}-current` }
  const chat = await readChatModels()
  expect(chat?.active).toEqual({ provider: 'chat-routing', model: main === 'fast' ? 'tactical' : 'strategist' })
  expect(chat?.activeRoute).toEqual(selected)
  expect(chat?.chatRoutes.activeIntelligenceLevel).toBe('balanced')
  const catalog = await buildModelCatalog(new Context(), { provider: 'deepseek-official', model: 'gpt-6-luna' })
  expect(catalog.active).toEqual({ provider: 'chat-routing', model: main === 'fast' ? 'tactical' : 'strategist' })
  expect(catalog.default).toEqual({ provider: 'chat-routing', model: main === 'fast' ? 'tactical' : 'strategist' })
  expect(catalog.groups.flatMap(group => group.models.map(model => model.id))).toEqual(['tactical', 'strategist'])
  expect(catalog.groups.flatMap(group => group.models.map(model => model.name))).toEqual([
    'fast-current', 'reasoning-current',
  ])
  expect(send.mock.calls.map(([input]) => new URL(String(input)).pathname)).toEqual([
    '/v1/agents/default/models/state', '/v1/agents/default/models/state',
  ])
})

it('saves the main allocation through the same endpoint as the dashboard', async () => {
  const send = backend('reasoning')
  await selectChatMainModel({ provider: 'chat-routing', model: 'tactical' })
  expect(send).toHaveBeenLastCalledWith('http://127.0.0.1:8071/v1/agents/default/task-models/agent_execution',
    expect.objectContaining({ method: 'PUT', body: JSON.stringify({ model_type: 'fast' }) }))
})

it('reads and saves both concrete Chat routes through the selected-models endpoint', async () => {
  const send = backend('fast')
  const chat = await readChatModels()
  expect(chat?.chatRoutes.selectedTactical?.name).toBe('fast-current')
  expect(chat?.chatRoutes.selectedStrategist?.name).toBe('reasoning-current')
  expect(chat?.chatRoutes.currentTactical?.name).toBe('fast-current')
  expect(chat?.chatRoutes.currentStrategist?.name).toBe('reasoning-current')
  await selectChatRoutes({
    tactical: { provider: 'OpenAI', model: 'fast-current' },
    strategist: { provider: 'Anthropic', model: 'reasoning-current' },
  })
  expect(send).toHaveBeenLastCalledWith('http://127.0.0.1:8071/v1/agents/default/selected-models', expect.objectContaining({
    method: 'PUT',
    body: JSON.stringify({
      tactical: { provider_id: 'OpenAI', model_name: 'fast-current' },
      strategist: { provider_id: 'Anthropic', model_name: 'reasoning-current' },
    }),
  }))
})

it('keeps the live operational route separate from its saved assignment', async () => {
  const liveModels = [
    ...models,
    { id: 'operational-saved', provider: 'OpenAI', provider_id: 'OpenAI', type: 'operational', roles: ['operational'] },
    { id: 'operational-free', provider: 'OpenRouter', provider_id: 'OpenRouter', type: 'operational', roles: ['operational'] },
  ]
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const path = new URL(String(input)).pathname
    if (path === '/v1/agents/default/models/state') {
      const state = snapshot('operational', liveModels)
      state.selected_models.operational = route(liveModels[2])
      state.routing_status.operational = route(liveModels[3])
      return Response.json(state)
    }
    throw new Error(`Unexpected Chat request: ${path}`)
  })

  const chat = await readChatModels()
  expect(chat?.chatRoutes.selectedOperational?.name).toBe('operational-saved')
  expect(chat?.chatRoutes.currentOperational?.name).toBe('operational-free')
  expect(chat?.active).toEqual({ provider: 'chat-routing', model: 'operational' })
  expect(chat?.activeRoute).toEqual({ provider: 'deepseek-official', model: 'operational-free' })
})

it('preserves an explicitly unavailable live route instead of substituting the saved route', async () => {
  const liveModels = [
    ...models,
    { id: 'operational-saved', provider: 'OpenAI', provider_id: 'OpenAI', type: 'operational', roles: ['operational'] },
  ]
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const path = new URL(String(input)).pathname
    if (path === '/v1/agents/default/models/state') {
      const state = snapshot('operational', liveModels)
      state.selected_models.operational = route(liveModels[2])
      state.routing_status.operational = null
      return Response.json(state)
    }
    throw new Error(`Unexpected Chat request: ${path}`)
  })

  const chat = await readChatModels()
  expect(chat?.chatRoutes.selectedOperational?.name).toBe('operational-saved')
  expect(chat?.chatRoutes.currentOperational).toBeNull()
  expect(chat?.active).toEqual({ provider: 'chat-routing', model: 'operational' })
  expect(chat?.activeRoute).toBeNull()
})

it('saves routing preferences when no model route is currently available', async () => {
  const send = backend('fast')
  await selectChatRoutes({}, true, 'fastest', false)
  expect(send).toHaveBeenLastCalledWith('http://127.0.0.1:8071/v1/agents/default/selected-models', expect.objectContaining({
    method: 'PUT',
    body: JSON.stringify({
      auto_cycle_models: true,
      intelligence_level: 'fastest',
      auto_intelligence: false,
    }),
  }))
})

it('rejects an unavailable saved model without writing an allocation', async () => {
  const send = backend('reasoning')
  await expect(selectChatMainModel({ provider: 'deepseek-official', model: 'gpt-6-luna' })).rejects.toThrow('unavailable')
  expect(send.mock.calls.every(([, init]) => init?.method !== 'PUT')).toBe(true)
})

it('reports a failed main-model save', async () => {
  backend('reasoning', true)
  await expect(selectChatMainModel({ provider: 'openai', model: 'fast-current' })).rejects.toThrow('Could not save')
})

it('does not choose the first model when the task response is invalid', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    ...snapshot('fast'), task_models: { agent_execution: { model_type: 'invalid' } },
  })))
  expect(await readChatModels()).toBeNull()
})
