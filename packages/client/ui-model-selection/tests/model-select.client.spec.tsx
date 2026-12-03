// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ChatModelRouteSelection } from '@deepseek-ai/dsh-api-session-controller/types'
import type { ModelSelection } from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ComponentProps } from 'react'
import type { ModelDirectoryState } from '../src/client/directory.ts'
import { ModelSelect } from '../src/client/ModelSelect.tsx'
import { en, zh } from '../src/client/locales.ts'
import { zh as commonZh } from '@deepseek-ai/dsh-client-locale/src/locales/zh.ts'

// The seat's key domain is model ∪ common; the stub mirrors the real lookup
// chain: package dictionary, then common vocabulary, then the key.
const t: ComponentProps<typeof ModelSelect>['t'] = (key, params) => {
  const template = (zh as Record<string, string>)[key]
    ?? (commonZh as Record<string, string>)[key]
    ?? key
  return params === undefined
    ? template
    : template.replace(/\{(\w+)\}/g, (match, name: string) => name in params ? String(params[name]) : match)
}

const reasoning = {
  efforts: [
    { id: 'off', name: 'Off' },
    { id: 'high', name: 'High' },
    { id: 'max', name: 'Max', description: 'Largest budget' },
  ],
  defaultEffort: 'high',
}

function state(overrides: Partial<ModelDirectoryState> = {}): ModelDirectoryState {
  return {
    current: { provider: 'deepseek-official', model: 'deepseek-v4-flash' },
    chatMode: false,
    routable: true,
    groups: [{
      id: 'deepseek-official',
      name: 'Direct API',
      models: [{
        id: 'deepseek-v4-flash',
        name: 'DeepSeek-V4-Flash',
        description: 'Fast catalog description',
        reasoning,
      }],
    }],
    failures: [],
    status: 'ready',
    pending: null,
    error: null,
    ...overrides,
  }
}

function modelGroups(count: number): ModelDirectoryState['groups'] {
  const group = state().groups[0]!
  return [{ ...group, models: [
    ...group.models,
    ...Array.from({ length: Math.max(0, count - 1) }, (_, index) => ({
      id: `model-${index + 2}`, name: `Model ${index + 2}`,
    })),
  ].slice(0, count) }]
}

const scrollIntoView = vi.fn()
beforeEach(() => {
  scrollIntoView.mockClear()
  const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, writable: true, value: scrollIntoView })
  onTestFinished(() => {
    if (descriptor === undefined) Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    else Object.defineProperty(Element.prototype, 'scrollIntoView', descriptor)
  })
})

afterEach(cleanup)

