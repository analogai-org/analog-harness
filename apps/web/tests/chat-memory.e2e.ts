/** Real Chromium checks the Chat-backed timeline, procedure details, and paging. */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Page } from 'playwright'
import { createSystemMessage } from '@deepseek-ai/dsh-llm'
import { SESSION_FORMAT_VERSION } from '@deepseek-ai/dsh-session'
import { afterAll, beforeAll, describe, expect, it, onTestFailed, vi } from 'vitest'
import {
  assertFixtureInventory, captureStableAria, compareOrRefreshGolden,
  launchWebScaffold, seedSession, watchConsole, webSnapshotMode, type WebScaffold,
} from './scaffold.ts'
import { newEnglishPage, saveFailureShot } from './support.ts'

const MODE = webSnapshotMode()
const SESSION_ID = 'chat-memory-ui'
const HISTORY_ITEMS = [
  {
    type: 'turn', id: 'answer', role: 'assistant', timestamp: '2026-12-01T12:00:00Z',
    trigger: 'Agent Response', llm_model: 'fixture/model', content: 'The **file** is ready.',
    tool_calls: [{ id: 'read-1', function: { name: 'read_file', arguments: '{"path":"a.txt"}' } }],
  },
  {
    type: 'cognition', id: 'memory', timestamp: '2026-12-01T11:00:00Z', cognition_type: 'fact',
    trigger: 'Fact Consolidated', text: 'The project uses TypeScript.', status: 'active', validity: 0.9,
  },
  {
    type: 'deduction', id: 'deduction', timestamp: '2026-12-01T10:00:00Z', deduction_type: 'modus_ponens',
    major_premises: ['Every test uses Vitest.'], minor_premises: ['This is a test.'],
  },
  ...Array.from({ length: 47 }, (_, index) => ({
    type: 'cognition', id: `memory-${String(index)}`, timestamp: '2026-11-30T10:00:00Z',
    cognition_type: 'experience', trigger: 'Experience Captured', text: `Fixture memory ${String(index)}`,
    status: 'active', validity: 1,
  })),
]
const OLDER_HISTORY = [{
  type: 'turn', id: 'tool-result', role: 'tool', tool_call_id: 'read-1', content: 'worktree file contents',
}, {
  type: 'cognition', id: 'older-memory', timestamp: '2026-11-29T10:00:00Z',
  cognition_type: 'fact', trigger: 'Fact Consolidated', text: 'Older memory record', status: 'active', validity: 1,
}]
const PROCEDURES = [{
  id: 'procedure-1', name: 'Run checks', description: 'Check the working tree before publishing.',
  created_at: '2026-11-30T10:00:00Z', updated_at: '2026-12-01T10:00:00Z', version: 2,
  usage_count: 3, steps: ['Inspect changes.', 'Run the focused checks.'],
  trigger_conditions: ['Before publishing.'], pitfalls: ['Do not push without approval.'],
  guardrails: ['Keep the change local.'], content: 'Run focused checks first.',
  activation_state: 'active', candidate_observations: 0, activation_threshold: 3,
  version_history: [{
    name: 'Run checks', description: 'Earlier procedure.', steps: ['List changed files.'],
    archived_at: '2026-11-30T09:00:00Z',
  }],
}, ...Array.from({ length: 49 }, (_, index) => ({
  id: `procedure-${String(index + 2)}`, name: `Routine ${String(index + 2)}`,
  description: `Routine procedure ${String(index + 2)}.`, created_at: '2026-11-29T10:00:00Z',
  version: 1, usage_count: 0, steps: [], trigger_conditions: [], pitfalls: [], guardrails: [],
  content: '', activation_state: 'active', candidate_observations: 0, activation_threshold: 3,
  version_history: [],
}))]

