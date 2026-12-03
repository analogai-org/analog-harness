// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type {
  ChatHistoryItem, ChatMemoryPage, ChatMemoryPageRequest, ChatProcedureItem,
} from '@deepseek-ai/dsh-api-session-controller/types'
import { ChatMemoryView } from '../src/client/ChatMemoryView.tsx'
import { enChatActivity } from '../src/client/chat-activity-locales.ts'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const t: PropsLocale<'chatActivity'>['t'] = (key, params = {}) =>
  (enChatActivity as Readonly<Record<string, string>>)[key]
    ?.replace(/\{(\w+)\}/g, (_match: string, name: string) => String(params[name] ?? '')) ?? key

function historyPage(items: readonly ChatHistoryItem[]): ChatMemoryPage<ChatHistoryItem> {
  return { items, hasMore: false, nextOffset: items.length }
}

function procedurePage(items: readonly ChatProcedureItem[]): ChatMemoryPage<ChatProcedureItem> {
  return { items, hasMore: false, nextOffset: items.length }
}

const noHistory = vi.fn((_request: ChatMemoryPageRequest) => Promise.resolve(historyPage([])))
const noProcedures = vi.fn((_request: ChatMemoryPageRequest) => Promise.resolve(procedurePage([])))

describe('Chat History and Procedures views', () => {
  it('shows timeline metadata, premises, and expandable tool output', async () => {
    const items: ChatHistoryItem[] = [
      {
        id: 'answer', kind: 'turn', timestamp: '2026-12-01T12:00:00Z', title: 'assistant',
        role: 'assistant', trigger: 'Agent Response', model: 'fixture/model', content: 'The **file** is ready.',
        majorPremises: [], minorPremises: [], steps: [], triggerConditions: [],
        toolCalls: [{ id: 'read-1', name: 'read_file', arguments: '{"path":"a.txt"}' }],
      },
      {
        id: 'fact', kind: 'cognition', timestamp: '2026-12-01T11:00:00Z', title: 'fact',
        trigger: 'Fact Consolidated', content: 'The project uses TypeScript.', status: 'active', validity: 0.9,
        majorPremises: [], minorPremises: [], steps: [], triggerConditions: [], toolCalls: [],
      },
      {
        id: 'deduction', kind: 'deduction', timestamp: '', title: 'modus_ponens', content: '',
        majorPremises: ['Every test uses Vitest.'], minorPremises: ['This is a test.'],
        steps: [], triggerConditions: [], toolCalls: [],
      },
    ]
    const toolResult: ChatHistoryItem = {
      id: 'tool-result', kind: 'turn', timestamp: '2026-12-01T12:00:00Z', title: 'tool',
      role: 'tool', toolCallId: 'read-1', content: 'file contents',
      majorPremises: [], minorPremises: [], steps: [], triggerConditions: [], toolCalls: [],
    }
    const readHistory = vi.fn(({ offset }: ChatMemoryPageRequest) => Promise.resolve(offset === 0
      ? { items, hasMore: true, nextOffset: items.length }
      : { items: [toolResult], hasMore: false, nextOffset: items.length + 1 }))
    render(<ChatMemoryView {...({ kind: 'history', readHistory, readProcedures: noProcedures, t } as Parameters<typeof ChatMemoryView>[0])} />)

    await screen.findByText('Agent Response')
    expect(screen.queryByText('fixture/model')).toBeNull()
    expect(document.querySelector('[data-history-kind="turn"]')?.textContent).toContain('The file is ready.')
    expect(screen.getByText('Validity: 90%')).toBeTruthy()
    expect(screen.getByText('Every test uses Vitest.')).toBeTruthy()
    fireEvent.click(screen.getByText('Tool call: read_file'))
    fireEvent.scroll(document.querySelector('[data-chat-memory-scroll="history"]')!)
    await waitFor(() => expect(readHistory).toHaveBeenCalledTimes(2))
    expect(screen.getByText('file contents')).toBeTruthy()
  })

  it('shows procedure version summaries and expandable current and archived details', async () => {
    const item: ChatProcedureItem = {
      id: 'procedure-1', name: 'Run checks', description: 'Check the working tree.',
      timestamp: '2026-12-01T10:00:00Z', content: 'Run focused checks first.',
      steps: ['Inspect changes.'], usageCount: 3, version: 2,
      triggerConditions: ['Before publishing.'], pitfalls: ['Do not push without approval.'],
      guardrails: ['Keep changes local.'],
      activationState: 'active', candidateObservations: 0, activationThreshold: 3,
      versionHistory: [{
        version: 1, name: 'Run checks', description: 'Earlier procedure.', timestamp: '2026-11-30T10:00:00Z',
        steps: ['List changed files.'], triggerConditions: [], pitfalls: [], guardrails: [], content: '',
      }],
    }
    render(<ChatMemoryView {...({ kind: 'procedures', readHistory: noHistory, readProcedures: vi.fn(() => Promise.resolve(procedurePage([item]))), t } as Parameters<typeof ChatMemoryView>[0])} />)

    await screen.findByText('Run checks')
    expect(screen.getByText('v2')).toBeTruthy()
    expect(screen.getByText('1 revisions')).toBeTruthy()
    expect(screen.getByText('Used 3 times')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '1 revisions' }))
    expect(screen.getByText('Previous versions')).toBeTruthy()
    expect(screen.getByText(/v1 · Run checks/)).toBeTruthy()
    fireEvent.click(screen.getByText(/v1 · Run checks/))
    await waitFor(() => expect(screen.getByText('Earlier procedure.')).toBeTruthy())
    fireEvent.click(screen.getByText('View procedure details'))
    expect(screen.getByText('Before publishing.')).toBeTruthy()
    expect(screen.getByText('Do not push without approval.')).toBeTruthy()
    expect(screen.getByText('Run focused checks first.')).toBeTruthy()
  })

  it('shows pending activation progress without crediting inactive procedure usage', async () => {
    const item: ChatProcedureItem = {
      id: 'pending-procedure', name: 'Save reminder', description: 'Create a reminder.',
      timestamp: '2026-12-02T10:00:00Z', content: '', steps: [], usageCount: 0, version: 1,
      versionHistory: [], triggerConditions: [], pitfalls: [], guardrails: [],
      activationState: 'pending', candidateObservations: 1, activationThreshold: 3,
    }
    render(<ChatMemoryView {...({ kind: 'procedures', readHistory: noHistory, readProcedures: vi.fn(() => Promise.resolve(procedurePage([item]))), t } as Parameters<typeof ChatMemoryView>[0])} />)

    await screen.findByText('Save reminder')
    expect(screen.getByText('Inactive · 1/3 occurrences')).toBeTruthy()
    expect(screen.getByText('Used 0 times')).toBeTruthy()
  })
})
