/**
 * Type face of the forwarded-Host-event allowlist: the consumer key projection
 * and the selection seat it fills. The allowlist VALUE lives in
 * `./remote-events.ts`, keeping this module type-only per the package
 * convention; both compiler faces list both files, so the Host forwarding loop
 * and the consumer `ctx.remote.$on` key face read one declaration instead of
 * two copies that could drift.
 *
 * @module @deepseek-ai/dsh-api-remotes/types
 */

import type { API_REMOTE_FORWARDED_EVENTS } from './remote-events.ts'
import type { Agent } from '@deepseek-ai/dsh-agent/types'
import type { Scoped } from '@deepseek-ai/dsh-scope'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { JsonValue } from '@deepseek-ai/dsh-util-values'
import type { Branded } from '@deepseek-ai/dsh-brand'

/** Opaque id of an open in-app Browser tab. */
export type SidebarBrowserTabId = Branded<'SidebarBrowserTabId'>

/** Type projection of the allowlist; the consumer and the Host read this one. */
export type ApiRemoteForwardedEvent = typeof API_REMOTE_FORWARDED_EVENTS[number]['event']

/** One operation against the Chromium page in a Session's Desktop Sidebar. */
export type SidebarBrowserControlAction =
  | { readonly kind: 'tabs' }
  | { readonly kind: 'open'; readonly url: string }
  | { readonly kind: 'navigate'; readonly url: string }
  | { readonly kind: 'snapshot' }
  | { readonly kind: 'click'; readonly index: number }
  | { readonly kind: 'type'; readonly index: number; readonly text: string }
  | { readonly kind: 'press-key'; readonly key: 'Enter' | 'Tab' | 'Escape' | 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight' | 'Backspace' | 'Delete' | 'Space' }
  | { readonly kind: 'scroll'; readonly direction: 'up' | 'down' }

/** Client-safe request routed to the Browser tab owned by one Session. */
export interface SidebarBrowserControlRequest {
  /** Agent identity projected to its matching Client Context. */
  readonly agent: Agent
  /** Session whose Sidebar Browser is controlled. */
  readonly sessionId: SessionId
  /** Optional open Browser tab; omitted commands use the active Browser tab. */
  readonly tabId?: SidebarBrowserTabId
  /** Requested page operation. */
  readonly action: SidebarBrowserControlAction
  /** Cancellation lifetime of the pending operation. */
  readonly signal?: AbortSignal
}

/** Result returned by one Desktop Sidebar Browser operation. */
export type SidebarBrowserControlResult =
  | { readonly ok: true; readonly data: JsonValue }
  | { readonly ok: false; readonly error: string }

declare module '@deepseek-ai/cordis' {
  interface Events {
    /**
     * Route one browser operation to the Client that owns the matching Session.
     * @param request - Session and Chromium operation.
     * @mode waterfall
     */
    'sidebar-browser/control'(
      this: Scoped<Agent>,
      request: SidebarBrowserControlRequest,
      next: () => Promise<SidebarBrowserControlResult>,
    ): Promise<SidebarBrowserControlResult>
  }
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteEventSelection extends Record<ApiRemoteForwardedEvent, true> {}
}
