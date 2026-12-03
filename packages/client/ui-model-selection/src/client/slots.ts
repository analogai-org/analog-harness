/**
 * Model selection surfaces' injected face. The input seat and composer dock
 * are declared and typed by ui-conversation; no SlotMap merge lives here.
 */
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { ChatModelRouteSelection, ModelSelection } from '@deepseek-ai/dsh-api-session-controller/types'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ModelDirectoryState } from './directory.ts'

/** Injected model directory and session operations shared by composer surfaces. */
export interface ModelSelectInjected {
  /** Whether this session supports Agent-bound model inspection and selection. */
  available: boolean
  /** The session's shared directory store (same instance the /model popup reads). */
  directory: SnapshotStore<ModelDirectoryState>
  /** Ensure the shared advisory catalog is loaded (errors land on the store). */
  load: () => void
  /**
   * Select a complete provider/model/reasoning selection.
   * @param selection - model selection and optional adapter-owned effort.
   * @returns the Host outcome, or undefined when this Session cannot select a model.
   */
  select: (selection: ModelSelection) => Promise<RemoteResult<void> | undefined>
  /** Save available Chat route selections and preferences; omitted routes retain saved assignments. */
  selectChatRoutes?: (routes: ChatModelRouteSelection, autoCycleModels: boolean, intelligenceLevel?: ChatModelRouteSelection['intelligenceLevel'], autoIntelligence?: boolean) => Promise<RemoteResult<void> | undefined>
}
