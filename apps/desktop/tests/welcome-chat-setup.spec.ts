/** Desktop passes only current setup drafts to Chat's validated provider save. */
import { afterEach, expect, it, vi } from 'vitest'
import { connectDesktopWelcome } from '../src/welcome-backend.ts'

afterEach(() => { vi.unstubAllGlobals() })

async function connect(providerResponse: () => Response) {
  const providerWrites: unknown[] = []
  const settingsWrites: unknown[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const path = new URL(input).pathname
    if (path === '/v1/users/init') return Response.json({ ok: true })
    if (path === '/v1/agents/default') return Response.json({ id: 'default', api_key: 'chat-agent-key' })
    if (path === '/v1/providers/setup' && init?.method === 'POST') {
      providerWrites.push(JSON.parse(String(init.body)))
      return providerResponse()
    }
    throw new Error(`Unexpected Chat request: ${path}`)
  }))
  const backend = await connectDesktopWelcome('http://127.0.0.1:19387/?token=fixture', async (_input, init) => {
    if (init?.method !== 'POST') return new Response('index')
    const request = JSON.parse(String(init.body)) as {
      rpcId: string; method: string; payload: { args: unknown }
    }
    const value = request.method === 'settings/describe'
      ? { namespaces: [{ ns: 'llm-deepseek', value: { apiKeyEnv: 'CHAT_KEY' } }] }
      : undefined
    if (request.method === 'settings/update') settingsWrites.push(request.payload.args)
    return Response.json({ type: 'server-response', rpcId: request.rpcId, result: { ok: true, value } })
  })
  return { backend, providerWrites, settingsWrites }
}

it('sends primary and free provider drafts together before configuring Harness', async () => {
  const { backend, providerWrites, settingsWrites } = await connect(() => Response.json({ ok: true }))
  expect(await backend.saveSetup?.({
    providerType: 'openai', providerApiKey: 'oauth:openai:default',
    freeProviders: [{ providerType: 'gemini', apiKey: 'google-key', freeOnly: true }],
  })).toEqual({ ok: true })
  expect(providerWrites).toEqual([[{
    name: 'openai',
    display_name: 'openai',
    provider_type: 'openai',
    auth_type: 'subscription',
    api_key: 'oauth:openai:default',
    free_only: false,
  }, {
    name: 'gemini',
    display_name: 'gemini',
    provider_type: 'gemini',
    auth_type: 'api_key',
    api_key: 'google-key',
    free_only: true,
  }]])
  expect(settingsWrites).toEqual([{ ns: 'llm-deepseek', patch: { baseURL: 'http://localhost:8071/v1' } }])
})

it('returns the failed provider and allows setup after skipping it', async () => {
  const message = 'gemini returned no models. Check the API key and provider settings.'
  const { backend, providerWrites, settingsWrites } = await connect(() =>
    Response.json({ detail: { provider_type: 'gemini', message } }, { status: 422 }))
  await expect(backend.saveSetup?.({
    freeProviders: [{ providerType: 'gemini', apiKey: 'upstream-key', freeOnly: true }],
  })).resolves.toEqual({ ok: false, error: message, providerType: 'gemini' })
  expect(settingsWrites).toEqual([])
  await expect(backend.saveSetup?.({ freeProviders: [] })).resolves.toEqual({ ok: true })
  expect(providerWrites).toHaveLength(1)
  expect(settingsWrites).toHaveLength(1)
})
