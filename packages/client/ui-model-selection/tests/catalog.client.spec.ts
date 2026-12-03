import type { ModelCatalog } from '@deepseek-ai/dsh-api-remotes/client'
import { RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import { describe, expect, it, vi } from 'vitest'
import { ModelCatalogDirectory } from '../src/client/catalog.ts'

const catalog = (model: string): ModelCatalog => ({
  default: { provider: 'fixture', model },
  routableProviders: ['fixture'],
  groups: [{ id: 'fixture', name: 'Fixture', models: [{ id: model, name: model }] }],
  failures: [],
})

function directory(models: () => Promise<unknown>): ModelCatalogDirectory {
  // The providing plugin's context, scripted down to the one method it calls.
  return new ModelCatalogDirectory({ remote: { session: { modelCatalog: models } } } as never)
}

describe('ModelCatalogDirectory', () => {
  it('shares one failing request, exposes the RPC error, and permits a retry', async () => {
    const models = vi.fn()
      .mockResolvedValueOnce({
        ok: false, error: new RemoteError('gateway/internal', 'catalog offline', {}),
      })
      .mockResolvedValueOnce({ ok: true, value: catalog('recovered') })
    const subject = directory(models)

    const first = subject.load()
    expect(subject.load()).toBe(first)
    await expect(first).rejects.toThrow('gateway/internal: catalog offline')
    expect(subject.store.getSnapshot()).toMatchObject({ status: 'error', error: 'gateway/internal: catalog offline' })
    await expect(subject.load()).resolves.toEqual(catalog('recovered'))
    expect(models).toHaveBeenCalledTimes(2)
  })

  it('does not publish a successful result from an invalidated generation', async () => {
    const first = Promise.withResolvers<unknown>()
    const second = Promise.withResolvers<unknown>()
    const models = vi.fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const subject = directory(models)

    const stale = subject.load()
    subject.resetGeneration()
    first.resolve({ ok: true, value: catalog('stale') })
    await expect(stale).resolves.toEqual(catalog('stale'))
    expect(subject.store.getSnapshot()).toMatchObject({ value: null, status: 'loading' })
    second.resolve({ ok: true, value: catalog('fresh') })
    await vi.waitFor(() => {
      expect(subject.store.getSnapshot()).toMatchObject({ value: catalog('fresh'), status: 'ready' })
    })
  })

  it('does not publish a failure from an invalidated generation', async () => {
    const first = Promise.withResolvers<unknown>()
    const second = Promise.withResolvers<unknown>()
    const models = vi.fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const subject = directory(models)

    const stale = subject.load()
    subject.resetGeneration()
    first.reject(new Error('stale failure'))
    await expect(stale).rejects.toThrow('stale failure')
    expect(subject.store.getSnapshot()).toMatchObject({ value: null, status: 'loading', error: null })
    second.resolve({ ok: true, value: catalog('fresh') })
    await vi.waitFor(() => {
      expect(subject.store.getSnapshot()).toMatchObject({ value: catalog('fresh'), status: 'ready' })
    })
  })

  it('contains refresh failures while retaining old data and clears it on a failed Host reset', async () => {
    const models = vi.fn()
      .mockResolvedValueOnce({ ok: true, value: catalog('old') })
      .mockRejectedValueOnce('refresh failed')
      .mockRejectedValueOnce(new Error('reset failed'))
    const subject = directory(models)
    await subject.load()

    subject.refresh()
    await vi.waitFor(() => {
      expect(subject.store.getSnapshot()).toEqual({
        value: catalog('old'), status: 'error', error: 'refresh failed',
      })
    })

    subject.resetGeneration()
    await vi.waitFor(() => {
      expect(subject.store.getSnapshot()).toEqual({
        value: null, status: 'error', error: 'reset failed',
      })
    })
  })

  it('applies Chat route snapshots and preserves an explicitly unavailable live route', async () => {
    const saved = { provider: 'provider', model: 'saved', name: 'provider/saved' }
    const subject = directory(async () => ({
      ok: true,
      value: {
        ...catalog('saved'),
        chatMode: true,
        chatRoutes: {
          operational: [saved], tactical: [saved], strategist: [saved],
          selectedOperational: saved, selectedTactical: saved, selectedStrategist: saved,
          currentOperational: saved, currentTactical: saved, currentStrategist: saved,
          lastServedTactical: null, lastServedStrategist: null,
          intelligenceLevel: 'balanced', autoIntelligence: false, autoCycleModels: true,
        },
      },
    }))
    await subject.load()

    subject.applyChatModelState({
      routing_status: {
        operational: null,
        fast: { id: 'free', name: 'vendor/free', provider_id: 'openrouter', parameter_size_b: 40 },
        reasoning: null,
      },
      selected_models: {
        operational: { id: 'saved', name: 'provider/saved', provider_id: 'provider' },
        tactical: { id: 'saved', name: 'provider/saved', provider_id: 'provider' },
        strategist: null,
      },
      available_models: [
        { id: 'vendor/free', provider_id: 'openrouter', roles: ['fast'], parameter_size_b: 40 },
      ],
      routing_policy: { intelligence_level: 'balanced', auto_intelligence: true, auto_cycle_models: true },
      active_intelligence_level: 'balanced',
    })

    const routes = subject.store.getSnapshot().value?.chatRoutes
    expect(routes?.currentOperational).toBeNull()
    expect(routes?.currentTactical).toMatchObject({ model: 'vendor/free', name: 'vendor/free' })
    expect(routes?.tactical).toEqual([{
      provider: 'openrouter', model: 'vendor/free', name: 'vendor/free', parameterSizeB: 40,
    }])
    expect(routes?.selectedStrategist).toBeNull()
    expect(routes?.activeIntelligenceLevel).toBe('balanced')
  })

  it('keeps the latest Chat route snapshot authoritative across catalog refreshes', async () => {
    const saved = { provider: 'provider', model: 'saved', name: 'provider/saved' }
    const chatCatalog: ModelCatalog = {
      ...catalog('saved'),
      chatMode: true,
      chatRoutes: {
        operational: [saved], tactical: [saved], strategist: [saved],
        selectedOperational: saved, selectedTactical: saved, selectedStrategist: saved,
        currentOperational: saved, currentTactical: saved, currentStrategist: saved,
        lastServedTactical: null, lastServedStrategist: null,
      },
    }
    const models = vi.fn().mockResolvedValue({ ok: true, value: chatCatalog })
    const subject = directory(models)
    await subject.load()
    subject.applyChatModelState({
      routing_status: {
        operational: null,
        fast: { id: 'live', name: 'vendor/live', provider_id: 'openrouter' },
        reasoning: null,
      },
      selected_models: { operational: null, tactical: null, strategist: null },
      routing_policy: {},
    })

    subject.refresh()
    await vi.waitFor(() => expect(subject.store.getSnapshot().status).toBe('ready'))

    expect(subject.store.getSnapshot().value?.chatRoutes?.currentOperational).toBeNull()
    expect(subject.store.getSnapshot().value?.chatRoutes?.currentTactical?.model).toBe('vendor/live')
    expect(subject.store.getSnapshot().value?.chatRoutes?.currentStrategist).toBeNull()
  })
})
