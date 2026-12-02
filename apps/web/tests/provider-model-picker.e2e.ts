/** Real Web UI with external Chat API responses mocked; no account or model requests. */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest'
import {
  assertFixtureInventory, captureStableAria, compareOrRefreshGolden,
  launchWebScaffold, watchConsole, webSnapshotMode, type WebScaffold,
} from './scaffold.ts'
import { openSettings, saveFailureShot } from './support.ts'

const EXPECTED = fileURLToPath(new URL('./expected/provider-model-picker/', import.meta.url))
const MODE = webSnapshotMode()
const CUSTOM_MODEL = 'my-org/unlisted-v2'
const PROVIDERS = [
  { id: 'openai-api', name: 'OpenAI', auth_type: 'api_key', provider_type: 'openai' },
  { id: 'anthropic-api', name: 'Anthropic', auth_type: 'api_key', provider_type: 'anthropic' },
  { id: 'openai-subscription', name: 'OpenAI Subscription (Codex)', auth_type: 'subscription', provider_type: 'openai' },
  { id: 'anthropic-subscription', name: 'Anthropic Subscription (Claude Code)', auth_type: 'subscription', provider_type: 'anthropic' },
].map(provider => ({ ...provider, agent_id: 'default' }))

describe('web e2e: provider model suggestions with a manually editable ID', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>
  const models: Record<string, unknown>[] = []
  const saved: Record<string, unknown>[] = []
  const unexpected: string[] = []
  const taskModels = Object.fromEntries([
    'preprocessing', 'srl', 'qa_synthesis', 'agent_execution_easy', 'agent_execution_moderate',
    'agent_execution_hard', 'skill_execution', 'memory_summarization',
    'procedural_memory_summarization', 'procedural_memory_consolidation', 'turn_classification',
  ].map(task => [task, {
    task_type: task,
    model_type: task === 'agent_execution_hard' || task === 'procedural_memory_consolidation' ? 'reasoning'
      : task === 'agent_execution_moderate' || task === 'skill_execution' || task === 'srl' || task === 'turn_classification' ? 'fast'
        : 'operational',
  }]))

  beforeAll(async () => {
    scaffold = await launchWebScaffold({})
    // CI uses Playwright Chromium; local checkouts may only have system Chrome.
    browser = await chromium.launch(existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' })
    page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'en-US' })
    tripwire = watchConsole(page)
    await page.route('http://localhost:8071/**', async (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      const method = request.method()
      const headers = { 'access-control-allow-origin': '*' }
      if (method === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: {
          ...headers,
          'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
          'access-control-allow-headers': 'content-type',
        } })
        return
      }
      let response: unknown
      if (method === 'GET' && path === '/v1/agents') response = [{ id: 'default', name: 'Fixture Agent' }]
      else if (method === 'GET' && path === '/v1/providers') response = PROVIDERS
      else if (method === 'GET' && path === '/v1/agents/default/models') response = models
      else if (method === 'POST' && path === '/v1/agents/default/models/sync') response = { status: 'success' }
      else if (method === 'GET' && path === '/v1/model-routing-policy') response = {
        minimum_operational_size_b: 20, maximum_operational_size_b: 200,
        minimum_tactical_size_b: 200, maximum_tactical_size_b: 1000,
        minimum_strategist_size_b: 200, maximum_strategist_size_b: 1000,
        intelligence_level: 'fastest', auto_intelligence: true, auto_cycle_models: true,
        procedure_activation_threshold: 3,
      }
      else if (method === 'GET' && path === '/v1/agents/default/models/routing-status') response = {
        operational: null, fast: null, reasoning: null,
      }
      else if (method === 'GET' && path === '/v1/agents/default/task-models') response = taskModels
      else if (method === 'PUT' && path.startsWith('/v1/agents/default/task-models/')) {
        const task = path.split('/').at(-1)!
        const payload = request.postDataJSON() as { model_type: string }
        taskModels[task] = { task_type: task, model_type: payload.model_type }
        response = { status: 'success', ...taskModels[task] }
      }
      else if (method === 'GET' && (path === '/v1/auth/openai/status' || path === '/v1/auth/anthropic/status')) {
        response = { connected: false }
      } else if (method === 'GET' && path === '/v1/providers/openai-api/models') {
        response = { data: [{ id: 'fixture/openai-v1', name: 'Fixture OpenAI model' }] }
      } else if (method === 'GET' && path === '/v1/providers/anthropic-api/models') {
        response = { data: [{ id: 'fixture/anthropic-v1', name: 'Fixture Anthropic model' }] }
      } else if (method === 'GET' && path === '/v1/providers/openai-subscription/models') {
        response = { data: [{ id: 'fixture/subscription-v1', name: 'Fixture subscription model' }] }
      } else if (method === 'POST' && path === '/v1/agents/default/models') {
        const payload = request.postDataJSON() as Record<string, unknown>
        saved.push(payload)
        const model = { ...payload, id: 'fixture-saved-model' }
        models.push(model)
        response = model
      } else {
        unexpected.push(`${method} ${path}`)
        await route.fulfill({ status: 500, headers, json: { detail: 'Unexpected fixture request' } })
        return
      }
      await route.fulfill({ headers, json: response })
    })
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
    const welcome = page.getByRole('dialog', { name: 'Welcome' })
    if (await welcome.count() > 0) await welcome.getByRole('button', { name: 'Continue', exact: true }).click()
    const configureLater = page.getByRole('dialog').getByRole('button', { name: 'Configure later', exact: true })
    if (await configureLater.count() > 0) await configureLater.click()
  })

  afterAll(async () => {
    try { await browser?.close() } finally { await scaffold?.close() }
  })

  it('selects an exact listed ID, keeps custom input across providers, and saves it', async () => {
    onTestFailed(() => saveFailureShot(page, 'provider-model-picker'))
    await openSettings(page, 'en')
    const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
    await settings.getByRole('button', { name: 'Models', exact: true }).click()
    await settings.getByText('OpenAI API', { exact: true }).waitFor()
    await settings.getByText('Anthropic API', { exact: true }).waitFor()
    expect(await settings.getByText('OpenAI Subscription (Codex)', { exact: true }).count()).toBe(1)
    expect(await settings.getByText('Anthropic Subscription (Claude Code)', { exact: true }).count()).toBe(1)
    await settings.getByRole('button', { name: '+ Add Model', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Add Model', exact: true })
    const input = dialog.getByRole('textbox', { name: 'Model ID', exact: true })
    const catalog = dialog.getByRole('combobox', { name: 'Available models', exact: true })
    const provider = dialog.getByRole('combobox', { name: 'Provider', exact: true })
    await catalog.getByRole('option', { name: 'Fixture OpenAI model (fixture/openai-v1)', exact: true }).waitFor({ state: 'attached' })
    await catalog.selectOption('fixture/openai-v1')
    expect(await input.inputValue()).toBe('fixture/openai-v1')
    await compareOrRefreshGolden(join(EXPECTED, 'listed-model.expected.md'), await captureStableAria(
      page, '[role="dialog"][aria-label="Add Model"]', scaffold.workspaceCwd,
    ), MODE)

    await input.fill(CUSTOM_MODEL)
    await provider.selectOption('openai-subscription')
    await catalog.getByRole('option', { name: 'Fixture subscription model (fixture/subscription-v1)', exact: true }).waitFor({ state: 'attached' })
    expect(await input.inputValue()).toBe(CUSTOM_MODEL)
    await provider.selectOption('anthropic-api')
    await catalog.getByRole('option', { name: 'Fixture Anthropic model (fixture/anthropic-v1)', exact: true }).waitFor({ state: 'attached' })
    expect(await input.inputValue()).toBe(CUSTOM_MODEL)
    expect(await provider.locator('option').allTextContents()).toEqual([
      'OpenAI API', 'Anthropic API', 'OpenAI Subscription (Codex)', 'Anthropic Subscription (Claude Code)',
    ])
    await compareOrRefreshGolden(join(EXPECTED, 'custom-provider.expected.md'), await captureStableAria(
      page, '[role="dialog"][aria-label="Add Model"]', scaffold.workspaceCwd,
    ), MODE)

    await dialog.getByRole('button', { name: 'Save Model', exact: true }).click()
    await dialog.waitFor({ state: 'detached' })
    await expect.poll(() => saved.length).toBe(1)
    expect(saved[0]).toMatchObject({ name: CUSTOM_MODEL, model_name: CUSTOM_MODEL, provider_id: 'anthropic-api' })
    await settings.getByText(CUSTOM_MODEL, { exact: true }).waitFor()
    const allocations = settings.getByRole('region', { name: 'Task Model Allocation', exact: true })
    const easy = allocations.getByRole('combobox', { name: 'Easy task request', exact: true })
    await expect.poll(() => easy.inputValue()).toBe('operational')
    expect(await allocations.getByRole('combobox').count()).toBe(11)
    expect(await allocations.locator('h4').allTextContents()).toEqual(['Execution', 'Memory', 'Pre/Postprocessing'])
    const qa = allocations.getByRole('combobox', { name: 'QA Synthesis', exact: true })
    expect(await qa.evaluate(element => element.closest('[class*="taskGroup"]')?.querySelector('h4')?.textContent))
      .toBe('Pre/Postprocessing')
    await easy.selectOption('reasoning')
    await allocations.getByText('Saved', { exact: true }).waitFor()
    expect(taskModels['agent_execution_easy']?.model_type).toBe('reasoning')
    const srl = allocations.getByRole('combobox', { name: 'Semantic Role Labeling (SRL)', exact: true })
    await srl.selectOption('reasoning')
    await allocations.getByText('Saved', { exact: true }).waitFor()
    expect(taskModels['srl']?.model_type).toBe('reasoning')
    await compareOrRefreshGolden(join(EXPECTED, 'task-model-allocation.expected.md'), await captureStableAria(
      page, 'section[aria-label="Task Model Allocation"]', scaffold.workspaceCwd,
    ), MODE)
    expect(unexpected).toEqual([])
    expect(tripwire.pageErrors).toEqual([])
    await assertFixtureInventory(EXPECTED, ['listed-model.expected.md', 'custom-provider.expected.md', 'task-model-allocation.expected.md'])
  })
})
