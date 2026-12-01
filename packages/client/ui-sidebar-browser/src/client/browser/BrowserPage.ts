/** Composition of one navigation provider and its presentation. */
import type { BrowserPresentation } from '../view/BrowserPresentation.ts'
import type { BrowserFrame } from './BrowserFrame.ts'
import type { BrowserTabState } from './BrowserPersistence.ts'
import type { SidebarBrowserControlAction, SidebarBrowserControlResult } from '@deepseek-ai/dsh-api-remotes/types'

/** Browser-page action handled by an in-app Chromium carrier. */
export type BrowserAutomationAction = Exclude<SidebarBrowserControlAction, { readonly kind: 'tabs' | 'open' | 'navigate' }>

/** Operations exposed only by carriers with browser-process access. */
export interface BrowserAutomation {
  /** @param action - safe page operation. @param signal - caller cancellation. @returns page result. */
  control(action: BrowserAutomationAction, signal: AbortSignal): Promise<SidebarBrowserControlResult>
}

/** Provider construction inputs; persistence does not enter the live navigation interface. */
export interface BrowserPageOptions {
  readonly initial: BrowserTabState | undefined
  readonly persist: (state: BrowserTabState) => void
  readonly openRequested: (url: string) => void
}

/** The owning controller disposes frame; UI mounts only presentation. */
export interface BrowserPage {
  readonly frame: BrowserFrame
  readonly presentation: BrowserPresentation
  /** Absent when the carrier cannot access a cross-origin page. */
  readonly automation?: BrowserAutomation
}

/** Construct an idle provider without attaching DOM; saved navigation waits for an explicit frame command. */
export type BrowserPageFactory = (options: BrowserPageOptions) => BrowserPage
