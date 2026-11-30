/** Chat main-model resolution ignores Harness defaults and follows task allocations. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { buildModelCatalog } from '../src/catalog.ts'
import { readChatModels, selectChatMainModel, selectChatRoutes } from '../src/chat-models.ts'

beforeEach(() => { vi.stubEnv('VITEST', '') })
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

const models = [
  { id: 'fast-current', provider: 'OpenAI', type: 'fast', roles: ['fast'] },
  { id: 'reasoning-current', provider: 'Anthropic', type: 'reasoning', roles: ['reasoning'] },
]

function backend(main: 'reasoning' | 'fast', failSave = false) {
  const send = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(input)).pathname
    if (path === '/v1/models') return Response.json({ data: models })
    if (path === '/v1/agents/default/task-models') {
      return Response.json({ agent_execution: { model_type: main } })
    }
    if (path === '/v1/agents/default/selected-models') {
      if (init?.method === 'PUT') return Response.json({ tactical: { name: 'fast-current' }, strategist: { name: 'reasoning-current' } })
      return Response.json({ tactical: { name: 'fast-current' }, strategist: { name: 'reasoning-current' } })
    }
    if (path === '/v1/agents/default/models/routing-status') {
      return Response.json({ fast: { name: 'fast-current' }, reasoning: { name: 'reasoning-current' } })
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
  backend(main)
  const selected = { provider: 'deepseek-official', model: `${main}-current` }
  expect((await readChatModels())?.active).toEqual({ provider: 'chat-routing', model: main === 'fast' ? 'tactical' : 'strategist' })
  expect((await readChatModels())?.activeRoute).toEqual(selected)
  const catalog = await buildModelCatalog(new Context(), { provider: 'deepseek-official', model: 'gpt-6-luna' })
  expect(catalog.active).toEqual({ provider: 'chat-routing', model: main === 'fast' ? 'tactical' : 'strategist' })
  expect(catalog.default).toEqual({ provider: 'chat-routing', model: main === 'fast' ? 'tactical' : 'strategist' })
  expect(catalog.groups.flatMap(group => group.models.map(model => model.id))).toEqual(['tactical', 'strategist'])
  expect(catalog.groups.flatMap(group => group.models.map(model => model.name))).toEqual([
    'fast-current', 'reasoning-current',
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
  vi.stubGlobal('fetch', vi.fn(async (input: string) => Response.json(
    input.endsWith('/v1/models') ? { data: models } : { agent_execution: { model_type: 'invalid' } },
  )))
  expect(await readChatModels()).toBeNull()
})
