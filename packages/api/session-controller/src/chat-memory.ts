/** Host-side adapter for paginated memory and procedure records from Chat. */

import type {
  ChatHistoryItem, ChatHistoryToolCall, ChatMemoryPage, ChatMemoryPageRequest,
  ChatProcedureItem, ChatProcedureVersion,
} from './types.ts'

function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

function string(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.map(string).filter(entry => entry.length > 0) : []
}

function number(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function toolCall(value: unknown, fallbackId: string): ChatHistoryToolCall | undefined {
  const entry = object(value)
  if (entry === undefined) return undefined
  const fn = object(entry.function)
  const args = fn?.arguments ?? entry.arguments
  return {
    id: string(entry.id) || fallbackId,
    name: string(fn?.name) || string(entry.name) || 'unknown_tool',
    arguments: string(args),
  }
}

function procedureVersion(value: unknown, fallbackVersion: number, name: string): ChatProcedureVersion | undefined {
  const entry = object(value)
  if (entry === undefined) return undefined
  const pitfalls = strings(entry.pitfalls)
  return {
    version: number(entry.version) ?? fallbackVersion,
    name: string(entry.name) || name,
    description: string(entry.description),
    timestamp: string(entry.archived_at) || string(entry.updated_at) || string(entry.created_at)
      || string(entry.timestamp),
    steps: strings(entry.steps),
    triggerConditions: strings(entry.trigger_conditions),
    pitfalls: pitfalls.length > 0 ? pitfalls : strings(entry.what_not_to_do),
    guardrails: strings(entry.guardrails),
    content: string(entry.content),
  }
}

function historyItem(value: unknown, fallbackId: string): ChatHistoryItem | undefined {
  const entry = object(value)
  if (entry === undefined) return undefined
  const rawKind = string(entry.type)
  const kind = rawKind === 'turn' || rawKind === 'cognition' || rawKind === 'deduction' || rawKind === 'procedure'
    ? rawKind
    : 'event'
  const title = kind === 'turn' ? string(entry.role)
    : kind === 'cognition' ? string(entry.cognition_type)
      : kind === 'deduction' ? string(entry.deduction_type)
        : kind === 'procedure' ? string(entry.name) : rawKind
  const content = string(entry.content) || string(entry.text) || string(entry.description)
    || strings(entry.steps).join('\n')
    || [...strings(entry.major_premises), ...strings(entry.minor_premises)].join('\n')
  const role = string(entry.role)
  const trigger = string(entry.trigger)
  const model = string(entry.llm_model)
  const status = string(entry.status)
  const validity = number(entry.validity)
  const toolCallId = string(entry.tool_call_id)
  return {
    id: string(entry.id) || fallbackId,
    kind,
    timestamp: string(entry.timestamp),
    title,
    content,
    ...(role === '' ? {} : { role }),
    ...(trigger === '' ? {} : { trigger }),
    ...(model === '' ? {} : { model }),
    ...(status === '' ? {} : { status }),
    ...(validity === undefined ? {} : { validity }),
    majorPremises: strings(entry.major_premises),
    minorPremises: strings(entry.minor_premises),
    steps: strings(entry.steps),
    triggerConditions: strings(entry.trigger_conditions),
    ...(toolCallId === '' ? {} : { toolCallId }),
    toolCalls: Array.isArray(entry.tool_calls)
      ? entry.tool_calls.flatMap((call, index) => {
        const parsed = toolCall(call, `${fallbackId}:tool:${String(index)}`)
        return parsed === undefined ? [] : [parsed]
      })
      : [],
  }
}

function procedureItem(value: unknown, fallbackId: string): ChatProcedureItem | undefined {
  const entry = object(value)
  if (entry === undefined) return undefined
  const name = string(entry.name) || 'Unnamed procedure'
  const pitfalls = strings(entry.pitfalls)
  const versionHistory = Array.isArray(entry.version_history)
    ? entry.version_history.flatMap((version, index) => {
      const parsed = procedureVersion(version, index + 1, name)
      return parsed === undefined ? [] : [parsed]
    })
    : []
  return {
    id: string(entry.id) || fallbackId,
    name,
    description: string(entry.description),
    timestamp: string(entry.updated_at) || string(entry.created_at),
    content: string(entry.content),
    steps: strings(entry.steps),
    usageCount: typeof entry.usage_count === 'number' ? entry.usage_count : 0,
    version: number(entry.version) ?? versionHistory.length + 1,
    versionHistory,
    triggerConditions: strings(entry.trigger_conditions),
    pitfalls: pitfalls.length > 0 ? pitfalls : strings(entry.what_not_to_do),
    guardrails: strings(entry.guardrails),
    activationState: string(entry.activation_state) === 'pending' ? 'pending' : 'active',
    candidateObservations: number(entry.candidate_observations) ?? 0,
    activationThreshold: number(entry.activation_threshold) ?? 3,
  }
}

function pageRequest(request: ChatMemoryPageRequest): URLSearchParams {
  if (!Number.isInteger(request.limit) || request.limit < 1 || request.limit > 500
    || !Number.isInteger(request.offset) || request.offset < 0) {
    throw new Error('Chat memory page request is invalid')
  }
  return new URLSearchParams({ limit: String(request.limit), offset: String(request.offset) })
}

async function readPage<T>(path: string, request: ChatMemoryPageRequest, parse: (value: unknown, id: string) => T | undefined): Promise<ChatMemoryPage<T>> {
  const query = pageRequest(request)
  for (const origin of ['http://127.0.0.1:8071', 'http://localhost:8071']) {
    try {
      const response = await fetch(`${origin}${path}?${query}`, { signal: AbortSignal.timeout(10000) })
      if (!response.ok) continue
      const body: unknown = await response.json()
      if (!Array.isArray(body)) throw new Error('Chat memory response is not a page')
      const items = body.flatMap((item, index) => {
        const parsed = parse(item, `chat:${request.offset + index}`)
        return parsed === undefined ? [] : [parsed]
      })
      return {
        items,
        hasMore: body.length === request.limit,
        nextOffset: request.offset + body.length,
      }
    } catch (error) {
      if (error instanceof Error && error.message === 'Chat memory response is not a page') throw error
    }
  }
  throw new Error('The local Chat service is unavailable')
}

/**
 * Read one newest-first page of Chat memory events.
 * @param request - page size and zero-based event offset.
 * @returns normalized history rows and whether another page may exist.
 */
export function readChatHistory(request: ChatMemoryPageRequest): Promise<ChatMemoryPage<ChatHistoryItem>> {
  return readPage('/v1/agents/default/history', request, historyItem).then(page => {
    const results = new Map(page.items.flatMap(item => item.role === 'tool' && item.toolCallId !== undefined
      ? [[item.toolCallId, item.content] as const]
      : []))
    return {
      ...page,
      items: page.items.map(item => {
        if (item.toolCalls.length === 0) return item
        return {
          ...item,
          toolCalls: item.toolCalls.map(call => {
            const result = results.get(call.id)
            return result === undefined ? call : { ...call, result }
          }),
        }
      }),
    }
  })
}

/**
 * Read one newest-first page of Chat procedures.
 * @param request - page size and zero-based procedure offset.
 * @returns normalized procedure rows and whether another page may exist.
 */
export function readChatProcedures(request: ChatMemoryPageRequest): Promise<ChatMemoryPage<ChatProcedureItem>> {
  return readPage('/v1/agents/default/procedures', request, procedureItem)
}
