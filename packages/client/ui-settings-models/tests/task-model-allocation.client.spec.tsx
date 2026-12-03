// @vitest-environment jsdom
/** Task edits persist to Chat, retain saved values on failure, and survive remounts. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { TaskModelAllocation } from '../src/client/TaskModelAllocation.tsx'
import { en, zh } from '../src/client/locales.ts'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const tasks = [
  'agent_execution_easy', 'agent_execution_moderate', 'agent_execution_hard', 'skill_execution',
  'qa_synthesis', 'memory_summarization', 'procedural_memory_summarization',
  'procedural_memory_consolidation', 'turn_classification', 'preprocessing', 'srl',
]

function initialValues() {
  return Object.fromEntries(tasks.map(task => [task, {
    model_type: task === 'agent_execution_hard' || task === 'procedural_memory_consolidation' ? 'reasoning'
      : task === 'agent_execution_moderate' || task === 'skill_execution' ? 'fast' : 'operational',
  }]))
}

function state(taskModels = initialValues()) {
  return { task_models: taskModels }
}

function backend(values = initialValues()) {
  let fail = false
  const send = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(input)).pathname
    if (init?.method !== 'PUT') throw new Error(`Unexpected task model read: ${path}`)
    if (fail) return Response.json({ detail: 'Unavailable' }, { status: 500 })
    const task = path.split('/').at(-1)!
    const value = JSON.parse(String(init.body)) as { model_type: string }
    values[task] = value
    return Response.json({ task_type: task, ...value })
  })
  vi.stubGlobal('fetch', send)
  return { send, values, failSave: () => { fail = true } }
}

const loadedProps = (copy: typeof en, modelState = state()) => ({
  agentId: 'default', t: (key: keyof typeof en) => copy[key], modelState, loading: false, failed: false, onRetry: vi.fn(),
})

it.each([en, zh])('offers grouped execution, memory, and preprocessing tasks', async (copy) => {
  backend()
  render(<TaskModelAllocation {...loadedProps(copy)} />)
  const main = screen.getByRole<HTMLSelectElement>('combobox', { name: copy['task.agent_execution_easy.label'] })
  await waitFor(() => { expect(main.disabled).toBe(false) })
  expect(screen.getAllByRole('combobox')).toHaveLength(11)
  const groups = screen.getAllByRole('heading', { level: 4 }).map(heading => heading.textContent)
  expect(groups).toEqual([copy['taskGroup.execution'], copy['taskGroup.memory'], copy['taskGroup.preprocessing']])
  expect(screen.getByRole('combobox', { name: copy['task.qa_synthesis.label'] })
    .closest('[class*="taskGroup"]')?.querySelector('h4')?.textContent).toBe(copy['taskGroup.preprocessing'])
  expect(main.value).toBe('operational')
  expect(screen.getByRole<HTMLSelectElement>('combobox', { name: copy['task.preprocessing.label'] }).value).toBe('operational')
  for (const select of screen.getAllByRole('combobox')) {
    expect(Array.from((select as HTMLSelectElement).options, option => option.value)).toEqual(['operational', 'fast', 'reasoning'])
  }
})

it('persists a changed allocation, invalidates the catalog, and reloads it on remount', async () => {
  const api = backend()
  const { send, values } = api
  const onChanged = vi.fn()
  const view = render(<TaskModelAllocation {...loadedProps(en, state(values))} onChanged={onChanged} />)
  const main = screen.getByRole<HTMLSelectElement>('combobox', { name: en['task.agent_execution_moderate.label'] })
  await waitFor(() => { expect(main.disabled).toBe(false) })
  fireEvent.change(main, { target: { value: 'reasoning' } })
  await screen.findByText(en.taskAllocationSaved)
  expect(main.value).toBe('reasoning')
  expect(onChanged).toHaveBeenCalledOnce()
  expect(send).toHaveBeenCalledWith('http://localhost:8071/v1/agents/default/task-models/agent_execution_moderate',
    expect.objectContaining({ method: 'PUT', body: '{"model_type":"reasoning"}' }))
  view.unmount()
  render(<TaskModelAllocation {...loadedProps(en, state(values))} />)
  await waitFor(() => {
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: en['task.agent_execution_moderate.label'] }).value).toBe('reasoning')
  })
})

it('keeps the saved allocation when a write fails', async () => {
  const api = backend()
  const onChanged = vi.fn()
  render(<TaskModelAllocation {...loadedProps(en)} onChanged={onChanged} />)
  const main = screen.getByRole<HTMLSelectElement>('combobox', { name: en['task.agent_execution_easy.label'] })
  await waitFor(() => { expect(main.disabled).toBe(false) })
  api.failSave()
  fireEvent.change(main, { target: { value: 'reasoning' } })
  await screen.findByText(en.taskAllocationSaveFailed)
  expect(main.value).toBe('operational')
  expect(main.disabled).toBe(false)
  expect(onChanged).not.toHaveBeenCalled()
})

it('offers a retry for a malformed central model-state snapshot', async () => {
  const onRetry = vi.fn()
  const props = loadedProps(en, state({}))
  const view = render(<TaskModelAllocation {...props} onRetry={onRetry} />)
  await screen.findByRole('alert')
  fireEvent.click(screen.getByRole('button', { name: en.retry }))
  expect(onRetry).toHaveBeenCalledOnce()
  view.rerender(<TaskModelAllocation {...loadedProps(en)} onRetry={onRetry} />)
  await waitFor(() => { expect(screen.getAllByRole('combobox')).toHaveLength(11) })
})

it('replaces task allocations when the selected agent snapshot changes', async () => {
  const view = render(<TaskModelAllocation {...loadedProps(en, state())} />)
  const main = screen.getByRole<HTMLSelectElement>('combobox', { name: en['task.agent_execution_easy.label'] })
  expect(main.value).toBe('operational')
  const otherAgentValues = Object.fromEntries(tasks.map(task => [task, { model_type: 'fast' }]))
  view.rerender(<TaskModelAllocation {...loadedProps(en, state(otherAgentValues))} agentId="second" />)
  await waitFor(() => { expect(main.value).toBe('fast') })
  expect(screen.queryByRole('alert')).toBeNull()
})
