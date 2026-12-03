/** Task allocations share Chat's operational, tactical, and strategist routes. */
import { useEffect, useRef, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ModelsSectionInjected } from './ModelsSection.tsx'
import styles from './ModelsSection.module.css'

const TASK_GROUPS = [
  { key: 'execution', tasks: ['agent_execution_easy', 'agent_execution_moderate', 'agent_execution_hard', 'skill_execution'] },
  { key: 'memory', tasks: ['memory_summarization', 'procedural_memory_summarization', 'procedural_memory_consolidation'] },
  { key: 'preprocessing', tasks: ['qa_synthesis', 'turn_classification', 'preprocessing', 'srl'] },
] as const
type Task = typeof TASK_GROUPS[number]['tasks'][number]
const TASKS: readonly Task[] = TASK_GROUPS.flatMap(group => group.tasks)
type ModelType = 'operational' | 'reasoning' | 'fast'
type Allocations = Record<Task, ModelType>
type State =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; value: Allocations; pending: Task | null; error: Task | null; saved: Task | null }

/** Validate Chat's task response before offering editable allocations. */
function allocations(body: unknown): Allocations {
  if (body === null || typeof body !== 'object') throw new Error('Invalid task allocation response')
  return Object.fromEntries(TASKS.map((task) => {
    const assignment: unknown = Reflect.get(body, task)
    if (assignment === null || typeof assignment !== 'object' || !('model_type' in assignment)
      || (assignment.model_type !== 'operational' && assignment.model_type !== 'fast' && assignment.model_type !== 'reasoning')) {
      throw new Error(`Invalid task allocation: ${task}`)
    }
    return [task, assignment.model_type]
  })) as Allocations
}

/**
 * Edit the same task allocations as Chat's dashboard; each choice saves immediately.
 * @param props - current Chat agent, localized copy, and post-commit catalog invalidation.
 * @returns the task allocation controls with query and field feedback.
 */
export function TaskModelAllocation({ agentId, t, modelState, loading, failed, onRetry, onChanged }: {
  agentId: string
  t: ModelsSectionInjected['t']
  modelState: unknown
  loading: boolean
  failed: boolean
  onRetry: () => void
  onChanged?: (() => void) | undefined
}) {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const lifecycle = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    lifecycle.current = controller
    return () => { controller.abort() }
  }, [agentId])

  useEffect(() => {
    if (loading) {
      setState({ kind: 'loading' })
      return
    }
    if (failed) {
      setState({ kind: 'error' })
      return
    }
    try {
      if (modelState === null || typeof modelState !== 'object' || !('task_models' in modelState)) {
        throw new Error('Missing task allocations in Chat model state')
      }
      const value = allocations(modelState.task_models)
      setState({ kind: 'ready', value, pending: null, error: null, saved: null })
    } catch (_taskAllocationSnapshotInvalid) {
      setState({ kind: 'error' })
    }
  }, [agentId, modelState, loading, failed])

  const save = async (task: Task, modelType: ModelType): Promise<void> => {
    const controller = lifecycle.current
    if (controller === null || state.kind !== 'ready' || state.pending !== null) return
    if (state.value[task] === modelType) return
    setState({ ...state, pending: task, error: null, saved: null })
    try {
      controller.signal.throwIfAborted()
      const response = await fetch(`http://localhost:8071/v1/agents/${encodeURIComponent(agentId)}/task-models/${task}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model_type: modelType }), signal: controller.signal,
      })
      if (!response.ok) throw new Error('Could not save task allocation')
      const result: unknown = await response.json()
      if (result === null || typeof result !== 'object' || !('model_type' in result) || result.model_type !== modelType) {
        throw new Error('Invalid saved task allocation')
      }
      if (controller.signal.aborted) return
      setState({ kind: 'ready', value: { ...state.value, [task]: modelType }, pending: null, error: null, saved: task })
      onChanged?.()
    } catch (_taskAllocationSaveFailed) {
      if (!controller.signal.aborted) setState({ ...state, pending: null, error: task, saved: null })
    }
  }

  return <section className={styles.sectionBlock} aria-label={t('taskAllocationTitle')}>
    <div className={styles.sectionHeaderWithSubtitle}>
      <h3 className={styles.taskTitle}>{t('taskAllocationTitle')}</h3>
      <p className={styles.sectionSubtitle}>{t('taskAllocationDescription')}</p>
    </div>
    {state.kind === 'error' ? <div role="alert">
      {t('taskAllocationLoadFailed')}{' '}
      <Button variant="outline" onClick={onRetry}>{t('retry')}</Button>
    </div> : <div aria-busy={state.kind === 'loading' || state.pending !== null}>
      <div className={styles.taskGroups}>
        {TASK_GROUPS.map(group => <div className={styles.taskGroup} key={group.key}>
          <h4 className={styles.taskGroupTitle}>{t(`taskGroup.${group.key}`)}</h4>
          <div className={styles.taskGrid}>
            {group.tasks.map(task => <label className={styles.taskCard} key={task}>
              <span className={styles.taskTitle}>{t(`task.${task}.label`)}</span>
              <span className={styles.taskDescription}>{t(`task.${task}.description`)}</span>
              <select className={styles.formSelect}
                value={state.kind === 'ready' ? state.value[task] : ''}
                disabled={state.kind !== 'ready' || state.pending !== null}
                aria-label={t(`task.${task}.label`)}
                onChange={(event) => {
                  const modelType = event.target.value === 'reasoning'
                    ? 'reasoning'
                    : event.target.value === 'operational' ? 'operational' : 'fast'
                  void save(task, modelType)
                }}>
                {state.kind === 'loading' && <option value="">{t('providerModelCatalogLoading')}</option>}
                <option value="operational">{t('taskOperationalModel')}</option>
                <option value="fast">{t('taskFastModel')}</option>
                <option value="reasoning">{t('taskReasoningModel')}</option>
              </select>
              <span className={styles.taskFeedback} role="status">
                {state.kind === 'ready' && (state.error === task ? t('taskAllocationSaveFailed')
                  : state.saved === task ? t('taskAllocationSaved') : '')}
              </span>
            </label>)}
          </div>
        </div>)}
      </div>
    </div>}
  </section>
}
