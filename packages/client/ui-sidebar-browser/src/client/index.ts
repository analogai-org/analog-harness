/** Register the HTTP(S) Browser tab type in the right Sidebar. */
import type { ShortcutCommandId } from '@deepseek-ai/dsh-client-shortcuts/client'
import type { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import { BrowserBody, type BrowserBodyProps } from './view/BrowserBody.tsx'
import { BrowserTitle } from './view/BrowserTitle.tsx'
import { createBrowserControllers } from './browser/BrowserController.ts'
import type { BrowserInjected } from './browser/BrowserController.ts'
import { createIframePage } from './pages.ts'
import { createElectronPage } from './electron/pages.ts'
import type { DesktopBrowserBridge } from '../types.ts'
import { browserWorkspace } from './electron/workspace.ts'
import type { BrowserPageFactory } from './browser/BrowserPage.ts'
import { BROWSER_ID, BROWSER_KIND, browserDefinition } from './definition.tsx'
import { en, zh } from './locales.ts'
import { createBrowserStore } from './browser/store.ts'
import type { SidebarBrowserControlAction, SidebarBrowserControlResult, SidebarBrowserTabId } from '@deepseek-ai/dsh-api-remotes/types'
import { parseBrowserAddress } from './browser/url.ts'

/** Apply the Browser tab identity after resolving it against the local inventory. */
function browserTabId(value: string): SidebarBrowserTabId {
  return brandString<SidebarBrowserTabId>(value)
}

export type { BrowserBodyProps } from './view/BrowserBody.tsx'
export type { BrowserControllerState, BrowserInjected, BrowserMountRequest } from './browser/BrowserController.ts'
export type { BrowserFrame, BrowserFrameState, BrowserLoadError, BrowserSandboxControl } from './browser/BrowserFrame.ts'
export type { BrowserPage, BrowserPageFactory, BrowserPageOptions } from './browser/BrowserPage.ts'
export type { BrowserPresentation } from './view/BrowserPresentation.ts'
export type { BrowserFailure, BrowserHistoryEntry, BrowserNavigationStatus, BrowserTabState } from './browser/BrowserPersistence.ts'
export type { SidebarBrowserKey } from './locales.ts'
export type { BrowserState } from './browser/store.ts'
export type { BrowserAddressFailure, BrowserAddressResult, BrowserTarget } from './browser/url.ts'

declare module '@deepseek-ai/dsh-client-ui-sidebar-right/client' {
  interface SidebarRightTabParamsMap {
    /** Optional initial Browser URL. */
    browser: { readonly url?: string }
  }
}

/** Required Browser services. */
export const inject = ['slots', 'locale', 'remote', 'sessions', 'sidebarRight', 'sidebarRightTabs']

/** Register the Browser type, localized guide entry, body, and title. */
export function apply(ctx: Context): void {
  const namespace = 'sidebarBrowser'
  const t = ctx.locale.bind(namespace)
  ctx.inject(['shortcuts'], (ctx) => {
    ctx.effect(() => ctx.shortcuts.register({
      id: 'browser.new' as ShortcutCommandId, label: () => t('guide.title'), aliases: ['browser', 'new browser tab'],
      defaults: {
        'desktop:macos': { code: 'KeyT', modifiers: ['primary'] },
        'desktop:windows': { code: 'KeyT', modifiers: ['primary'] },
        'desktop:linux': { code: 'KeyT', modifiers: ['primary'] },
        'web:macos': { code: 'KeyT', modifiers: ['primary', 'alt'] },
        'web:windows': { code: 'KeyT', modifiers: ['primary', 'alt'] },
      },
      // Each tab plugin owns its command's availability, localized refusal, and tab kind.
      /* jscpd:ignore-start */
      regions: ['page', 'editable', 'terminal'], modals: [],
      resolve: ({ target: element }) => {
        const target = ctx.sidebarRight.commandTarget(element)
        if (target === undefined) return { status: 'blocked', reason: t('shortcut.noSession') }
        return { status: 'handled', run: () => { ctx.sidebarRight.openTabFromTarget('browser', target) } }
      },
      /* jscpd:ignore-end */
    }), 'ui-sidebar-browser: shortcut')
  })
  const store = createBrowserStore()
  const openTabs = ctx.sidebarRight.openTabs
  const controllers = new Map<BrowserBodyProps['sessionId'], BrowserInjected>()
  const carrier = (globalThis as typeof globalThis & {
    dshDesktop?: { readonly protocolVersion: number; readonly browser?: DesktopBrowserBridge }
  }).dshDesktop
  const desktop = carrier?.protocolVersion === 1 ? carrier.browser : undefined
  ctx.effect(() => ctx.locale.register(namespace, { zh, en }), 'ui-sidebar-browser.copy')
  ctx.effect(() => ctx.sidebarRightTabs.register({ ...browserDefinition(t), keepMounted: desktop !== undefined }), 'ui-sidebar-browser.type')
  const installFrames = (scope: Context, factory: (sessionId: BrowserBodyProps['sessionId']) => BrowserPageFactory): void => {
    scope.effect(() => async () => {
      const pending = [...controllers.values()].map(controller => controller.dispose())
      controllers.clear()
      await Promise.all(pending)
    }, 'ui-sidebar-browser.frames')
    scope.effect(() => scope.slots.inject('sidebar.right.pane.tab', () => scope.slots.register({
      name: 'sidebar.right.pane.tab', key: BROWSER_ID, locale: namespace, store,
      inject: (sessionId, actions) => {
        const existing = controllers.get(sessionId)
        if (existing !== undefined) {
          existing.rebind(actions)
          return existing
        }
        const controller = createBrowserControllers(actions, factory(sessionId), tabId =>
          openTabs.getSnapshot().some(tab => tab.sessionId === sessionId && tab.tabId === tabId))
        controllers.set(sessionId, controller)
        return controller
      },
    }, BrowserBody)), 'ui-sidebar-browser.body')
  }
  if (desktop === undefined) installFrames(ctx, () => createIframePage)
  else ctx.inject(['workspaces'], (scope) => {
    installFrames(scope, sessionId => options => createElectronPage(options, desktop,
      signal => browserWorkspace(scope.workspaces.list, sessionId, signal)))
  })
  if (desktop !== undefined) {
    ctx.remote.$on('sidebar-browser/control', async function (request, next) {
      const sessionId = ctx.sessions.scopeOf(request.agent)
      if (sessionId === undefined || sessionId !== request.sessionId) return next()
      return handleBrowserControl(ctx, controllers, sessionId, request.tabId, request.action, request.signal)
    })
  }
  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
    name: 'sidebar.right.pane.tab.title', key: BROWSER_ID, store,
  }, BrowserTitle)), 'ui-sidebar-browser.title')
}