describe('ModelSelect reasoning effort', () => {
  it('renders effort names without descriptions and submits the effort as part of the session selection', async () => {
    const directory = createSnapshotStore<ModelDirectoryState>(state())
    const select = vi.fn(async (selection: ModelSelection) => {
      directory.set(state({ current: selection }))
      return { ok: true as const, value: undefined }
    })
    render(<ModelSelect
      locked={false}
      available
      directory={directory}
      load={vi.fn()}
      select={select}
      t={t}
    />)

    const trigger = screen.getByRole('button', {
      name: '选择模型，当前 DeepSeek-V4-Flash，推理等级 High',
    })
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('menuitem', { name: /推理等级/ }))
    expect(screen.getAllByRole('menuitemradio').map(item => item.textContent))
      .toEqual(['Off', 'High', 'Max'])
    expect(screen.queryByText('Largest budget')).toBeNull()

    fireEvent.click(screen.getByRole('menuitemradio', { name: /Max/ }))
    await waitFor(() => {
      expect(select).toHaveBeenCalledWith({
        provider: 'deepseek-official',
        model: 'deepseek-v4-flash',
        reasoningEffort: 'max',
      })
      expect(trigger.getAttribute('aria-label')).toBe('选择模型，当前 DeepSeek-V4-Flash，推理等级 Max')
      expect(document.activeElement).toBe(trigger)
    })
  })

  it('offers provider default only when the adapter does not configure a model default', () => {
    const directory = createSnapshotStore(state({
      groups: [{
        id: 'provider',
        name: 'Provider',
        models: [{
          id: 'model',
          name: 'Model',
          reasoning: { efforts: [{ id: 'standard', name: 'Standard' }] },
        }],
      }],
      current: { provider: 'provider', model: 'model' },
    }))
    render(<ModelSelect
      locked={false}
      available
      directory={directory}
      load={vi.fn()}
      select={vi.fn().mockResolvedValue({ ok: true, value: undefined })}
      t={t}
    />)

    fireEvent.click(screen.getByRole('button', {
      name: '选择模型，当前 Model，推理等级 Default',
    }))
    fireEvent.click(screen.getByRole('menuitem', { name: /推理等级/ }))
    expect(screen.getAllByRole('menuitemradio').map(item => item.textContent))
      .toEqual(['Default', 'Standard'])
  })

  it('shows the durable model id when the catalog has no matching display name', () => {
    const directory = createSnapshotStore(state({
      current: { provider: 'deepseek-official', model: 'removed-model' },
    }))
    const select = vi.fn().mockResolvedValue({ ok: true, value: undefined })
    render(<ModelSelect
      locked={false}
      available
      directory={directory}
      load={vi.fn()}
      select={select}
      t={t}
    />)

    const trigger = screen.getByRole('button', { name: '选择模型，当前 removed-model' })
    expect(trigger.textContent).toContain('removed-model')
    fireEvent.click(trigger)
    expect(screen.queryByRole('menuitem', { name: /推理等级/ })).toBeNull()
    expect(screen.queryByRole('menuitemradio', { name: 'removed-model' })).toBeNull()
    expect(screen.getByRole('menuitemradio', { name: 'DeepSeek-V4-Flash' })).toBeTruthy()
    expect(screen.queryByText('Fast catalog description')).toBeNull()
  })

  it.each(['model', 'provider'])('keeps the saved id and effort when the selected %s disappears', (removed) => {
    const directory = createSnapshotStore(state({ retainedEffort: 'High' }))
    render(<ModelSelect locked={false} available directory={directory} load={vi.fn()} select={vi.fn()} t={t} />)
    expect(screen.getByRole('button', { name: /选择模型，当前/ }).textContent).toContain('DeepSeek-V4-Flash')
    act(() => { directory.update((snapshot) => {
      snapshot.groups = removed === 'provider' ? [] : snapshot.groups.map(group => ({ ...group, models: [] }))
      snapshot.routable = false
    }) })
    expect(screen.getByRole('button', { name: /选择模型，当前/ }).textContent)
      .toMatchInlineSnapshot('"deepseek-v4-flashHigh"')
    expect(directory.getSnapshot().current).toEqual(state().current)
  })

  it('shows loading until the catalog and Session projection are both ready', async () => {
    const directory = createSnapshotStore<ModelDirectoryState>(state({
      current: null,
      routable: null,
      groups: [],
      status: 'loading',
    }))
    render(<ModelSelect
      locked={false}
      available
      directory={directory}
      load={vi.fn()}
      select={vi.fn().mockResolvedValue({ ok: true, value: undefined })}
      t={t}
    />)

    expect(screen.getByRole('button', { name: '正在加载模型…' }).textContent)
      .toContain('正在加载模型…')
    directory.set(state())
    await waitFor(() => {
      expect(screen.getByRole('button', {
        name: '选择模型，当前 DeepSeek-V4-Flash，推理等级 High',
      })).toBeTruthy()
    })
  })

  it.each([false, true])('announces rejected selections with ownership guidance only for held writers (%s)', async (sessionInUse) => {
    const groups = [{
      id: 'deepseek-official',
      name: 'Direct API',
      models: [
        { id: 'deepseek-v4-flash', name: 'DeepSeek-V4-Flash', reasoning },
        { id: 'deepseek-v4-pro', name: 'DeepSeek-V4-Pro' },
      ],
    }]
    const directory = createSnapshotStore<ModelDirectoryState>(state({ groups }))
    const select = vi.fn(async () => {
      const error = sessionInUse
        ? new RemoteError('session/writer-held', 'writer held', { sessionId: SessionId('owned') })
        : new RemoteError('session/model-unavailable', 'session already contains images', { provider: 'deepseek-official', model: 'deepseek-v4-pro' })
      directory.set(state({ groups, status: 'error', error: 'unrelated catalog refresh' }))
      return { ok: false as const, error }
    })
    render(<ModelSelect
      locked={false}
      available
      directory={directory}
      load={vi.fn()}
      select={select}
      t={t}
    />)

    const trigger = screen.getByRole('button', { name: /选择模型|当前/ })
    fireEvent.click(trigger)
    const rejected = screen.getByRole('menuitemradio', { name: /DeepSeek-V4-Pro/ })
    fireEvent.mouseMove(rejected)
    fireEvent.click(rejected)
    const toast = await screen.findByRole('alert')
    expect(document.activeElement).toBe(trigger)
    expect(toast.textContent).toBe(sessionInUse
      ? zh['error.sessionInUse']
      : '模型操作失败：session/model-unavailable: session already contains images')
    // The selection failure does not render the in-menu load strip (no Retry).
    expect(screen.queryByRole('button', { name: '重试' })).toBeNull()
    fireEvent.keyDown(trigger, { key: 'Tab' })
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('menuitemradio', { name: 'DeepSeek-V4-Flash' }))
  })

  it('spins on the trigger and the chosen model row until the selection settles, across pane changes', async () => {
    const groups = [{
      id: 'deepseek-official',
      name: 'Direct API',
      models: [
        { id: 'deepseek-v4-flash', name: 'DeepSeek-V4-Flash', reasoning },
        { id: 'deepseek-v4-pro', name: 'DeepSeek-V4-Pro' },
      ],
    }]
    const directory = createSnapshotStore<ModelDirectoryState>(state({ groups }))
    let settle!: () => void
    const select = vi.fn((selection: ModelSelection) => {
      directory.set(state({ groups, status: 'selecting', pending: selection }))
      return new Promise<{ ok: true; value: undefined }>((resolve) => {
        settle = () => {
          directory.set(state({ groups, current: selection }))
          resolve({ ok: true, value: undefined })
        }
      })
    })
    render(<ModelSelect locked={false} available directory={directory} load={vi.fn()} select={select} t={t} />)
    const spinners = () => document.querySelectorAll('[data-state="ongoing"]')

    const trigger = screen.getByRole('button', { name: /选择模型|当前/ })
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('menuitemradio', { name: /DeepSeek-V4-Pro/ }))
    expect(spinners()).toHaveLength(2)
    expect(screen.getByRole('menuitemradio', { name: /DeepSeek-V4-Pro/ }).querySelector('[data-state="ongoing"]')).not.toBeNull()
    expect(trigger.querySelector('[data-state="ongoing"]')).not.toBeNull()
    expect(trigger.getAttribute('aria-busy')).toBe('true')

    // Leaving the pane unmounts the row; the trigger keeps the feedback.
    fireEvent.keyDown(trigger, { key: 'Escape' })
    expect(screen.queryByRole('menuitemradio')).toBeNull()
    expect(spinners()).toHaveLength(1)
    expect(trigger.querySelector('[data-state="ongoing"]')).not.toBeNull()

    await act(async () => { settle() })
    expect(spinners()).toHaveLength(0)
    expect(trigger.getAttribute('aria-busy')).toBe('false')
  })

  it('spins on the chosen effort row only', () => {
    const directory = createSnapshotStore<ModelDirectoryState>(state())
    const select = vi.fn((selection: ModelSelection) => {
      directory.set(state({ status: 'selecting', pending: selection }))
      return new Promise<undefined>(() => {})
    })
    render(<ModelSelect locked={false} available directory={directory} load={vi.fn()} select={select} t={t} />)

    fireEvent.click(screen.getByRole('button', { name: /选择模型|当前/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: /推理等级/ }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Max/ }))
    expect(screen.getAllByRole('menuitemradio')
      .filter(row => row.querySelector('[data-state="ongoing"]') !== null)
      .map(row => row.textContent)).toEqual(['Max'])
  })

  it('portals the placed menu card to body and closes only on truly-outside mousedown', () => {
    const offsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!
    const offsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 200 })
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 300 })
    try {
      const { container } = render(<ModelSelect
        locked={false}
        available
        directory={createSnapshotStore(state())}
        load={vi.fn()}
        select={vi.fn().mockResolvedValue({ ok: true, value: undefined })}
        t={t}
      />)
      const trigger = screen.getByRole('button', { name: /选择模型/ })
      fireEvent.click(trigger)
      const menu = screen.getByRole('menu')
      // Outside the composer subtree — column overflow clips cannot crop it.
      expect(container.contains(menu)).toBe(false)
      expect(menu.parentElement).toBe(document.body)
      // jsdom anchor rects are all zero, so the measured 200x300 card clamps
      // to the 12px viewport margin on both axes.
      expect(menu.style.left).toBe('12px')
      expect(menu.style.top).toBe('12px')
      // Interactions inside the trigger subtree or the portaled card stay open.
      expect(fireEvent.mouseDown(menu)).toBe(true)
      expect(fireEvent.mouseDown(trigger)).toBe(false)
      fireEvent.blur(trigger, { relatedTarget: menu })
      expect(screen.getByRole('menu')).toBeTruthy()
      fireEvent.mouseDown(document.body)
      expect(screen.queryByRole('menu')).toBeNull()
    } finally {
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', offsetWidth)
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', offsetHeight)
    }
  })

  it('renders no Agent-bound control for an addressed subagent session', () => {
    const load = vi.fn()
    render(<ModelSelect
      locked={false}
      available={false}
      directory={createSnapshotStore(state())}
      load={load}
      select={vi.fn().mockResolvedValue(undefined)}
      t={t}
    />)

    expect(screen.queryByRole('button')).toBeNull()
    expect(load).not.toHaveBeenCalled()
  })
})

