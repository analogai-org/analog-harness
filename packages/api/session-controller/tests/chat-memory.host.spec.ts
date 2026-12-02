import { afterEach, describe, expect, it, vi } from 'vitest'
import { readChatHistory, readChatProcedures } from '../src/chat-memory.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Chat memory pages', () => {
  it('keeps event metadata and pairs tool results from the same history page', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input))
      if (url.pathname !== '/v1/agents/default/history') return new Response(null, { status: 404 })
      return new Response(JSON.stringify([
        {
          type: 'turn', id: 'assistant-1', role: 'assistant', timestamp: '2026-12-01T12:00:00Z',
          trigger: 'Agent Response', llm_model: 'fixture/model', content: 'Done.',
          tool_calls: [{ id: 'call-1', function: { name: 'read_file', arguments: '{"path":"a.txt"}' } }],
        },
        { type: 'turn', id: 'tool-1', role: 'tool', tool_call_id: 'call-1', content: 'file contents' },
        {
          type: 'cognition', id: 'memory-1', cognition_type: 'fact', timestamp: '2026-12-01T11:00:00Z',
          trigger: 'Fact Consolidated', text: 'The repository uses TypeScript.', status: 'active', validity: 0.9,
        },
        {
          type: 'deduction', id: 'deduction-1', deduction_type: 'modus_ponens',
          major_premises: ['All tests use Vitest.'], minor_premises: ['This is a test.'],
        },
      ]), { headers: { 'content-type': 'application/json' } })
    }))

    const page = await readChatHistory({ limit: 50, offset: 0 })
    expect(page.items.map(item => item.kind)).toEqual(['turn', 'turn', 'cognition', 'deduction'])
    expect(page.items[0]).toMatchObject({
      role: 'assistant', trigger: 'Agent Response', model: 'fixture/model', content: 'Done.',
      toolCalls: [{ id: 'call-1', name: 'read_file', arguments: '{"path":"a.txt"}', result: 'file contents' }],
    })
    expect(page.items[2]).toMatchObject({ title: 'fact', status: 'active', validity: 0.9 })
    expect(page.items[3]).toMatchObject({
      majorPremises: ['All tests use Vitest.'], minorPremises: ['This is a test.'],
    })
  })

  it('keeps procedure versions and execution guidance', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([{
      id: 'procedure-1', name: 'Run checks', description: 'Check the working tree.',
      created_at: '2026-11-30T10:00:00Z', updated_at: '2026-12-01T10:00:00Z',
      version: 2, usage_count: 3, steps: ['Inspect changes.'],
      trigger_conditions: ['Before publishing.'], pitfalls: ['Do not push without approval.'], guardrails: ['Keep changes local.'],
      content: 'Run the focused checks first.',
      version_history: [{ name: 'Run checks', description: 'An earlier version.', steps: ['List changed files.'], archived_at: '2026-11-30T09:00:00Z' }],
    }]), { headers: { 'content-type': 'application/json' } })))

    const page = await readChatProcedures({ limit: 50, offset: 0 })
    expect(page.items[0]).toMatchObject({
      name: 'Run checks', version: 2, usageCount: 3,
      triggerConditions: ['Before publishing.'], pitfalls: ['Do not push without approval.'],
      guardrails: ['Keep changes local.'],
      versionHistory: [{ version: 1, description: 'An earlier version.', steps: ['List changed files.'] }],
    })
  })
})