/** Route one model request to its owning Browser tab in this Desktop Client. */
async function handleBrowserControl(
  ctx: Context,
  controllers: ReadonlyMap<BrowserBodyProps['sessionId'], BrowserInjected>,
  sessionId: BrowserBodyProps['sessionId'],
  requestedTabId: SidebarBrowserTabId | undefined,
  action: SidebarBrowserControlAction,
  signal: AbortSignal | undefined,
): Promise<SidebarBrowserControlResult> {
  if (action.kind === 'tabs') {
    const tabs = openBrowserTabs(ctx, controllers, sessionId)
    return { ok: true, data: tabs }
  }
  if (action.kind === 'open') {
    const parsed = parseBrowserAddress(action.url, location.origin)
    if (!parsed.ok) return { ok: false, error: `Browser address rejected: ${parsed.reason}` }
    const before = new Set(openTabsFor(ctx, sessionId).map(tab => String(tab.tabId)))
    ctx.sidebarRight.openTabIn(sessionId, BROWSER_KIND, { params: { url: parsed.target.url }, revealIfOpened: false })
    const opened = openTabsFor(ctx, sessionId).find(tab => tab.kind === BROWSER_KIND && !before.has(String(tab.tabId)))
    return { ok: true, data: {
      url: parsed.target.url,
      ...(opened === undefined ? {} : { tabId: browserTabId(String(opened.tabId)) }),
    } }
  }
  const tabs = openTabsFor(ctx, sessionId)
  const active = ctx.sidebarRight.active()
  const selected = requestedTabId === undefined
    ? active?.kind === BROWSER_KIND ? tabs.find(tab => tab.tabId === active.id) : undefined
    : tabs.find(tab => String(tab.tabId) === requestedTabId)
  if (selected === undefined) return { ok: false, error: 'No matching Browser tab is open in this Session.' }
  const controller = controllers.get(sessionId)
  if (controller === undefined) return { ok: false, error: 'The Browser tab is not mounted in this Client.' }
  return controller.control(selected.tabId, action, signal ?? new AbortController().signal)
}

/** Read the Client's currently known Browser tabs for one Session. */
function openTabsFor(ctx: Context, sessionId: BrowserBodyProps['sessionId']) {
  return ctx.sidebarRight.openTabs.getSnapshot().filter(tab => tab.sessionId === sessionId && tab.kind === BROWSER_KIND)
}

/** Build model-readable tab metadata from the mounted Browser controllers. */
function openBrowserTabs(
  ctx: Context,
  controllers: ReadonlyMap<BrowserBodyProps['sessionId'], BrowserInjected>,
  sessionId: BrowserBodyProps['sessionId'],
) {
  const controller = controllers.get(sessionId)
  return openTabsFor(ctx, sessionId).map(tab => {
    const target = controller?.keyedHooks.browserState(String(tab.tabId))?.getSnapshot().frame.target
    return {
      tabId: browserTabId(String(tab.tabId)),
      url: target?.url ?? null,
      title: target?.title ?? null,
    }
  })
}