describe('ModelSelect keyboard walk', () => {
  function mountOpen() {
    const select = vi.fn().mockResolvedValue({ ok: true, value: undefined })
    render(<ModelSelect
      locked={false}
      available
      directory={createSnapshotStore(state())}
      load={vi.fn()}
      select={select}
      t={t}
    />)
    fireEvent.click(screen.getByRole('button', { name: /选择模型/ }))
    return select
  }

  it.each(['model', 'effort'])('prevents button mousedown defaults in the %s pane without selecting it', (pane) => {
    const select = mountOpen()
    const control = pane === 'model'
      ? screen.getAllByRole('menuitemradio')[0]!
      : screen.getByRole('menuitem', { name: /推理等级/ })
    expect(fireEvent.mouseDown(control.firstElementChild!)).toBe(false)
    if (pane === 'effort') fireEvent.click(control)
    const rows = screen.getAllByRole('menuitemradio')
    const focused = document.activeElement
    expect(fireEvent.mouseDown(rows[0]!.firstElementChild!)).toBe(false)
    fireEvent.mouseUp(screen.getByRole('menu'))
    expect(select).not.toHaveBeenCalled()
    fireEvent.keyDown(focused!, { key: 'Escape' })
    if (pane === 'model') {
      expect(screen.queryByRole('menu')).toBeNull()
    } else {
      expect(document.activeElement).toBe(screen.getAllByRole('menuitemradio')[0])
    }
  })

  it('↑↓ walk the rows of the shown pane, wrapping, and stay open', () => {
    render(<ModelSelect locked={false} available directory={createSnapshotStore(state({ groups: modelGroups(4) }))}
      load={vi.fn()} select={vi.fn()} t={t} />)
    fireEvent.click(screen.getByRole('button', { name: /选择模型/ }))
    const rows = screen.getAllByRole('menuitemradio')
    expect(fireEvent.keyDown(rows[0]!, { key: 'ArrowDown' })).toBe(false)
    expect(document.activeElement).toBe(rows[1])
    fireEvent.keyDown(rows[1]!, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(rows[2])
    fireEvent.keyDown(rows[2]!, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(rows[3])
    fireEvent.keyDown(rows[3]!, { key: 'ArrowDown' })
    const effort = screen.getByRole('menuitem', { name: /推理等级/ })
    expect(document.activeElement).toBe(effort)
    fireEvent.keyDown(effort, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(rows[0])
    fireEvent.keyDown(rows[0]!, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(effort)
    expect(screen.getByRole('menu')).toBeTruthy()
  })

  it('Tab settles the focused row like Enter and closes the menu', async () => {
    const select = mountOpen()
    fireEvent.click(screen.getByRole('menuitem', { name: /推理等级/ }))
    const rows = screen.getAllByRole('menuitemradio')
    fireEvent.keyDown(rows[1]!, { key: 'ArrowDown' }) // High → Max
    expect(fireEvent.keyDown(rows[2]!, { key: 'Tab' })).toBe(false)
    expect(select).toHaveBeenCalledWith({
      provider: 'deepseek-official', model: 'deepseek-v4-flash', reasoningEffort: 'max',
    })
    await waitFor(() => { expect(screen.queryByRole('menu')).toBeNull() })
  })

  it('Shift+Tab leaves a drilled pane and then closes, like Escape', () => {
    mountOpen()
    fireEvent.click(screen.getByRole('menuitem', { name: /推理等级/ }))
    const rows = screen.getAllByRole('menuitemradio')
    expect(fireEvent.keyDown(rows[0]!, { key: 'Tab', shiftKey: true })).toBe(false)
    // Back on the current model, then closed on the second press.
    const model = screen.getAllByRole('menuitemradio')[0]!
    expect(document.activeElement).toBe(model)
    expect(screen.getByRole('menu')).toBeTruthy()
    fireEvent.keyDown(model, { key: 'Tab', shiftKey: true })
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('Tab with the keyboard still on the trigger enters the menu at the value in use', () => {
    render(<ModelSelect
      locked={false}
      available
      directory={createSnapshotStore(state())}
      load={vi.fn()}
      select={vi.fn().mockResolvedValue({ ok: true, value: undefined })}
      t={t}
    />)
    const trigger = screen.getByRole('button', { name: /选择模型/ })
    fireEvent.click(trigger)
    trigger.focus()
    expect(fireEvent.keyDown(trigger, { key: 'Tab' })).toBe(false)
    expect(document.activeElement).toBe(screen.getAllByRole('menuitemradio')[0])
    expect(screen.getByRole('menu')).toBeTruthy()
  })

  it('a backward step from outside the list enters at the last row, and a closed menu leaves Tab native', () => {
    mountOpen()
    const trigger = screen.getByRole('button', { name: /选择模型/ })
    expect(fireEvent.keyDown(trigger, { key: 'ArrowUp' })).toBe(false)
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: /推理等级/ }))
    fireEvent.keyDown(trigger, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(fireEvent.keyDown(trigger, { key: 'Tab' })).toBe(true)
  })

  it('hands a drilled pane the focus its unmounted cell left behind, on the value in use', () => {
    mountOpen()
    fireEvent.click(screen.getByRole('menuitem', { name: /推理等级/ }))
    const rows = screen.getAllByRole('menuitemradio')
    // The fixture's model defaults to the High effort: the checked row is where
    // the keyboard lands, not the top of the list.
    expect(rows[1]!.getAttribute('aria-checked')).toBe('true')
    expect(document.activeElement).toBe(rows[1])
    // The walk continues from there.
    fireEvent.keyDown(rows[1]!, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(rows[2])
  })

  it('keeps the card navigable when a pane has no rows, and leaves a retry its Tab', () => {
    const load = vi.fn()
    const directory = createSnapshotStore<ModelDirectoryState>(state({
      groups: [], failures: [], status: 'error', error: 'catalog down',
    }))
    render(<ModelSelect
      locked={false}
      available
      directory={directory}
      load={load}
      select={vi.fn().mockResolvedValue({ ok: true, value: undefined })}
      t={t}
    />)
    const trigger = screen.getByRole('button', { name: /选择模型/ })
    fireEvent.click(trigger)
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(document.activeElement).toBe(trigger)

    const retry = screen.getByRole('button', { name: '重试' })
    expect(fireEvent.mouseDown(retry)).toBe(false)
    fireEvent.click(retry)
    expect(load).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('group', { name: '模型与推理等级' })).toBeTruthy()
    retry.focus()
    // A control that is not a row keeps the browser's traversal.
    expect(fireEvent.keyDown(retry, { key: 'Tab' })).toBe(true)
    // Escape closes the direct model list.
    fireEvent.keyDown(retry, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('focuses the checked model in a small catalog', () => {
    mountOpen()
    const rows = screen.getAllByRole('menuitemradio')
    expect(rows[0]!.getAttribute('aria-checked')).toBe('true')
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(document.activeElement).toBe(rows[0])
  })

  it('Escape returns from the effort pane to the model list, then closes it', () => {
    mountOpen()
    fireEvent.click(screen.getByRole('menuitem', { name: /推理等级/ }))
    const rows = screen.getAllByRole('menuitemradio')
    fireEvent.keyDown(rows[0]!, { key: 'Escape' })
    const model = screen.getAllByRole('menuitemradio')[0]!
    expect(document.activeElement).toBe(model)
    expect(screen.getByRole('menu')).toBeTruthy()
    fireEvent.keyDown(model, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('Escape from the model list closes it', async () => {
    mountOpen()
    const trigger = screen.getByRole('button', { name: /选择模型/ })
    fireEvent.keyDown(screen.getAllByRole('menuitemradio')[0]!, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    await waitFor(() => { expect(document.activeElement).toBe(trigger) })
  })

  it('focuses the first row when no model is checked in a small catalog', () => {
    // The session runs a model the catalog no longer lists: no row is checked.
    render(<ModelSelect
      locked={false}
      available
      directory={createSnapshotStore(state({ current: { provider: 'gone', model: 'gone' } }))}
      load={vi.fn()}
      select={vi.fn().mockResolvedValue({ ok: true, value: undefined })}
      t={t}
    />)
    fireEvent.click(screen.getByRole('button', { name: /选择模型/ }))
    const rows = screen.getAllByRole('menuitemradio')
    expect(rows.every(row => row.getAttribute('aria-checked') === 'false')).toBe(true)
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(document.activeElement).toBe(rows[0])
  })
})

describe('ModelSelect catalog size', () => {
  it.each([0, 1, 4, 5])('shows search only above four models (%i models)', (count) => {
    const groups = modelGroups(count)
    const current = { provider: 'deepseek-official', model: count > 1 ? 'model-2' : 'deepseek-v4-flash' }
    render(<ModelSelect locked={false} available directory={createSnapshotStore(state({ groups, current }))}
      load={vi.fn()} select={vi.fn()} t={t} />)
    const trigger = screen.getByRole('button', { name: /选择模型/ })
    fireEvent.click(trigger)
    const rows = screen.queryAllByRole('menuitemradio')
    expect(rows).toHaveLength(count)
    if (count > 4) {
      const search = screen.getByRole('searchbox')
      expect(search).toBeInstanceOf(HTMLInputElement)
      expect(document.activeElement).toBe(search)
      expect(search.getAttribute('aria-activedescendant')).toBe(rows[1]!.id)
      expect(rows.every(row => row.tabIndex === -1)).toBe(true)
    } else {
      expect(screen.queryByRole('searchbox')).toBeNull()
      expect(document.activeElement).toBe(count === 0 ? trigger : rows[count > 1 ? 1 : 0])
      expect(rows.every(row => row.tabIndex === 0)).toBe(true)
    }
    if (count === 0) expect(screen.getByRole('status').textContent).toBe(zh['empty.models'])
  })

  it.each([0, 1, 4, 5])('opens an unselected %i-model catalog on search or its first row', (count) => {
    render(<ModelSelect locked={false} available
      directory={createSnapshotStore(state({ groups: modelGroups(count), current: null }))}
      load={vi.fn()} select={vi.fn()} t={t} />)
    const trigger = screen.getByRole('button', { name: '请选择模型' })
    fireEvent.click(trigger)
    const rows = screen.queryAllByRole('menuitemradio')
    expect(rows).toHaveLength(count)
    expect(rows.every(row => row.getAttribute('aria-checked') === 'false')).toBe(true)
    expect(document.activeElement).toBe(count > 4 ? screen.getByRole('searchbox') : rows[0] ?? trigger)
    if (count <= 4) expect(screen.queryByRole('searchbox')).toBeNull()
  })

  it.each([true, false])('clears search and restores focus across 5 → 4 → 5 models (checked: %s)', (checked) => {
    const current = { provider: 'deepseek-official', model: checked ? 'model-3' : 'removed' }
    const directory = createSnapshotStore(state({ groups: modelGroups(5), current }))
    render(<ModelSelect locked={false} available directory={directory} load={vi.fn()} select={vi.fn()} t={t} />)
    fireEvent.click(screen.getByRole('button', { name: /选择模型/ }))
    const search = screen.getByRole('searchbox')
    fireEvent.change(search, { target: { value: 'Model 5' } })
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(1)
    expect(screen.getByRole('searchbox')).toBe(search)
    expect(document.activeElement).toBe(search)

    act(() => { directory.set(state({ groups: modelGroups(4), current })) })
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(screen.queryByRole('button', { name: '清除搜索' })).toBeNull()
    const rows = screen.getAllByRole('menuitemradio')
    expect(rows).toHaveLength(4)
    expect(document.activeElement).toBe(rows[checked ? 2 : 0])

    act(() => { directory.set(state({ groups: modelGroups(5), current })) })
    const restored = screen.getByRole('searchbox')
    expect(restored.getAttribute('value')).toBe('')
    expect(document.activeElement).toBe(restored)
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(5)
    expect(restored.getAttribute('aria-activedescendant'))
      .toBe(screen.getAllByRole('menuitemradio')[checked ? 2 : 0]!.id)
  })

  it('moves actual row focus with arrows, leaves Enter native, and selects with Tab in a small catalog', async () => {
    const select = vi.fn().mockResolvedValue({ ok: true, value: undefined })
    render(<ModelSelect locked={false} available
      directory={createSnapshotStore(state({ groups: modelGroups(4), current: { provider: 'deepseek-official', model: 'model-2' } }))}
      load={vi.fn()} select={select} t={t} />)
    const trigger = screen.getByRole('button', { name: /选择模型/ })
    fireEvent.click(trigger)
    const rows = screen.getAllByRole('menuitemradio')
    expect(document.activeElement).toBe(rows[1])
    expect(fireEvent.keyDown(rows[1]!, { key: 'ArrowDown' })).toBe(false)
    expect(document.activeElement).toBe(rows[2])
    fireEvent.keyDown(rows[2]!, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(rows[3])
    fireEvent.keyDown(rows[3]!, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(rows[0])
    fireEvent.keyDown(rows[0]!, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(rows[3])
    fireEvent.keyDown(rows[3]!, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(rows[2])
    expect(rows[2]!.hasAttribute('data-highlighted')).toBe(true)
    expect(fireEvent.keyDown(rows[2]!, { key: 'Enter' })).toBe(true)
    expect(fireEvent.keyDown(rows[2]!, { key: 'ArrowLeft' })).toBe(true)
    expect(document.activeElement).toBe(rows[2])
    expect(select).not.toHaveBeenCalled()
    expect(fireEvent.keyDown(rows[2]!, { key: 'Tab' })).toBe(false)
    expect(select).toHaveBeenCalledWith({ provider: 'deepseek-official', model: 'model-3' })
    await waitFor(() => { expect(document.activeElement).toBe(trigger) })
    expect(screen.queryByRole('group', { name: '模型与推理等级' })).toBeNull()
    expect(trigger.hasAttribute('data-selection-focus')).toBe(true)
  })

  it('keeps Tab selection available after hovering a small-catalog row', async () => {
    const select = vi.fn().mockResolvedValue({ ok: true, value: undefined })
    render(<ModelSelect locked={false} available directory={createSnapshotStore(state({ groups: modelGroups(4) }))}
      load={vi.fn()} select={select} t={t} />)
    fireEvent.click(screen.getByRole('button', { name: /选择模型/ }))
    const row = screen.getByRole('menuitemradio', { name: 'Model 3' })
    fireEvent.mouseMove(row)
    expect(document.activeElement).toBe(row)
    expect(row.hasAttribute('data-highlighted')).toBe(true)
    expect(fireEvent.keyDown(row, { key: 'Tab' })).toBe(false)
    expect(select).toHaveBeenCalledWith({ provider: 'deepseek-official', model: 'model-3' })
    await waitFor(() => { expect(screen.queryByRole('group', { name: '模型与推理等级' })).toBeNull() })
  })

  it.each(['Escape', 'Tab'])('leaves a small model list with %s and returns to the trigger', async (key) => {
    const select = vi.fn()
    render(<ModelSelect locked={false} available directory={createSnapshotStore(state({ groups: modelGroups(4) }))}
      load={vi.fn()} select={select} t={t} />)
    fireEvent.click(screen.getByRole('button', { name: /选择模型/ }))
    const row = screen.getAllByRole('menuitemradio')[0]!
    expect(fireEvent.keyDown(row, { key, shiftKey: key === 'Tab' })).toBe(false)
    const trigger = screen.getByRole('button', { name: /选择模型/ })
    await waitFor(() => { expect(document.activeElement).toBe(trigger) })
    expect(select).not.toHaveBeenCalled()
    expect(screen.queryByRole('menu')).toBeNull()
  })
})

describe('ModelSelect search', () => {
  it('clears search when reopening an unselected large catalog', () => {
    render(<ModelSelect locked={false} available
      directory={createSnapshotStore(state({ groups: modelGroups(5), current: null }))}
      load={vi.fn()} select={vi.fn()} t={t} />)
    const trigger = screen.getByRole('button', { name: '请选择模型' })
    fireEvent.click(trigger)
    const search = screen.getByRole('searchbox')
    expect(document.activeElement).toBe(search)
    fireEvent.change(search, { target: { value: 'zzzz' } })
    fireEvent.keyDown(search, { key: 'Escape' })
    expect(screen.queryByRole('group', { name: '模型与推理等级' })).toBeNull()
    fireEvent.click(trigger)
    expect(screen.getByRole('searchbox').getAttribute('value')).toBe('')
    expect(document.activeElement).toBe(screen.getByRole('searchbox'))
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(5)
  })

  it('hides empty provider headings and announces an empty catalog', () => {
    const directory = createSnapshotStore(state({ groups: [
      ...state().groups, { id: 'empty', name: 'Empty Provider', models: [] },
    ] }))
    render(<ModelSelect locked={false} available directory={directory} load={vi.fn()} select={vi.fn()} t={t} />)
    fireEvent.click(screen.getByRole('button', { name: /选择模型/ }))
    expect(screen.queryByRole('group', { name: 'Empty Provider' })).toBeNull()
    act(() => { directory.set(state({ groups: [] })) })
    expect(screen.getByRole('status').textContent).toBe(zh['empty.models'])
    expect(screen.getByRole('status').closest('[role="menu"]')).toBeNull()
  })

  it.each(['Enter', 'Tab'])('returns focus silently after %s accepts the current model, without suppressing later focus', async (key) => {
    const select = vi.fn()
    render(<>
      <button type="button">Outside</button>
      <ModelSelect locked={false} available directory={createSnapshotStore(state({ groups: modelGroups(5) }))}
        load={vi.fn()} select={select} t={t} />
    </>)
    const trigger = screen.getByRole('button', { name: /选择模型/ })
    fireEvent.click(trigger)
    fireEvent.keyDown(screen.getByRole('searchbox'), { key })
    await waitFor(() => { expect(document.activeElement).toBe(trigger) })
    expect(trigger.hasAttribute('data-selection-focus')).toBe(true)
    expect(select).not.toHaveBeenCalled()
    act(() => { screen.getByRole('button', { name: 'Outside' }).focus() })
    expect(trigger.hasAttribute('data-selection-focus')).toBe(false)
    act(() => { trigger.focus() })
    expect(trigger.hasAttribute('data-selection-focus')).toBe(false)
  })

  it.each(['Enter', 'Tab'])('keeps typing focus while arrows wrap across groups and %s accepts the highlight', async (key) => {
    const select = vi.fn().mockResolvedValue({ ok: true, value: undefined })
    const directory = createSnapshotStore(state({
      current: { provider: 'deepseek-official', model: 'beta' },
      groups: [
        { id: 'deepseek-official', name: 'Direct API', models: [{ id: 'alpha', name: 'Alpha' }, { id: 'beta', name: 'Beta' }] },
        { id: 'other', name: 'Other', models: [
          { id: 'delta', name: 'Delta' }, { id: 'epsilon', name: 'Epsilon' }, { id: 'gamma', name: 'Gamma' },
        ] },
      ],
    }))
    render(<ModelSelect locked={false} available directory={directory} load={vi.fn()} select={select} t={t} />)
    fireEvent.click(screen.getByRole('button', { name: /选择模型/ }))
    const search = screen.getByRole('searchbox')
    expect(search).toBeInstanceOf(HTMLInputElement)
    const [alpha, beta, delta, epsilon, gamma] = screen.getAllByRole('menuitemradio')
    expect(search.getAttribute('aria-activedescendant')).toBe(beta!.id)
    fireEvent.keyDown(search, { key: 'ArrowDown' })
    expect(search.getAttribute('aria-activedescendant')).toBe(delta!.id)
    fireEvent.keyDown(search, { key: 'ArrowDown' })
    expect(search.getAttribute('aria-activedescendant')).toBe(epsilon!.id)
    fireEvent.keyDown(search, { key: 'ArrowDown' })
    expect(search.getAttribute('aria-activedescendant')).toBe(gamma!.id)
    expect(document.activeElement).toBe(search)
    fireEvent.keyDown(search, { key: 'ArrowDown' })
    expect(search.getAttribute('aria-activedescendant')).toBe(alpha!.id)
    fireEvent.keyDown(search, { key: 'ArrowUp' })
    expect(search.getAttribute('aria-activedescendant')).toBe(gamma!.id)
    expect(gamma!.hasAttribute('data-highlighted')).toBe(true)
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
    expect(scrollIntoView.mock.instances.at(-1)).toBe(gamma)
    expect(fireEvent.keyDown(search, { key: 'ArrowLeft' })).toBe(true)
    expect(fireEvent.keyDown(search, { key: 'ArrowRight' })).toBe(true)
    fireEvent.keyDown(search, { key: 'ArrowDown', isComposing: true })
    expect(search.getAttribute('aria-activedescendant')).toBe(gamma!.id)
    fireEvent.change(search, { target: { value: 'alp' } })
    expect(search.getAttribute('aria-activedescendant')).toBe(screen.getByRole('menuitemradio', { name: 'Alpha' }).id)
    fireEvent.change(search, { target: { value: 'zzzz' } })
    expect(search.hasAttribute('aria-activedescendant')).toBe(false)
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(select).not.toHaveBeenCalled()
    expect(fireEvent.keyDown(search, { key: 'Tab' })).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '清除搜索' }))
    const restored = screen.getAllByRole('menuitemradio')
    expect(search.getAttribute('aria-activedescendant')).toBe(restored[0]!.id)
    fireEvent.mouseMove(restored[4]!)
    expect(search.getAttribute('aria-activedescendant')).toBe(restored[4]!.id)
    expect(document.activeElement).toBe(search)
    fireEvent.keyDown(search, { key })
    expect(select).toHaveBeenCalledWith({ provider: 'other', model: 'gamma' })
    await waitFor(() => { expect(screen.queryByRole('group', { name: '模型与推理等级' })).toBeNull() })
    const trigger = screen.getByRole('button', { name: /选择模型/ })
    await waitFor(() => { expect(document.activeElement).toBe(trigger) })
    expect(trigger.hasAttribute('data-selection-focus')).toBe(true)
  })

  it('filters model names fuzzily, hides empty groups, clears on reopening, and selects a result', async () => {
    const directory = createSnapshotStore(state({ groups: [
      ...modelGroups(4),
      { id: 'other', name: 'Other', models: [{ id: 'gemini', name: 'Gemini Flash' }] },
    ] }))
    const select = vi.fn().mockResolvedValue({ ok: true, value: undefined })
    render(<ModelSelect locked={false} available directory={directory} load={vi.fn()} select={select} t={t} />)
    const trigger = screen.getByRole('button', { name: /选择模型/ })
    fireEvent.click(trigger)
    const search = screen.getByRole('searchbox')
    expect(document.activeElement).toBe(search)
    expect(search.closest('[role="menu"]')).toBeNull()
    expect(fireEvent.keyDown(search, { key: 'ArrowDown', isComposing: true })).toBe(true)
    expect(document.activeElement).toBe(search)
    fireEvent.change(search, { target: { value: '  GMFL  ' } })
    expect(screen.getAllByRole('menuitemradio').map(row => row.textContent)).toEqual(['Gemini Flash'])
    expect(screen.getByRole('searchbox')).toBe(search)
    expect(document.activeElement).toBe(search)
    expect(screen.queryByRole('group', { name: 'Direct API' })).toBeNull()
    expect(trigger.textContent).toContain('DeepSeek-V4-Flash')
    fireEvent.change(search, { target: { value: 'zzzz' } })
    const status = screen.getByRole('status')
    expect(status.textContent).toBe('没有匹配的模型。')
    expect(status.closest('[role="menu"]')).toBeNull()
    expect(screen.queryByRole('menu')).toBeNull()
    expect(fireEvent.keyDown(search, { key: 'ArrowDown' })).toBe(false)
    expect(document.activeElement).toBe(search)
    fireEvent.click(screen.getByRole('button', { name: '清除搜索' }))
    expect(search.getAttribute('value')).toBe('')
    expect(document.activeElement).toBe(search)
    expect(screen.queryByRole('button', { name: '清除搜索' })).toBeNull()
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(5)
    fireEvent.change(search, { target: { value: 'gmfl' } })
    fireEvent.keyDown(search, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.click(trigger)
    const reopened = screen.getByRole('searchbox')
    expect(reopened.getAttribute('value')).toBe('')
    fireEvent.change(reopened, { target: { value: 'gmfl' } })
    const row = screen.getByRole('menuitemradio', { name: 'Gemini Flash' })
    expect(screen.getByRole('menu', { name: '模型' }).contains(row)).toBe(true)
    fireEvent.keyDown(reopened, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(reopened)
    expect(reopened.getAttribute('aria-activedescendant')).toBe(row.id)
    fireEvent.keyDown(reopened, { key: 'Tab' })
    await waitFor(() => { expect(screen.queryByRole('menu')).toBeNull() })
    expect(select).toHaveBeenCalledWith({ provider: 'other', model: 'gemini' })
  })
})

it('shows the unselected model control with the inherited effort', async () => {
  const directory = createSnapshotStore<ModelDirectoryState>(state({ current: null, routable: false, retainedEffort: 'High' }))
  render(<ModelSelect locked={false} available directory={directory} load={vi.fn()} select={vi.fn()} t={t} />)
  const trigger = screen.getByRole('button', { name: '请选择模型' })
  expect(trigger.hasAttribute('disabled')).toBe(false)
  await expect(`${trigger.textContent}\n`).toMatchFileSnapshot('./expected/unselected-model.txt')
  expect(trigger.textContent).toContain('High')
  fireEvent.click(trigger)
  expect(screen.queryByRole('menuitem', { name: /模型/ })).toBeNull()
  expect(screen.getByRole('menuitemradio', { name: 'DeepSeek-V4-Flash' })).toBeTruthy()
  expect(screen.queryByRole('searchbox')).toBeNull()
  const row = screen.getByRole('menuitemradio', { name: 'DeepSeek-V4-Flash' })
  expect(document.activeElement).toBe(row)
  fireEvent.keyDown(row, { key: 'Escape' })
  expect(screen.queryByRole('group', { name: '模型与推理等级' })).toBeNull()
  fireEvent.click(trigger)
  expect(screen.queryByRole('searchbox')).toBeNull()
  expect(document.activeElement).toBe(screen.getByRole('menuitemradio', { name: 'DeepSeek-V4-Flash' }))
})


it('places account and official models before third-party models', async () => {
  const groups = ['custom', 'deepseek-official', 'deepseek-account', 'another'].map(id => ({
    id, name: id, models: [1, 2].map(index => ({ id: `${id}-${index}`, name: `${id}-${index}` })),
  }))
  const directory = createSnapshotStore<ModelDirectoryState>(state({ current: null, groups }))
  render(<ModelSelect locked={false} available directory={directory} load={vi.fn()} select={vi.fn()} t={t} />)
  fireEvent.click(screen.getByRole('button', { name: '请选择模型' }))
  const names = screen.getAllByRole('menuitemradio').map(row => row.textContent)
  expect(names).toEqual([
    'deepseek-account-1', 'deepseek-account-2', 'deepseek-official-1', 'deepseek-official-2',
    'custom-1', 'custom-2', 'another-1', 'another-2',
  ])
  expect(groups.map(group => group.id)).toEqual(['custom', 'deepseek-official', 'deepseek-account', 'another'])
  await expect(`${names.join('\n')}\n`).toMatchFileSnapshot('./expected/account-first.txt')
})

it.each([en, zh])('localizes the account group while preserving external names', (copy) => {
  const groups = ['deepseek-account', 'custom'].map(id => ({
    id, name: id === 'deepseek-account' ? 'Account' : 'My Gateway',
    models: [{ id: 'model', name: 'Model' }],
  }))
  render(<ModelSelect locked={false} available
    directory={createSnapshotStore(state({ current: null, groups }))}
    load={vi.fn()} select={vi.fn()} t={key => key in copy ? copy[key as keyof typeof copy] : key} />)
  fireEvent.click(screen.getByRole('button', { name: copy['trigger.selectAria'] }))
  expect(screen.getByRole('group', { name: copy['provider.account'] })).toBeTruthy()
  expect(screen.getByRole('group', { name: 'My Gateway' })).toBeTruthy()
})

it('restores the account model name after login without changing the saved route', () => {
  const groups = [{ id: 'deepseek-account', name: 'Account', models: [
    { id: 'deepseek-flash', name: 'DeepSeek Flash', reasoning },
  ] }]
  const selected = { provider: 'deepseek-account', model: 'deepseek-flash', reasoningEffort: 'high' }
  const directory = createSnapshotStore(state({ current: selected, groups, retainedEffort: 'High' }))
  render(<ModelSelect locked={false} available directory={directory} load={vi.fn()} select={vi.fn()} t={t} />)
  expect(screen.getByRole('button', { name: /选择模型，当前/ }).textContent).toBe('DeepSeek FlashHigh')
  act(() => { directory.update((snapshot) => { snapshot.groups = []; snapshot.routable = false }) })
  expect(screen.getByRole('button', { name: /选择模型，当前/ }).textContent)
    .toMatchInlineSnapshot('"deepseek-flashHigh"')
  act(() => { directory.update((snapshot) => { snapshot.groups = groups; snapshot.routable = true }) })
  expect(screen.getByRole('button', { name: /选择模型，当前/ }).textContent).toBe('DeepSeek FlashHigh')
  expect(directory.getSnapshot().current).toEqual(selected)
})

it('edits Chat model routes and intelligence in one dialog without a route summary card', async () => {
  const route = (name: string, parameterSizeB: number) => ({
    name,
    provider_id: 'gemini-provider',
    parameter_size_b: parameterSizeB,
  })
  const previews = {
    fastest: {
      operational: { selected: route('gemini-2.5-flash', 70), options: [route('gemini-2.5-flash', 70), route('gemini-3-flash-preview', 80)] },
      tactical: { selected: route('gemini-3-flash-preview', 80), options: [route('gemini-3-flash-preview', 80), route('gemini-2.5-pro', 500)] },
      strategist: { selected: route('gemini-3.1-pro-preview', 6000), options: [route('gemini-3.1-pro-preview', 6000)] },
    },
    balanced: {
      operational: { selected: route('gemini-3-flash-preview', 80), options: [route('gemini-2.5-flash', 70), route('gemini-3-flash-preview', 80)] },
      tactical: { selected: route('gemini-2.5-pro', 500), options: [route('gemini-2.5-pro', 500)] },
      strategist: { selected: route('gemini-3.1-pro-preview', 3000), options: [route('gemini-3.1-pro-preview', 3000)] },
    },
  }
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    const level = url.searchParams.get('intelligence_level')
    const preview = level === 'balanced' ? previews.balanced : previews.fastest
    return new Response(JSON.stringify(preview), { status: 200, headers: { 'Content-Type': 'application/json' } })
  })
  onTestFinished(() => { vi.unstubAllGlobals() })
  const chatRoutes = {
    operational: [
      { provider: 'gemini-provider', model: 'gemini-2.5-flash', name: 'gemini-2.5-flash', parameterSizeB: 70 },
      { provider: 'gemini-provider', model: 'gemini-3-flash-preview', name: 'gemini-3-flash-preview', parameterSizeB: 80 },
    ],
    tactical: [
      { provider: 'gemini-provider', model: 'gemini-3-flash-preview', name: 'gemini-3-flash-preview', parameterSizeB: 80 },
      { provider: 'gemini-provider', model: 'gemini-2.5-flash', name: 'gemini-2.5-flash', parameterSizeB: 70 },
    ],
    strategist: [
      { provider: 'gemini-provider', model: 'gemini-2.5-pro', name: 'gemini-2.5-pro', parameterSizeB: 500 },
      { provider: 'gemini-provider', model: 'gemini-3.1-pro-preview', name: 'gemini-3.1-pro-preview', parameterSizeB: 500 },
    ],
    selectedOperational: { provider: 'gemini-provider', model: 'gemini-3-flash-preview', name: 'gemini-3-flash-preview', parameterSizeB: 80 },
    selectedTactical: { provider: 'gemini-provider', model: 'gemini-2.5-flash', name: 'gemini-2.5-flash', parameterSizeB: 70 },
    selectedStrategist: { provider: 'gemini-provider', model: 'gemini-2.5-pro', name: 'gemini-2.5-pro', parameterSizeB: 500 },
    currentOperational: { provider: 'gemini-provider', model: 'gemini-3-flash-preview', name: 'gemini-3-flash-preview', parameterSizeB: 80 },
    currentTactical: { provider: 'gemini-provider', model: 'gemini-2.5-pro', name: 'gemini-2.5-pro', parameterSizeB: 500 },
    currentStrategist: { provider: 'gemini-provider', model: 'gemini-3.1-pro-preview', name: 'gemini-3.1-pro-preview', parameterSizeB: 500 },
    intelligenceLevel: 'smartest',
    autoCycleModels: true,
    autoIntelligence: true,
    activeIntelligenceLevel: 'fastest',
  } satisfies NonNullable<ModelDirectoryState['chatRoutes']>
  const directory = createSnapshotStore<ModelDirectoryState>(state({ chatMode: true, chatRoutes }))
  const selectChatRoutes = vi.fn(async (_routes: ChatModelRouteSelection) => ({ ok: true as const, value: undefined }))
  render(
    <ModelSelect
      locked={false}
      available
      directory={directory}
      load={vi.fn()}
      select={vi.fn()}
      selectChatRoutes={selectChatRoutes}
      t={t}
    />
  )

  const trigger = screen.getByRole('button', { name: /打开模型路由设置/ })
  expect(trigger.textContent).toContain('高性价比')
  expect(trigger.textContent).not.toContain('智能等级')
  expect(trigger.querySelector('svg')?.getAttribute('width')).toBe('14')
  expect(trigger.querySelector('svg')?.getAttribute('height')).toBe('14')
  expect(trigger.querySelector('svg[viewBox="0 0 24 24"]')).not.toBeNull()
  const modelSummary = screen.getByText('gemini-3-flash-preview / gemini-2.5-pro / gemini-3.1-pro-preview', { exact: true })
  expect(modelSummary.textContent).toBe('gemini-3-flash-preview / gemini-2.5-pro / gemini-3.1-pro-preview')
  expect(modelSummary.tagName).toBe('SPAN')
  expect(trigger.textContent).not.toContain('gemini')
  expect(trigger.getAttribute('aria-haspopup')).toBe('dialog')
  fireEvent.click(trigger)

  expect(screen.getByRole('dialog')).toBeTruthy()
  expect(screen.getByRole('dialog').querySelector('svg[viewBox="0 0 24 24"]')).not.toBeNull()
  expect(screen.queryByText(/路由预览/)).toBeNull()
  expect(screen.queryByRole('menu')).toBeNull()
  expect(screen.getByRole('link', { name: '自定义设置' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: '智能等级: 最智能' })).toBeNull()
  const operational = screen.getByRole('combobox', { name: '操作模型' }) as HTMLSelectElement
  const tactical = screen.getByRole('combobox', { name: '战术模型' }) as HTMLSelectElement
  const strategist = screen.getByRole('combobox', { name: '战略模型' }) as HTMLSelectElement
  const intelligence = screen.getByRole('combobox', { name: '智能等级' }) as HTMLSelectElement
  await waitFor(() => {
    expect(Array.from(strategist.options).map(option => option.textContent)).toEqual(['gemini-3.1-pro-preview'])
    expect(operational.value).toBe('gemini-provider\u0000gemini-3-flash-preview')
    expect(tactical.value).toBe('gemini-provider\u0000gemini-2.5-pro')
    expect(strategist.value).toBe('gemini-provider\u0000gemini-3.1-pro-preview')
  })
  expect(intelligence.value).toBe('fastest')
  expect(Array.from(operational.options).map(option => option.textContent)).toEqual(['gemini-2.5-flash', 'gemini-3-flash-preview'])
  expect(Array.from(tactical.options).map(option => option.textContent)).toEqual(['gemini-3-flash-preview', 'gemini-2.5-pro'])
  expect(Array.from(strategist.options).map(option => option.textContent)).toEqual(['gemini-3.1-pro-preview'])
  fireEvent.change(intelligence, { target: { value: 'balanced' } })
  await waitFor(() => {
    expect(screen.queryByText(/路由预览/)).toBeNull()
    expect(Array.from(tactical.options).map(option => option.textContent)).toEqual(['gemini-2.5-pro'])
    expect(Array.from(strategist.options).map(option => option.textContent)).toEqual(['gemini-3.1-pro-preview'])
    expect(operational.value).toBe('gemini-provider\u0000gemini-3-flash-preview')
    expect(tactical.value).toBe('gemini-provider\u0000gemini-2.5-pro')
    expect(strategist.value).toBe('gemini-provider\u0000gemini-3.1-pro-preview')
  })
  fireEvent.change(operational, { target: { value: 'gemini-provider\u0000gemini-2.5-flash' } })
  expect(screen.getAllByText('gemini-2.5-pro').length).toBeGreaterThan(0)
  const autoCycle = screen.getByRole('switch', { name: '自动轮换模型' })
  expect(autoCycle.getAttribute('aria-checked')).toBe('true')
  const autoIntelligence = screen.getByRole('switch', { name: '自动调整智能等级' })
  expect(autoIntelligence.getAttribute('aria-checked')).toBe('true')
  fireEvent.click(autoIntelligence)
  fireEvent.click(screen.getByRole('button', { name: '保存' }))

  await waitFor(() => {
    expect(selectChatRoutes).toHaveBeenCalledWith({
      operational: { provider: 'gemini-provider', model: 'gemini-2.5-flash' },
      tactical: { provider: 'gemini-provider', model: 'gemini-2.5-pro' },
      strategist: { provider: 'gemini-provider', model: 'gemini-3.1-pro-preview' },
    }, true, 'balanced', false)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

it('saves routing preferences while no route model is eligible', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    operational: { selected: null, options: [] },
    tactical: { selected: null, options: [] },
    strategist: { selected: null, options: [] },
  })))
  onTestFinished(() => { vi.unstubAllGlobals() })
  const chatRoutes = {
    operational: [],
    tactical: [],
    strategist: [],
    selectedOperational: null,
    selectedTactical: null,
    selectedStrategist: null,
    currentTactical: null,
    currentStrategist: null,
    autoCycleModels: true,
    intelligenceLevel: 'fastest',
    autoIntelligence: true,
  } satisfies NonNullable<ModelDirectoryState['chatRoutes']>
  const directory = createSnapshotStore<ModelDirectoryState>(state({ chatMode: true, chatRoutes }))
  const selectChatRoutes = vi.fn(async (_routes: ChatModelRouteSelection) => ({ ok: true as const, value: undefined }))

  render(<ModelSelect locked={false} available directory={directory} load={vi.fn()} select={vi.fn()} selectChatRoutes={selectChatRoutes} t={t} />)
  fireEvent.click(screen.getByRole('button', { name: /打开模型路由设置/ }))

  expect(await screen.findByRole('dialog')).toBeTruthy()
  const save = await screen.findByRole('button', { name: '保存' })
  await waitFor(() => { expect(save.hasAttribute('disabled')).toBe(false) })
  fireEvent.click(save)

  await waitFor(() => {
    expect(selectChatRoutes).toHaveBeenCalledWith({}, true, 'fastest', true)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

it('keeps Custom model routes editable without requesting filtered model choices', async () => {
  const route = { provider: 'local', model: 'model-a', name: 'local/model-a' }
  const chatRoutes = {
    operational: [route],
    tactical: [route],
    strategist: [route],
    selectedOperational: route,
    selectedTactical: route,
    selectedStrategist: route,
    currentTactical: null,
    currentStrategist: null,
    intelligenceLevel: 'custom',
  } satisfies NonNullable<ModelDirectoryState['chatRoutes']>
  const directory = createSnapshotStore<ModelDirectoryState>(state({ chatMode: true, chatRoutes }))
  const selectChatRoutes = vi.fn(async (_routes: ChatModelRouteSelection) => ({ ok: true as const, value: undefined }))
  const fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  onTestFinished(() => { vi.unstubAllGlobals() })

  render(<ModelSelect locked={false} available directory={directory} load={vi.fn()} select={vi.fn()} selectChatRoutes={selectChatRoutes} t={t} />)
  fireEvent.click(screen.getByRole('button', { name: /打开模型路由设置/ }))

  expect(await screen.findByRole('dialog')).toBeTruthy()
  expect(screen.queryByLabelText(/路由预览/)).toBeNull()
  expect(fetchMock).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: '保存' }).hasAttribute('disabled')).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: '保存' }))
  await waitFor(() => {
    expect(selectChatRoutes).toHaveBeenCalledWith({
      operational: { provider: 'local', model: 'model-a' },
      tactical: { provider: 'local', model: 'model-a' },
      strategist: { provider: 'local', model: 'model-a' },
    }, true, 'custom', true)
  })
})

it('does not show Free or Paid usage controls for Chat routing', () => {
  const route = { provider: 'chat-provider', model: 'chat-model', name: 'Chat model', parameterSizeB: 10 }
  const chatRoutes = {
    tactical: [route],
    strategist: [route],
    selectedTactical: route,
    selectedStrategist: route,
    currentTactical: null,
    currentStrategist: null,
  } satisfies NonNullable<ModelDirectoryState['chatRoutes']>
  const directory = createSnapshotStore<ModelDirectoryState>(state({ chatMode: true, chatRoutes }))
  render(<ModelSelect
    locked={false}
    available
    directory={directory}
    load={vi.fn()}
    select={vi.fn()}
    t={t}
  />)
  expect(screen.queryByText('Free')).toBeNull()
  expect(screen.queryByText('Paid')).toBeNull()
})

it('strips provider prefixes from Chat model labels', () => {
  const chatRoutes = {
    tactical: [{ provider: 'nvidia', model: 'nvidia/meta/llama-3.1-8b-instruct', name: 'nvidia/meta/llama-3.1-8b-instruct' }],
    strategist: [{ provider: 'nvidia', model: 'nvidia/mistralai/mixtral-8x22b-instruct-v0.1', name: 'nvidia/mistralai/mixtral-8x22b-instruct-v0.1' }],
    selectedTactical: { provider: 'nvidia', model: 'nvidia/meta/llama-3.1-8b-instruct', name: 'nvidia/meta/llama-3.1-8b-instruct' },
    selectedStrategist: { provider: 'nvidia', model: 'nvidia/mistralai/mixtral-8x22b-instruct-v0.1', name: 'nvidia/mistralai/mixtral-8x22b-instruct-v0.1' },
    currentTactical: null,
    currentStrategist: null,
  } satisfies NonNullable<ModelDirectoryState['chatRoutes']>
  const directory = createSnapshotStore<ModelDirectoryState>(state({ chatMode: true, chatRoutes }))
  render(
    <ModelSelect locked={false} available directory={directory} load={vi.fn()} select={vi.fn()} selectChatRoutes={vi.fn()} t={t} />
  )

  const trigger = screen.getByRole('button', { name: /打开模型路由设置/ })
  expect(trigger.textContent).toContain('高性价比')
  expect(trigger.textContent).not.toContain('智能等级')
  expect(trigger.textContent).not.toContain('llama')
  expect(trigger.textContent).not.toContain('mixtral')
  expect(screen.getByText('不可用 / 不可用 / 不可用', { exact: true })).toBeTruthy()
  fireEvent.click(trigger)
  expect(Array.from((screen.getByRole('combobox', { name: '战术模型' }) as HTMLSelectElement).options).map(option => option.textContent))
    .toEqual(['llama-3.1-8b-instruct'])
  expect(Array.from((screen.getByRole('combobox', { name: '战略模型' }) as HTMLSelectElement).options).map(option => option.textContent))
    .toEqual(['mixtral-8x22b-instruct-v0.1'])
})

it('does not open the provider menu when a Chat catalog has no route payload', () => {
  const load = vi.fn()
  const directory = createSnapshotStore<ModelDirectoryState>(state({ chatMode: true }))
  render(<ModelSelect
    locked={false}
    available
    directory={directory}
    load={load}
    select={vi.fn()}
    selectChatRoutes={vi.fn()}
    t={t}
  />)

  const trigger = screen.getByRole('button', { name: 'Chat 模型不可用，重新加载模型' })
  expect(trigger.textContent).toBe('智能等级')
  expect(trigger.getAttribute('aria-haspopup')).toBeNull()
  fireEvent.click(trigger)
  expect(screen.queryByRole('menu')).toBeNull()
  expect(load).toHaveBeenCalledTimes(1)
})