/** Seed one ordinary turn so the conversation view tabs are available. */
function sessionLog(): string {
  const lines = [JSON.stringify({
    type: 'session', version: SESSION_FORMAT_VERSION, id: '{{sessionId}}',
    createdAt: Date.parse('2026-12-01T09:00:00Z'), cwd: '{{cwd}}/workspace', isSeeded: false, delegationDepth: 0,
  })]
  let seq = 0
  let time = Date.parse('2026-12-01T09:00:00Z')
  const at = (event: Record<string, unknown>): void => { lines.push(JSON.stringify({ ...event, seq: seq++, time: time++ })) }
  at({ type: 'turn/start', data: { turn: 1 } })
  at({ type: 'step/start', data: { turn: 1, step: 1 } })
  at({ type: 'system/message', data: { turn: 1, step: 1, message: createSystemMessage('') }, surfaceOp: 'append' })
  at({
    type: 'user/message', data: {
      id: '00000000-0000-4000-9000-000000000001', role: 'user',
      content: [{ type: 'text', text: 'Show the Chat memory tabs.' }], source: { kind: 'user' },
    }, surfaceOp: 'append',
  })
  at({
    type: 'assistant/message', data: {
      stream: [], turn: 1, step: 1,
      message: {
        id: '00000000-0000-4000-8000-000000000001', role: 'assistant',
        content: [{ type: 'text', text: 'The History and Procedures views are ready.' }],
        source: { kind: 'model', provider: 'snapshot', model: 'snapshot-replier' },
      },
    }, surfaceOp: 'append',
  })
  at({ type: 'step/end', data: { turn: 1, step: 1 } })
  at({ type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
  return `${lines.join('\n')}\n`
}

describe.skipIf(MODE === 'record')('web e2e: Chat History and Procedures views', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>
  const historyOffsets: number[] = []
  const procedureOffsets: number[] = []

  beforeAll(async () => {
    scaffold = await launchWebScaffold({})
    await seedSession(scaffold, sessionLog(), SESSION_ID)
    browser = await chromium.launch(existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' })
    page = await newEnglishPage(browser)
    tripwire = watchConsole(page)
    const nativeFetch = globalThis.fetch.bind(globalThis)
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
      if (url.port !== '8071' || !['127.0.0.1', 'localhost'].includes(url.hostname)) return nativeFetch(input, init)
      const offset = Number(url.searchParams.get('offset') ?? '0')
      if (url.pathname === '/v1/agents/default/history') {
        historyOffsets.push(offset)
        const items = offset === 0 ? HISTORY_ITEMS : OLDER_HISTORY
        return new Response(JSON.stringify(items), { headers: { 'content-type': 'application/json' } })
      }
      if (url.pathname === '/v1/agents/default/procedures') {
        procedureOffsets.push(offset)
        const items = offset === 0 ? PROCEDURES : [{
          id: 'procedure-older', name: 'Older procedure row', description: 'Loaded after scrolling.',
          created_at: '2026-11-28T10:00:00Z', version: 1, usage_count: 0, steps: [],
          trigger_conditions: [], pitfalls: [], guardrails: [], content: '', activation_state: 'active',
          candidate_observations: 0, activation_threshold: 3, version_history: [],
        }]
        return new Response(JSON.stringify(items), { headers: { 'content-type': 'application/json' } })
      }
      return new Response('Not found', { status: 404 })
    })
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
    const welcome = page.getByRole('dialog', { name: 'Welcome' })
    if (await welcome.count() > 0) await welcome.getByRole('button', { name: 'Continue', exact: true }).click()
    const configureLater = page.getByRole('dialog').getByRole('button', { name: 'Configure later', exact: true })
    if (await configureLater.count() > 0) await configureLater.click()
    const groupRow = page.locator('[role="treeitem"]').first()
    await groupRow.waitFor({ timeout: 15_000 })
    await groupRow.click()
    const sessionRow = page.locator('[role="treeitem"]').nth(1)
    await sessionRow.waitFor({ timeout: 15_000 })
    await sessionRow.click()
    await page.getByText('The History and Procedures views are ready.', { exact: true }).waitFor({ state: 'visible' })
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    vi.restoreAllMocks()
    await scaffold?.close()
  })

  it('shows typed history cards, pages on scroll, and expands procedure versions', async () => {
    onTestFailed(() => saveFailureShot(page, 'chat-memory'))
    await page.getByRole('tab', { name: 'History', exact: true }).click()
    const history = page.locator('[data-chat-memory-view="history"]')
    const answer = history.locator('[data-history-kind="turn"]')
    await expect.poll(() => answer.textContent()).toContain('Agent Response')
    await expect.poll(() => answer.textContent()).not.toContain('fixture/model')
    await answer.getByText('Tool call: read_file').click()
    await expect.poll(() => history.getByText('Validity: 90%').isVisible()).toBe(true)
    await expect.poll(() => history.getByText('Every test uses Vitest.').isVisible()).toBe(true)

    const historyScroll = page.locator('[data-chat-memory-scroll="history"]')
    const historyBefore = await historyScroll.evaluate(element => element.scrollTop)
    await historyScroll.hover()
    await page.mouse.wheel(0, 7000)
    await expect.poll(() => historyScroll.evaluate(element => element.scrollTop)).toBeGreaterThan(historyBefore)
    await expect.poll(() => historyOffsets.includes(50), { timeout: 10_000 }).toBe(true)
    await expect.poll(() => answer.getByText('worktree file contents').isVisible()).toBe(true)
    await expect.poll(() => history.getByText('Older memory record').isVisible()).toBe(true)
    await compareOrRefreshGolden(join(fileURLToPath(new URL('./expected/chat-memory/', import.meta.url)), 'history.expected.md'),
      await captureStableAria(page, '[data-history-kind="turn"]', scaffold.workspaceCwd), MODE)

    await page.getByRole('tab', { name: 'Procedures', exact: true }).click()
    const procedures = page.locator('[data-chat-memory-view="procedures"]')
    const procedureScroll = page.locator('[data-chat-memory-scroll="procedures"]')
    const procedure = procedures.locator('article').first()
    await expect.poll(() => procedure.textContent()).toContain('v2')
    await expect.poll(() => procedure.textContent()).toContain('1 revisions')
    await expect.poll(() => procedure.textContent()).toContain('Used 3 times')
    await procedure.getByRole('button', { name: '1 revisions' }).click()
    await expect.poll(() => procedure.getByText('Previous versions').isVisible()).toBe(true)
    await procedure.getByText('v1 · Run checks').click()
    await expect.poll(() => procedure.getByText('Earlier procedure.').isVisible()).toBe(true)
    await procedure.getByText('View procedure details').click()
    await expect.poll(() => procedure.getByText('Before publishing.', { exact: true }).isVisible()).toBe(true)
    const procedureBefore = await procedureScroll.evaluate(element => element.scrollTop)
    await procedureScroll.hover()
    await page.mouse.wheel(0, 10000)
    await expect.poll(() => procedureScroll.evaluate(element => element.scrollTop)).toBeGreaterThan(procedureBefore)
    await expect.poll(() => procedures.getByText('Older procedure row').isVisible()).toBe(true)
    await expect.poll(() => procedureOffsets.includes(50), { timeout: 10_000 }).toBe(true)
    expect(procedureOffsets).toContain(0)
    await compareOrRefreshGolden(join(fileURLToPath(new URL('./expected/chat-memory/', import.meta.url)), 'procedures.expected.md'),
      await captureStableAria(page, '[data-chat-memory-view="procedures"] article', scaffold.workspaceCwd), MODE)
  }, 60_000)

  it('keeps the real browser session clean and uses only the fixture pages', async () => {
    expect(historyOffsets).toContain(0)
    expect(procedureOffsets).toContain(0)
    expect(tripwire.pageErrors).toEqual([])
    expect(tripwire.warnings).toEqual([])
    await assertFixtureInventory(fileURLToPath(new URL('./expected/chat-memory/', import.meta.url)), [
      'history.expected.md', 'procedures.expected.md',
    ])
  })
})
