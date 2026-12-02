import { useEffect, useState, useCallback, useRef, type ReactNode } from 'react'
import { Button, Modal, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import { en } from './locales.ts'
import { ProviderModelPicker } from './ProviderModelPicker.tsx'
import { TaskModelAllocation } from './TaskModelAllocation.tsx'
import { providerDisplayLabel } from './provider-labels.ts'
import styles from './ModelsSection.module.css'

export interface ModelsSectionInjected {
  /** The desktop shell opens sign-in in an external browser without a popup handle. */
  opensAuthExternally: boolean
  /** Refresh model selectors after a committed Chat configuration change. */
  modelsChanged?: () => void
  controller: any
  hooks: any
  operations: any
  schema: any
  t: (key: keyof typeof en, params?: Readonly<Record<string, string>>) => string
}

export type ModelsSectionProps = Partial<ModelsSectionInjected> & {
  useSnapshot?: any
  renderSlot?: ((name: string, props?: any) => ReactNode) | undefined
}

export interface ProviderIdentity {
  provider: string
  displayName: string
}

export function needsSetup(_row: any, anyUsable: boolean): boolean {
  return !anyUsable
}

export function providerTargetLabel(target: ProviderIdentity): string {
  return target.displayName
}

export function providerCopy(template: string, target: ProviderIdentity): string {
  return template.replace(/\{provider\}/g, target.displayName)
}

export async function removeProviderProfile(
  _operations: any,
  _controller: any,
  _target: { settingsNs?: string; settingsPath?: readonly string[]; credentialRef?: string },
): Promise<string | undefined> {
  return undefined
}

interface ProviderPreset {
  id: string
  name: string
  baseUrl: string
  keyHint: string
  nameKey?: 'openAiApi' | 'anthropicApi'
}

const DEFAULT_PRESETS: ProviderPreset[] = [
  { id: 'openai_oauth', name: 'OpenAI Subscription (Codex)', baseUrl: 'https://api.openai.com/v1', keyHint: 'OAuth' },
  { id: 'anthropic_oauth', name: 'Anthropic Subscription (Claude Code)', baseUrl: 'https://api.anthropic.com/v1', keyHint: 'OAuth' },
  { id: 'openai', name: 'OpenAI', nameKey: 'openAiApi', baseUrl: 'https://api.openai.com/v1', keyHint: 'sk-...' },
  { id: 'anthropic', name: 'Anthropic', nameKey: 'anthropicApi', baseUrl: 'https://api.anthropic.com/v1', keyHint: 'sk-ant-...' },
  { id: 'ollama', name: 'Ollama (Local)', baseUrl: 'http://localhost:11434/v1', keyHint: 'None or ollama' },
  { id: 'gemini', name: 'Google Gemini', baseUrl: '', keyHint: 'AIzaSy...' },
  { id: 'nvidia', name: 'NVIDIA NIM', baseUrl: 'https://integrate.api.nvidia.com/v1', keyHint: 'nvapi-...' },
  { id: 'deepseek', name: 'Account API', baseUrl: 'https://api.deepseek.com/v1', keyHint: 'sk-...' },
  { id: 'grok', name: 'Grok (xAI)', baseUrl: 'https://api.x.ai/v1', keyHint: 'xai-...' },
  { id: 'mistral', name: 'Mistral AI', baseUrl: '', keyHint: '...' },
  { id: 'together', name: 'Together AI', baseUrl: '', keyHint: '...' },
  { id: 'openrouter', name: 'OpenRouter', baseUrl: '', keyHint: 'sk-or-...' },
  { id: 'perplexity', name: 'Perplexity', baseUrl: '', keyHint: 'pplx-...' },
  { id: 'cohere', name: 'Cohere', baseUrl: '', keyHint: '...' },
  { id: 'fireworks', name: 'Fireworks AI', baseUrl: '', keyHint: 'fw_...' },
  { id: 'xai', name: 'xAI (Grok)', baseUrl: '', keyHint: 'xai-...' },
  { id: 'cerebras', name: 'Cerebras', baseUrl: '', keyHint: 'csk-...' },
  { id: 'sambanova', name: 'SambaNova', baseUrl: '', keyHint: '...' },
  { id: 'vllm', name: 'vLLM / Local Server', baseUrl: 'http://localhost:8000/v1', keyHint: 'None or token' },
  { id: 'custom', name: 'Custom OpenAI-Compatible', baseUrl: '', keyHint: '...' },
]

const CHAT_BASE_URL = 'http://localhost:8071'

async function loadProviderModels(providerId: string, signal: AbortSignal): Promise<Array<{ id: string; name?: string }>> {
  const response = await fetch(`${CHAT_BASE_URL}/v1/providers/${encodeURIComponent(providerId)}/models`, { signal })
  if (!response.ok) throw new Error('Provider model listing failed')
  const body: unknown = await response.json()
  if (body === null || typeof body !== 'object' || !('data' in body) || !Array.isArray(body.data)) {
    throw new Error('Invalid provider model listing')
  }
  return body.data.flatMap((item: unknown) => {
    if (item === null || typeof item !== 'object' || !('id' in item) || typeof item.id !== 'string' || !item.id.trim()) return []
    return [{ id: item.id, ...'name' in item && typeof item.name === 'string' ? { name: item.name } : {} }]
  })
}

interface ProviderItem {
  id: string
  agent_id: string
  name: string
  display_name?: string
  provider_type?: string
  auth_type?: string
  base_url?: string
  api_key?: string
  has_key?: boolean
}

interface ModelItem {
  id: string
  agent_id: string
  type?: 'reasoning' | 'fast' | string
  model_type?: 'reasoning' | 'fast' | string
  name?: string
  model_name?: string
  provider_id: string
  max_tokens?: number | null
  max_output_tokens?: number | null
  parameter_size_b?: number | null
  parameter_size_min_b?: number | null
  parameter_size_max_b?: number | null
  parameter_size_source?: 'provider_reported' | 'catalog_verified' | 'comparative_estimate' | 'unknown' | string
  access_tier?: 'free' | 'paid' | 'unknown' | string
  routing_eligible?: boolean
  model_kind?: string
  classification_override?: boolean
  roles?: Array<'operational' | 'fast' | 'reasoning' | string>
}

interface ModelRoutingPolicy {
  minimum_operational_size_b: number
  minimum_tactical_size_b: number
  minimum_strategist_size_b: number
  maximum_operational_size_b: number
  maximum_tactical_size_b: number
  maximum_strategist_size_b: number
  intelligence_level: 'fastest' | 'balanced' | 'smartest' | 'custom'
  auto_intelligence: boolean
  minimum_fast_size_b?: number
  reasoning_boundary_size_b?: number
  auto_cycle_models: boolean
  procedure_activation_threshold: number
}

interface CurrentModel {
  id: string
  name: string
  provider_id: string
  parameter_size_b?: number | null
  type: 'fast' | 'reasoning'
}

interface RoutingStatus {
  fast: CurrentModel | null
  reasoning: CurrentModel | null
  operational: CurrentModel | null
}

interface AgentItem {
  id: string
  name: string
}

interface OAuthStatus {
  connected: boolean
  account_email?: string
  expires_in?: number
  tool?: string
}

/** Read the selected account without borrowing another connection's status. */
async function readOAuthStatus(
  provider: 'openai' | 'anthropic',
  connectionId: string | undefined,
  signal: AbortSignal,
): Promise<OAuthStatus> {
  const query = connectionId === undefined ? '' : `?connection_id=${encodeURIComponent(connectionId)}`
  const response = await fetch(`${CHAT_BASE_URL}/v1/auth/${provider}/status${query}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
  })
  if (!response.ok) throw new Error('Could not read subscription connection status')
  const data: unknown = await response.json()
  if (data === null || typeof data !== 'object' || !('connected' in data) || typeof data.connected !== 'boolean') {
    throw new Error('Invalid subscription connection status')
  }
  return {
    connected: data.connected,
    ...('account_email' in data && typeof data.account_email === 'string' ? { account_email: data.account_email } : {}),
  }
}

function OpenAIIcon({ style }: { style?: React.CSSProperties }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" style={style}>
      <path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1683a.071.071 0 0 1 .038.052v5.5826a4.5045 4.5045 0 0 1-4.4945 4.4947zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1683a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.597 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.406-.6669zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1636a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813l-.0048 6.7227zm1.1458-1.9776l2.5475-1.4725 2.5476 1.4725v2.9451l-2.5476 1.4725-2.5475-1.4725z" />
    </svg>
  )
}

function formatParameterSize(value: number): string {
  return value >= 1000 ? `${Number((value / 1000).toFixed(1))}T` : `${value}B`
}

function AnthropicIcon({ style }: { style?: React.CSSProperties }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" style={style}>
      <path d="M13.827 3.522h4.296L24 20.478h-4.296l-1.424-3.84H11.53l-1.424 3.84H5.81L11.688 3.522h2.139zm2.864 10.237L14.8 8.441l-1.891 5.318h3.782zM0 20.478l5.879-16.956h4.296L4.296 20.478H0z" />
    </svg>
  )
}

function openAIConnectionId(apiKey: string | undefined): string | undefined {
  const prefix = 'oauth:openai:'
  const connectionId = apiKey?.startsWith(prefix) ? apiKey.slice(prefix.length) : undefined
  return connectionId || undefined
}

function providerAuthStatusUrl(provider: ProviderItem): string | undefined {
  if (provider.auth_type !== 'subscription' && !provider.api_key?.startsWith('oauth:')) return undefined
  if (provider.provider_type === 'openai' || provider.api_key?.startsWith('oauth:openai:')) {
    const connectionId = openAIConnectionId(provider.api_key) ?? 'default'
    return `${CHAT_BASE_URL}/v1/auth/openai/status?connection_id=${encodeURIComponent(connectionId)}`
  }
  if (provider.provider_type === 'anthropic' || provider.api_key?.startsWith('oauth:anthropic:')) {
    return `${CHAT_BASE_URL}/v1/auth/anthropic/status`
  }
  return undefined
}

export function ModelsSection(_props?: ModelsSectionProps) {
  const t = _props?.t ?? ((key: keyof typeof en) => en[key])
  const presetLabel = (preset: ProviderPreset): string => preset.nameKey ? t(preset.nameKey) : preset.name
  const [_agents, setAgents] = useState<AgentItem[]>([])
  const [activeAgentId, setActiveAgentId] = useState<string>('default')
  const [providers, setProviders] = useState<ProviderItem[]>([])
  const [providerAuthStatuses, setProviderAuthStatuses] = useState<Record<string, OAuthStatus>>({})
  const [presets, setPresets] = useState<ProviderPreset[]>(DEFAULT_PRESETS)
  const [models, setModels] = useState<ModelItem[]>([])
  const [routingStatus, setRoutingStatus] = useState<RoutingStatus>({ fast: null, reasoning: null, operational: null })
  const [routingPolicy, setRoutingPolicy] = useState<ModelRoutingPolicy>({ minimum_operational_size_b: 20, minimum_tactical_size_b: 200, minimum_strategist_size_b: 200, maximum_operational_size_b: 200, maximum_tactical_size_b: 1000, maximum_strategist_size_b: 1000, intelligence_level: 'fastest', auto_intelligence: true, auto_cycle_models: true, procedure_activation_threshold: 3 })
  const [loading, setLoading] = useState<boolean>(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // OAuth statuses
  const [openAIAuth, setOpenAIAuth] = useState<OAuthStatus | null>(null)
  const [anthropicAuth, setAnthropicAuth] = useState<OAuthStatus | null>(null)
  const [oauthConnectionId, setOAuthConnectionId] = useState<string | undefined>(undefined)
  const [loggingInProvider, setLoggingInProvider] = useState<'openai' | 'anthropic' | null>(null)
  const oauthAttempt = useRef<AbortController | undefined>(undefined)

  // Provider Modal state
  const [providerModalOpen, setProviderModalOpen] = useState<boolean>(false)
  const [editingProvider, setEditingProvider] = useState<ProviderItem | null>(null)
  const [providerPreset, setProviderPreset] = useState<string>('openai')
  const [providerName, setProviderName] = useState<string>('OpenAI')
  const [providerBaseUrl, setProviderBaseUrl] = useState<string>('https://api.openai.com/v1')
  const [providerApiKey, setProviderApiKey] = useState<string>('')
  const [providerSaving, setProviderSaving] = useState<boolean>(false)

  // Model Modal state
  const [modelModalOpen, setModelModalOpen] = useState<boolean>(false)
  const [selectedProviderId, setSelectedProviderId] = useState<string>('')
  const [selectedModelName, setSelectedModelName] = useState<string>('')
  const [selectedMaxTokens, setSelectedMaxTokens] = useState<string>('')
  const [modelSaving, setModelSaving] = useState<boolean>(false)

  // Delete Provider confirm modal
  const [deletingProviderId, setDeletingProviderId] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    try {
      setLoading(true)
      setErrorMsg(null)

      // 1. Always use client-side DEFAULT_PRESETS
      setPresets(DEFAULT_PRESETS)

      // 2. Fetch agents
      let currentAgentId = activeAgentId
      const agentRes = await fetch(`${CHAT_BASE_URL}/v1/agents`)
      if (agentRes.ok) {
        const agentData = await agentRes.json()
        const agentList = Array.isArray(agentData) ? agentData : agentData.agents || []
        if (agentList.length > 0) {
          setAgents(agentList)
          if (!agentList.some((a: AgentItem) => a.id === currentAgentId)) {
            currentAgentId = agentList[0].id
            setActiveAgentId(currentAgentId)
          }
        }
      }

      // 3. Fetch providers
      let loadedProviders: ProviderItem[] = []
      const provRes = await fetch(`${CHAT_BASE_URL}/v1/providers`)
      if (provRes.ok) {
        const provData = await provRes.json()
        loadedProviders = Array.isArray(provData) ? provData : provData.providers || []
        setProviders(loadedProviders)
        const statuses = await Promise.all(loadedProviders.map(async provider => {
          const url = providerAuthStatusUrl(provider)
          if (url === undefined) return undefined
          const response = await fetch(url, { signal: AbortSignal.timeout(3000) }).catch(() => null)
          if (!response?.ok) return undefined
          const data: unknown = await response.json().catch(() => null)
          if (data === null || typeof data !== 'object' || !('connected' in data) || typeof data.connected !== 'boolean') return undefined
          return [provider.id, {
            connected: data.connected,
            ...('account_email' in data && typeof data.account_email === 'string' ? { account_email: data.account_email } : {}),
          }] as const
        }))
        setProviderAuthStatuses(Object.fromEntries(statuses.filter((entry): entry is readonly [string, OAuthStatus] => entry !== undefined)))
      }

      // 4. Fetch models and the user-scoped runtime classification policy.
      let loadedModels: ModelItem[] = []
      await fetch(`${CHAT_BASE_URL}/v1/agents/${currentAgentId}/models/sync`, { method: 'POST' }).catch(() => undefined)
      const modRes = await fetch(`${CHAT_BASE_URL}/v1/agents/${currentAgentId}/models`)
      if (modRes.ok) {
        const modData = await modRes.json()
        loadedModels = Array.isArray(modData) ? modData : modData.models || []
        setModels(loadedModels)
      }
      const policyRes = await fetch(`${CHAT_BASE_URL}/v1/model-routing-policy`)
      if (policyRes.ok) {
        const policy = await policyRes.json() as Partial<ModelRoutingPolicy>
        const minimumOperational = typeof policy.minimum_operational_size_b === 'number' ? policy.minimum_operational_size_b : 20
        const minimumTactical = typeof policy.minimum_tactical_size_b === 'number'
          ? policy.minimum_tactical_size_b
          : typeof policy.minimum_fast_size_b === 'number' ? policy.minimum_fast_size_b : 200
        const minimumStrategist = typeof policy.minimum_strategist_size_b === 'number'
          ? policy.minimum_strategist_size_b
          : typeof policy.reasoning_boundary_size_b === 'number' ? policy.reasoning_boundary_size_b : 200
        if (minimumOperational >= 0 && minimumTactical >= 0 && minimumStrategist >= 0) {
          setRoutingPolicy({
            minimum_operational_size_b: minimumOperational,
            minimum_tactical_size_b: minimumTactical,
            minimum_strategist_size_b: minimumStrategist,
            maximum_operational_size_b: typeof policy.maximum_operational_size_b === 'number' ? policy.maximum_operational_size_b : 200,
            maximum_tactical_size_b: typeof policy.maximum_tactical_size_b === 'number' ? policy.maximum_tactical_size_b : 1000,
            maximum_strategist_size_b: typeof policy.maximum_strategist_size_b === 'number' ? policy.maximum_strategist_size_b : 1000,
            intelligence_level: policy.intelligence_level === 'fastest' || policy.intelligence_level === 'balanced' || policy.intelligence_level === 'smartest' || policy.intelligence_level === 'custom' ? policy.intelligence_level : 'fastest',
            auto_intelligence: typeof policy.auto_intelligence === 'boolean' ? policy.auto_intelligence : true,
            auto_cycle_models: typeof policy.auto_cycle_models === 'boolean' ? policy.auto_cycle_models : true,
            procedure_activation_threshold: typeof policy.procedure_activation_threshold === 'number'
              && Number.isInteger(policy.procedure_activation_threshold)
              && policy.procedure_activation_threshold >= 1 && policy.procedure_activation_threshold <= 20
              ? policy.procedure_activation_threshold : 3,
          })
        }
      }
      const routingRes = await fetch(`${CHAT_BASE_URL}/v1/agents/${currentAgentId}/models/routing-status`).catch(() => null)
      if (routingRes?.ok) {
        const routing = await routingRes.json()
        if (routing !== null && typeof routing === 'object') {
          setRoutingStatus({
            fast: routing.fast && typeof routing.fast.id === 'string' ? routing.fast : null,
            reasoning: routing.reasoning && typeof routing.reasoning.id === 'string' ? routing.reasoning : null,
            operational: routing.operational && typeof routing.operational.id === 'string' ? routing.operational : null,
          })
        }
      }

    } catch (_error: unknown) {
      setErrorMsg(`Could not connect to Chat backend at ${CHAT_BASE_URL}. Ensure chat service is running.`)
    } finally {
      setLoading(false)
    }
  }, [activeAgentId])

  useEffect(() => {
    loadData()
  }, [loadData])

  useEffect(() => () => { oauthAttempt.current?.abort() }, [providerModalOpen, providerPreset])

  useEffect(() => {
    if (!providerModalOpen) return
    const provider = providerPreset === 'openai_oauth' ? 'openai'
      : providerPreset === 'anthropic_oauth' ? 'anthropic' : undefined
    if (provider === undefined || (provider === 'openai' && editingProvider === null)) return
    const controller = new AbortController()
    const connectionId = provider === 'openai'
      ? openAIConnectionId(editingProvider?.api_key) ?? 'default' : undefined
    void readOAuthStatus(provider, connectionId, controller.signal).then(status => {
      if (controller.signal.aborted) return
      if (provider === 'openai') setOpenAIAuth(status)
      else setAnthropicAuth(status)
    }).catch((_error: unknown) => {
      // An unavailable status leaves the account unconfirmed in this editor.
      if (controller.signal.aborted) return
      setErrorMsg(t('oauthStatusFailed'))
    })
    return () => { controller.abort() }
  }, [providerModalOpen, providerPreset, editingProvider])

  const handleOAuthLogin = (provider: 'openai' | 'anthropic') => {
    oauthAttempt.current?.abort()
    const controller = new AbortController()
    oauthAttempt.current = controller
    const connectionId = provider === 'openai' ? crypto.randomUUID() : undefined
    setOAuthConnectionId(connectionId)
    setLoggingInProvider(provider)
    setErrorMsg(null)
    if (provider === 'openai') setOpenAIAuth({ connected: false })
    else setAnthropicAuth({ connected: false })

    const query = new URLSearchParams({ agent_id: activeAgentId, create_provider: 'false' })
    if (connectionId !== undefined) query.set('connection_id', connectionId)
    const popup = window.open(
      `${CHAT_BASE_URL}/v1/auth/${provider}/login?${query}`,
      `${provider}_oauth_popup`,
      'width=620,height=750,menubar=no,toolbar=no',
    )
    if (popup === null && _props?.opensAuthExternally !== true) {
      controller.abort()
      setLoggingInProvider(null)
      setErrorMsg(t('oauthPopupBlocked'))
      return
    }

    let timer: ReturnType<typeof setTimeout> | undefined
    let checking = false
    const finish = (failure?: keyof typeof en) => {
      setLoggingInProvider(null)
      if (failure !== undefined) setErrorMsg(t(failure))
      controller.abort()
    }
    const poll = async () => {
      if (checking || controller.signal.aborted) return
      clearTimeout(timer)
      checking = true
      try {
        const status = await readOAuthStatus(provider, connectionId, controller.signal)
        if (controller.signal.aborted) return
        if (status.connected) {
          if (provider === 'openai') setOpenAIAuth(status)
          else {
            setAnthropicAuth(status)
            setProviderApiKey('oauth:anthropic:default')
          }
          finish()
          return
        }
      } catch (_error: unknown) {
        // A transient status failure is retried while the sign-in popup stays open.
        if (controller.signal.aborted) return
      } finally {
        checking = false
      }
      if (popup?.closed) {
        finish('oauthNotCompleted')
        return
      }
      timer = setTimeout(() => { void poll() }, 400)
    }
    const onMessage = (event: MessageEvent<unknown>) => {
      // The popup can return through a separate loopback origin; only backend status confirms sign-in.
      if (popup === null || event.source !== popup) return
      const data = event.data
      if (data === null || typeof data !== 'object' || !('type' in data)) return
      if (data.type === `${provider}_oauth_success` || data.type === 'oauth_success') void poll()
    }
    window.addEventListener('message', onMessage)
    controller.signal.addEventListener('abort', () => {
      clearTimeout(timer)
      window.removeEventListener('message', onMessage)
      popup?.close()
    }, { once: true })
    void poll()
  }

  // --- Provider Modal Actions ---
  const openAddProviderModal = () => {
    setEditingProvider(null)
    setProviderPreset('openai_oauth')
    setProviderName('OpenAI Subscription (Codex)')
    setProviderBaseUrl('https://api.openai.com/v1')
    setProviderApiKey('')
    setOAuthConnectionId(undefined)
    setOpenAIAuth(null)
    setLoggingInProvider(null)
    setProviderModalOpen(true)
  }

  const openEditProviderModal = (p: ProviderItem) => {
    setEditingProvider(p)
    setLoggingInProvider(null)
    const isOAuthKey = p.auth_type === 'subscription' || p.api_key?.startsWith('oauth:')
    let presetId = 'custom'
    if (isOAuthKey || p.name.toLowerCase().includes('codex') || p.display_name?.toLowerCase().includes('codex')) {
      if (p.name.toLowerCase().includes('openai') || p.display_name?.toLowerCase().includes('openai') || p.api_key?.includes('openai')) {
        presetId = 'openai_oauth'
      } else if (p.name.toLowerCase().includes('anthropic') || p.display_name?.toLowerCase().includes('anthropic') || p.api_key?.includes('anthropic')) {
        presetId = 'anthropic_oauth'
      }
    } else {
      const match = presets.find(pr => !pr.id.endsWith('_oauth') && (pr.id === p.provider_type || pr.baseUrl === p.base_url || pr.name.toLowerCase() === p.name.toLowerCase() || pr.id === p.name.toLowerCase()))
      presetId = match ? match.id : (p.name.toLowerCase() === 'openai' ? 'openai' : p.name.toLowerCase() === 'anthropic' ? 'anthropic' : 'custom')
    }
    setProviderPreset(presetId)
    setProviderName(providerDisplayLabel(p, t))
    setProviderBaseUrl(p.base_url || '')
    setProviderApiKey(p.api_key || '')
    const connectionId = presetId === 'openai_oauth' ? openAIConnectionId(p.api_key) ?? 'default' : undefined
    setOAuthConnectionId(connectionId)
    setOpenAIAuth(null)
    setProviderModalOpen(true)
  }

  const handlePresetChange = (presetId: string) => {
    setProviderPreset(presetId)
    setOAuthConnectionId(undefined)
    setOpenAIAuth(null)
    setAnthropicAuth(null)
    setLoggingInProvider(null)
    const match = presets.find(p => p.id === presetId)
    if (match) {
      if (presetId !== 'custom') {
        setProviderName(presetLabel(match))
        setProviderBaseUrl(match.baseUrl)
      }
    }
    if (presetId === 'openai_oauth') {
      setProviderApiKey('')
      setOAuthConnectionId(undefined)
    } else if (presetId === 'anthropic_oauth') {
      setProviderApiKey('oauth:anthropic:default')
      setOAuthConnectionId(undefined)
    } else if (presetId === 'openai' || presetId === 'anthropic') {
      setProviderApiKey('')
      setOAuthConnectionId(undefined)
    }
  }

  const handleSaveProvider = async () => {
    if (!providerName.trim()) return

    const isOpenAIOAuth = providerPreset === 'openai_oauth'
    const isAnthropicOAuth = providerPreset === 'anthropic_oauth'
    const isOAuth = isOpenAIOAuth || isAnthropicOAuth

    if (isOpenAIOAuth && !editingProvider && !openAIAuth?.connected) {
      setErrorMsg(t('oauthConnectRequired'))
      return
    }
    if (isOpenAIOAuth && !editingProvider && oauthConnectionId === undefined) {
      setErrorMsg(t('oauthConnectRequired'))
      return
    }
    if (isAnthropicOAuth && !anthropicAuth?.connected) {
      setErrorMsg('Please sign in with Anthropic before saving.')
      return
    }

    const effectiveApiKey = isOpenAIOAuth
      ? oauthConnectionId === undefined ? editingProvider?.api_key ?? '' : `oauth:openai:${oauthConnectionId}`
      : isAnthropicOAuth
        ? 'oauth:anthropic:default'
        : providerApiKey.trim()

    try {
      setProviderSaving(true)
      setErrorMsg(null)

      let providerType = 'openai'
      if (providerPreset.startsWith('anthropic')) providerType = 'anthropic'
      else if (providerPreset.startsWith('openai')) providerType = 'openai'
      else if (providerPreset.startsWith('gemini')) providerType = 'gemini'
      else if (providerPreset.startsWith('ollama')) providerType = 'ollama'
      else if (providerPreset.startsWith('nvidia')) providerType = 'nvidia'
      else if (providerPreset.startsWith('grok') || providerPreset.startsWith('xai')) providerType = 'xai'
      else if (providerPreset.startsWith('openrouter')) providerType = 'openrouter'
      else if (providerPreset.startsWith('mistral')) providerType = 'mistral'
      else if (providerPreset.startsWith('together')) providerType = 'together_ai'
      else if (providerPreset.startsWith('perplexity')) providerType = 'perplexity'
      else if (providerPreset.startsWith('deepseek')) providerType = 'deepseek'
      else providerType = providerPreset

      const authType = isOAuth ? 'subscription' : (effectiveApiKey ? 'api_key' : 'none')

      const payload: Record<string, any> = {
        name: providerName.trim(),
        display_name: providerName.trim(),
        provider_type: providerType,
        auth_type: authType,
        base_url: isOAuth ? (providerPreset === 'openai_oauth' ? 'https://api.openai.com/v1' : 'https://api.anthropic.com/v1') : (providerBaseUrl.trim() || null),
        api_key: effectiveApiKey,
        agent_id: activeAgentId,
      }

      let res: Response
      if (editingProvider) {
        res = await fetch(`${CHAT_BASE_URL}/v1/providers/${editingProvider.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      } else {
        res = await fetch(`${CHAT_BASE_URL}/v1/providers`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      }

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setErrorMsg(data.detail || 'Failed to save provider.')
        return
      }

      setProviderModalOpen(false)
      await loadData()
    } catch (err: any) {
      setErrorMsg('Failed to save provider: ' + (err?.message || 'Network error'))
    } finally {
      setProviderSaving(false)
    }
  }

  const handleDeleteProvider = async (providerId: string) => {
    try {
      setErrorMsg(null)
      const res = await fetch(`${CHAT_BASE_URL}/v1/providers/${providerId}`, {
        method: 'DELETE',
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setErrorMsg(data.detail || 'Failed to delete provider.')
        return
      }
      setDeletingProviderId(null)
      await loadData()
    } catch (err: any) {
      setErrorMsg('Failed to delete provider: ' + (err?.message || 'Network error'))
    }
  }

  // --- Model Modal Actions ---
  const getModelName = (m?: ModelItem) => m?.name || m?.model_name || 'Not Configured'
  const openAddModelModal = () => {
    setSelectedProviderId(providers[0]?.id || '')
    setSelectedModelName('')
    setSelectedMaxTokens('')
    setModelModalOpen(true)
  }

  const handleSaveModel = async () => {
    if (!selectedModelName.trim()) return
    try {
      setModelSaving(true)
      setErrorMsg(null)
      const maxTokens = selectedMaxTokens.trim() ? parseInt(selectedMaxTokens.trim(), 10) : null
      const payload: Record<string, any> = {
        name: selectedModelName.trim(),
        model_name: selectedModelName.trim(),
        provider_id: selectedProviderId,
        max_tokens: maxTokens,
        max_output_tokens: maxTokens,
        agent_id: activeAgentId,
      }

      const res = await fetch(`${CHAT_BASE_URL}/v1/agents/${activeAgentId}/models`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setErrorMsg(data.detail || 'Failed to save model configuration.')
        return
      }

      setModelModalOpen(false)
      await loadData()
      _props?.modelsChanged?.()
    } catch (err: any) {
      setErrorMsg('Failed to save model: ' + (err?.message || 'Network error'))
    } finally {
      setModelSaving(false)
    }
  }

  const handleDeleteModel = async (modelId: string) => {
    try {
      const response = await fetch(`${CHAT_BASE_URL}/v1/agents/${activeAgentId}/models/${modelId}`, { method: 'DELETE' })
      if (!response.ok) throw new Error('Failed to delete model')
      await loadData()
      _props?.modelsChanged?.()
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Failed to delete model')
    }
  }

  const updateRoutingPolicy = async (next: ModelRoutingPolicy) => {
    if (Math.min(next.minimum_operational_size_b, next.minimum_tactical_size_b, next.minimum_strategist_size_b) < 0
      || next.minimum_operational_size_b > next.maximum_operational_size_b
      || next.minimum_tactical_size_b > next.maximum_tactical_size_b
      || next.minimum_strategist_size_b > next.maximum_strategist_size_b
      || next.minimum_operational_size_b > next.minimum_tactical_size_b
      || next.minimum_tactical_size_b > next.minimum_strategist_size_b
      || next.maximum_operational_size_b > next.maximum_tactical_size_b
      || next.maximum_tactical_size_b > next.maximum_strategist_size_b) {
      setErrorMsg(t('modelsRangeMustBeMonotonic'))
      return
    }
    if (!Number.isInteger(next.procedure_activation_threshold)
      || next.procedure_activation_threshold < 1 || next.procedure_activation_threshold > 20) {
      setErrorMsg(t('procedureActivationThresholdInvalid'))
      return
    }
    setRoutingPolicy(next)
    const response = await fetch(`${CHAT_BASE_URL}/v1/model-routing-policy`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next),
    })
    await loadData()
    if (response.ok) {
      _props?.modelsChanged?.()
    } else {
      setErrorMsg('Failed to save model size thresholds.')
    }
  }

  const rangeHasModel = (role: 'operational' | 'tactical' | 'strategist', policy: ModelRoutingPolicy): boolean =>
    models.some(model => {
      const size = model.parameter_size_b
      if (model.routing_eligible === false || typeof size !== 'number') return false
      const modelMinimum = model.parameter_size_min_b ?? size
      const modelMaximum = model.parameter_size_min_b != null && model.parameter_size_max_b == null
        ? Number.POSITIVE_INFINITY
        : model.parameter_size_max_b ?? size
      const minimum = role === 'operational' ? policy.minimum_operational_size_b
        : role === 'tactical' ? policy.minimum_tactical_size_b : policy.minimum_strategist_size_b
      const maximum = role === 'operational' ? policy.maximum_operational_size_b
        : role === 'tactical' ? policy.maximum_tactical_size_b : policy.maximum_strategist_size_b
      return modelMinimum <= maximum && modelMaximum >= minimum
    })

  const changeRange = (role: 'operational' | 'tactical' | 'strategist', bound: 'minimum' | 'maximum', value: number) => {
    const minimumKey = `minimum_${role === 'tactical' ? 'tactical' : role}_size_b` as keyof ModelRoutingPolicy
    const maximumKey = `maximum_${role === 'tactical' ? 'tactical' : role}_size_b` as keyof ModelRoutingPolicy
    const next = { ...routingPolicy, intelligence_level: 'custom' as const, [bound === 'minimum' ? minimumKey : maximumKey]: value }
    const minimum = Number(next[minimumKey])
    const maximum = Number(next[maximumKey])
    if (minimum > maximum) {
      setErrorMsg(t('modelsRangeInvalid'))
      return
    }
    if (next.minimum_operational_size_b > next.minimum_tactical_size_b
      || next.minimum_tactical_size_b > next.minimum_strategist_size_b
      || next.maximum_operational_size_b > next.maximum_tactical_size_b
      || next.maximum_tactical_size_b > next.maximum_strategist_size_b) {
      setErrorMsg(t('modelsRangeMustBeMonotonic'))
      return
    }
    if (!rangeHasModel(role, next)) {
      setErrorMsg(t('modelsRangeMustIncludeModel'))
      return
    }
    void updateRoutingPolicy(next)
  }

  const applyIntelligenceLevel = (level: ModelRoutingPolicy['intelligence_level']) => {
    if (level === 'custom') {
      void updateRoutingPolicy({ ...routingPolicy, intelligence_level: 'custom' })
      return
    }
    const ranges = {
      fastest: { minimum_operational_size_b: 20, maximum_operational_size_b: 200, minimum_tactical_size_b: 200, maximum_tactical_size_b: 1000, minimum_strategist_size_b: 200, maximum_strategist_size_b: 1000 },
      balanced: { minimum_operational_size_b: 20, maximum_operational_size_b: 200, minimum_tactical_size_b: 1500, maximum_tactical_size_b: 2500, minimum_strategist_size_b: 3000, maximum_strategist_size_b: 5000 },
      smartest: { minimum_operational_size_b: 20, maximum_operational_size_b: 200, minimum_tactical_size_b: 6000, maximum_tactical_size_b: 10000, minimum_strategist_size_b: 6000, maximum_strategist_size_b: 10000 },
    }[level]
    void updateRoutingPolicy({ ...routingPolicy, ...ranges, intelligence_level: level })
  }

  const getModelRoles = (model: ModelItem): readonly string[] => model.roles ?? []
  const byParameterSize = (left: ModelItem, right: ModelItem) => (left.parameter_size_b ?? Number.POSITIVE_INFINITY) - (right.parameter_size_b ?? Number.POSITIVE_INFINITY)
  const operationalModels = models.filter(m => getModelRoles(m).includes('operational')).sort(byParameterSize)
  const reasoningModels = models.filter(m => getModelRoles(m).includes('reasoning')).sort(byParameterSize)
  const fastModels = models.filter(m => getModelRoles(m).includes('fast')).sort(byParameterSize)
  const excludedModels = models.filter(m => m.routing_eligible === false || getModelRoles(m).length === 0)
  const getProviderName = (provId?: string) => {
    if (!provId) return 'None'
    const found = providers.find(p => p.id === provId)
    return found ? providerDisplayLabel(found, t) : 'Unknown'
  }

  const isSelectedOAuth = providerPreset === 'openai_oauth' || providerPreset === 'anthropic_oauth'
  const renderModelRows = (sectionModels: ModelItem[], emptyMessage: string) => (
    <div className={styles.modelTableCard}>
      {sectionModels.length === 0 ? (
        <div className={styles.emptyState}>{emptyMessage}</div>
      ) : sectionModels.map(model => {
        const current = routingStatus.fast?.id === model.id || routingStatus.reasoning?.id === model.id
        const estimated = model.parameter_size_source === 'comparative_estimate'
        const count = model.parameter_size_b
        const minimum = model.parameter_size_min_b
        const maximum = model.parameter_size_max_b
        const size = count == null ? t('modelsSizeUnknown')
          : estimated && minimum != null && maximum != null && minimum !== maximum
            ? `~${formatParameterSize(minimum)}–${formatParameterSize(maximum)}`
            : estimated && minimum != null && maximum == null
              ? `~${formatParameterSize(minimum)}+`
              : `${estimated ? '~' : ''}${formatParameterSize(count)}`
        return (
          <div className={`${styles.modelRow} ${current ? styles.currentModelRow : ''}`} key={model.id}>
            <div className={styles.modelInfo}>
              <div className={styles.modelNameRow}>
                <strong>{getModelName(model)}</strong>
                {current && <span className={styles.currentBadge}>{t('modelsCurrentBadge')}</span>}
              </div>
              <span className={styles.modelMeta}>{getProviderName(model.provider_id)} · {size}</span>
            </div>
            <div className={styles.modelRowActions}>
              <Button variant="ghost" className={styles.deleteButton} onClick={() => { void handleDeleteModel(model.id) }}>Delete</Button>
            </div>
          </div>
        )
      })}
    </div>
  )

  return (
    <div className={styles.section}>
      {/* Header */}
      <div className={styles.pageHeader}>
        <h2 className={styles.pageTitle}>Models & Providers</h2>
        <p className={styles.pageSubtitle}>
          {t('modelsPageSubtitle')}
        </p>
      </div>

      {errorMsg && !providerModalOpen && (
        <div className={styles.diagnosticBanner}>
          {errorMsg}
        </div>
      )}

      {/* Section 2: Providers Table */}
      <div className={styles.sectionBlock}>
        <div className={styles.sectionHeaderWithSubtitle}>
          <h3 className={styles.sectionTitle}>Configured Providers</h3>
          <p className={styles.sectionSubtitle}>Active endpoint connections and credentials for this agent.</p>
        </div>

        <div className={styles.tableCard}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th className={styles.th}>Name</th>
                <th className={styles.th}>Base URL</th>
                <th className={styles.th}>Authentication</th>
                <th className={styles.th} style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {providers.length === 0 ? (
                <tr>
                  <td colSpan={4} className={styles.emptyState}>
                    {loading ? 'Loading providers...' : 'No providers configured yet. Click "+ Add Provider" below.'}
                  </td>
                </tr>
              ) : (
                providers.map(p => {
                  const isOAuthKey = p.auth_type === 'subscription' || p.api_key?.startsWith('oauth:')
                  const accountEmail = providerAuthStatuses[p.id]?.account_email
                  return (
                    <tr key={p.id}>
                      <td className={`${styles.td} ${styles.providerNameCell}`}>
                        <strong>{providerDisplayLabel(p, t)}</strong>
                        {isOAuthKey && providerAuthStatuses[p.id]?.connected && accountEmail && (
                          <span className={styles.providerAccount}>{accountEmail}</span>
                        )}
                      </td>
                      <td className={`${styles.td} ${styles.tdMonospace} ${styles.providerUrlCell}`}>{p.base_url || '-'}</td>
                      <td className={`${styles.td} ${styles.tdMonospace} ${styles.providerAuthCell}`}>
                        {isOAuthKey ? (
                          <span style={{ color: 'var(--dsw-alias-label-primary)', fontWeight: 500 }}>
                            OAuth Subscription
                          </span>
                        ) : p.api_key ? (
                          '••••••••••••••••'
                        ) : (
                          '(None / Local)'
                        )}
                      </td>
                      <td className={`${styles.td} ${styles.actionsCell}`}>
                        <div className={styles.actionButtonGroup}>
                          <Button
                            variant="outline"
                            onClick={() => openEditProviderModal(p)}
                          >
                            Edit
                          </Button>
                          <Button
                            variant="ghost"
                            className={styles.deleteButton}
                            onClick={() => setDeletingProviderId(p.id)}
                          >
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        <Button variant="primary" className={styles.addProviderBtn} onClick={openAddProviderModal}>
          + Add Provider
        </Button>
      </div>

      {/* Section 3: Models Configuration */}
      <div className={styles.sectionBlock}>
        <div className={styles.sectionHeaderWithSubtitle}>
          <h3 className={styles.sectionTitle}>Models</h3>
          <p className={styles.sectionSubtitle}>{t('modelsRuntimeClassification')} {t('modelsParameterSizeHint')}</p>
        </div>
        <div className={styles.routingPolicyBox}>
          <div className={styles.sectionHeaderWithSubtitle}>
            <strong>{t('modelsThresholdTitle')}</strong>
            <span className={styles.sectionSubtitle}>{t('modelsThresholdHint')}</span>
          </div>
          <div className={styles.routingToggleRow}>
            <div>
              <strong>{t('modelsIntelligence')}</strong>
              <span className={styles.sectionSubtitle}>{t('modelsIntelligenceHint')}</span>
            </div>
            <select className={styles.intelligenceSelect} aria-label={t('modelsIntelligence')} value={routingPolicy.intelligence_level} onChange={event => applyIntelligenceLevel(event.target.value as ModelRoutingPolicy['intelligence_level'])}>
              <option value="fastest">{t('modelsFastest')}</option>
              <option value="balanced">{t('modelsBalanced')}</option>
              <option value="smartest">{t('modelsSmartest')}</option>
              <option value="custom">{t('modelsCustom')}</option>
            </select>
          </div>
          <div className={styles.routingToggleRow}>
            <div>
              <strong>{t('modelsAutoIntelligence')}</strong>
              <span className={styles.sectionSubtitle}>{t('modelsAutoIntelligenceHint')}</span>
            </div>
            <Switch checked={routingPolicy.auto_intelligence} label={t('modelsAutoIntelligence')} onChange={auto_intelligence => { void updateRoutingPolicy({ ...routingPolicy, auto_intelligence }) }} />
          </div>
          <div className={styles.routingToggleRow}>
            <div>
              <strong>{t('modelsAutoCycle')}</strong>
              <span className={styles.sectionSubtitle}>{t('modelsAutoCycleHint')}</span>
            </div>
            <Switch
              checked={routingPolicy.auto_cycle_models}
              label={t('modelsAutoCycle')}
              onChange={(auto_cycle_models) => { void updateRoutingPolicy({ ...routingPolicy, auto_cycle_models }) }}
            />
          </div>
          <div className={styles.routingToggleRow}>
            <div>
              <strong>{t('procedureActivationThreshold')}</strong>
              <span className={styles.sectionSubtitle}>{t('procedureActivationThresholdHint')}</span>
            </div>
            <select
              className={styles.intelligenceSelect}
              aria-label={t('procedureActivationThreshold')}
              value={routingPolicy.procedure_activation_threshold}
              onChange={event => {
                void updateRoutingPolicy({
                  ...routingPolicy,
                  procedure_activation_threshold: Number(event.target.value),
                })
              }}
            >
              {Array.from({ length: 20 }, (_unused, index) => index + 1).map(count => (
                <option value={count} key={count}>{t('procedureActivationThresholdTimes', { count: String(count) })}</option>
              ))}
            </select>
          </div>
          <div className={styles.thresholdSliders}>
            <label className={styles.thresholdControl}>
              <span>{t('modelsOperationalMinimum')}</span>
              <div className={styles.thresholdRangeControl}>
                <div className={styles.dualSlider}>
                  <input aria-label={`${t('modelsOperationalMinimum')} ${t('modelsMinimum')}`} type="range" min="0" max="1000" step="1" value={routingPolicy.minimum_operational_size_b} onChange={event => changeRange('operational', 'minimum', Number(event.target.value))} />
                  <input aria-label={`${t('modelsOperationalMinimum')} ${t('modelsMaximum')}`} type="range" min="0" max="1000" step="1" value={routingPolicy.maximum_operational_size_b} onChange={event => changeRange('operational', 'maximum', Number(event.target.value))} />
                </div>
                <div className={styles.dualSliderLabels}>
                  <span aria-hidden="true">{formatParameterSize(routingPolicy.minimum_operational_size_b)}</span>
                  <span aria-hidden="true">{formatParameterSize(routingPolicy.maximum_operational_size_b)}</span>
                </div>
              </div>
            </label>
            <label className={styles.thresholdControl}>
              <span>{t('modelsTacticalMinimum')}</span>
              <div className={styles.thresholdRangeControl}>
                <div className={styles.dualSlider}>
                  <input aria-label={`${t('modelsTacticalMinimum')} ${t('modelsMinimum')}`} type="range" min="0" max="5000" step="1" value={routingPolicy.minimum_tactical_size_b} onChange={event => changeRange('tactical', 'minimum', Number(event.target.value))} />
                  <input aria-label={`${t('modelsTacticalMinimum')} ${t('modelsMaximum')}`} type="range" min="0" max="5000" step="1" value={routingPolicy.maximum_tactical_size_b} onChange={event => changeRange('tactical', 'maximum', Number(event.target.value))} />
                </div>
                <div className={styles.dualSliderLabels}>
                  <span aria-hidden="true">{formatParameterSize(routingPolicy.minimum_tactical_size_b)}</span>
                  <span aria-hidden="true">{formatParameterSize(routingPolicy.maximum_tactical_size_b)}</span>
                </div>
              </div>
            </label>
            <label className={styles.thresholdControl}>
              <span>{t('modelsStrategistMinimum')}</span>
              <div className={styles.thresholdRangeControl}>
                <div className={styles.dualSlider}>
                  <input aria-label={`${t('modelsStrategistMinimum')} ${t('modelsMinimum')}`} type="range" min="0" max="10000" step="1" value={routingPolicy.minimum_strategist_size_b} onChange={event => changeRange('strategist', 'minimum', Number(event.target.value))} />
                  <input aria-label={`${t('modelsStrategistMinimum')} ${t('modelsMaximum')}`} type="range" min="0" max="10000" step="1" value={routingPolicy.maximum_strategist_size_b} onChange={event => changeRange('strategist', 'maximum', Number(event.target.value))} />
                </div>
                <div className={styles.dualSliderLabels}>
                  <span aria-hidden="true">{formatParameterSize(routingPolicy.minimum_strategist_size_b)}</span>
                  <span aria-hidden="true">{formatParameterSize(routingPolicy.maximum_strategist_size_b)}</span>
                </div>
              </div>
            </label>
          </div>
        </div>

        <div className={styles.modelListHeader}>
          <Button variant="primary" onClick={openAddModelModal}>{t('modelsAdd')}</Button>
        </div>
        <div className={styles.currentModelBox}>
          <span>
            {t('modelsCurrentFast')}: <strong>{routingStatus.fast?.name ?? t('modelsCurrentNone')}</strong>
          </span>
          <span>
            {t('modelsCurrentReasoning')}: <strong>{routingStatus.reasoning?.name ?? t('modelsCurrentNone')}</strong>
          </span>
          <span>
            {t('modelsCurrentOperational')}: <strong>{routingStatus.operational?.name ?? t('modelsCurrentNone')}</strong>
          </span>
        </div>
        <div className={styles.modelListSection}>
          <div className={styles.modelSectionHeader}>
            <h4 className={styles.modelSectionTitle}>{t('modelsOperationalSectionTitle')}</h4>
            <span className={styles.sectionSubtitle}>{t('modelsOperationalSectionHint')}</span>
          </div>
          {renderModelRows(operationalModels, t('modelsNoOperationalModels'))}
        </div>
        <div className={styles.modelListSection}>
          <div className={styles.modelSectionHeader}>
            <h4 className={styles.modelSectionTitle}>{t('modelsFastSectionTitle')}</h4>
            <span className={styles.sectionSubtitle}>{t('modelsFastSectionHint')}</span>
          </div>
          {renderModelRows(fastModels, t('modelsNoFastModels'))}
        </div>
        <div className={styles.modelListSection}>
          <div className={styles.modelSectionHeader}>
            <h4 className={styles.modelSectionTitle}>{t('modelsReasoningSectionTitle')}</h4>
            <span className={styles.sectionSubtitle}>{t('modelsReasoningSectionHint')}</span>
          </div>
          {renderModelRows(reasoningModels, t('modelsNoReasoningModels'))}
        </div>
        {excludedModels.length > 0 && (
          <div className={styles.modelListSection}>
            <div className={styles.modelSectionHeader}>
              <h4 className={styles.modelSectionTitle}>{t('modelsExcludedSectionTitle')}</h4>
              <span className={styles.sectionSubtitle}>{t('modelsExcludedSectionHint')}</span>
            </div>
            {renderModelRows(excludedModels, t('modelsNoneDiscovered'))}
          </div>
        )}
        {models.length === 0 && <div className={styles.emptyState}>{t('modelsNoneDiscovered')}</div>}
      </div>

      <TaskModelAllocation agentId={activeAgentId} t={t} onChanged={_props?.modelsChanged} />

      {/* Add / Edit Provider Modal */}
      {providerModalOpen && (
        <Modal
          open={providerModalOpen}
          closeLabel="Close"
          title={editingProvider ? 'Edit Provider' : 'Add Provider'}
          onClose={() => setProviderModalOpen(false)}
        >
          <div className={styles.modalBody}>
            <div className={styles.formGroup}>
              <label className={styles.formLabel} htmlFor="provider-preset">Provider Preset</label>
              <select
                id="provider-preset"
                className={styles.formSelect}
                value={providerPreset}
                onChange={e => handlePresetChange(e.target.value)}
              >
                {presets.map(p => (
                  <option key={p.id} value={p.id}>
                    {presetLabel(p)}
                  </option>
                ))}
              </select>
            </div>

            {/* In-Modal OpenAI OAuth helper */}
            {providerPreset === 'openai_oauth' && (
              <div className={styles.modalOAuthBoxOpenAI}>
                <div className={styles.modalOAuthRow}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13, color: '#10a37f', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <OpenAIIcon style={{ color: '#10a37f' }} />
                      <span>Use OpenAI Subscription (Codex)</span>
                    </div>
                    <div aria-live="polite" style={{ fontSize: 11, color: 'var(--dsw-alias-label-tertiary)', marginTop: 2 }}>
                      {openAIAuth?.connected
                        ? t('oauthConnected', { account: openAIAuth.account_email || t('oauthAccountFallback') })
                        : t('openAIConnectDescription')}
                    </div>
                  </div>
                  {!editingProvider && !(oauthConnectionId !== undefined && openAIAuth?.connected) && (
                    <Button
                      variant="outline"
                      onClick={() => { handleOAuthLogin('openai') }}
                      disabled={loggingInProvider === 'openai'}
                    >
                      {loggingInProvider === 'openai' ? t('oauthConnecting') : t('oauthConnect')}
                    </Button>
                  )}
                </div>
              </div>
            )}

            {/* In-Modal Anthropic OAuth helper */}
            {providerPreset === 'anthropic_oauth' && (
              <div className={styles.modalOAuthBoxAnthropic}>
                <div className={styles.modalOAuthRow}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13, color: '#f59e0b', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <AnthropicIcon style={{ color: '#f59e0b' }} />
                      <span>Use Anthropic Subscription (Claude Code)</span>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--dsw-alias-label-tertiary)', marginTop: 2 }}>
                      {anthropicAuth?.connected
                        ? t('oauthConnected', { account: anthropicAuth.account_email || t('oauthAccountFallback') })
                        : t('oauthConnectDescription')}
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    onClick={() => { handleOAuthLogin('anthropic') }}
                    disabled={loggingInProvider === 'anthropic'}
                  >
                    {loggingInProvider === 'anthropic' ? t('oauthConnecting') : t('oauthConnect')}
                  </Button>
                </div>
              </div>
            )}

            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Display Name</label>
              <input
                className={styles.formInput}
                type="text"
                value={providerName}
                onChange={e => setProviderName(e.target.value)}
                placeholder="e.g. OpenAI, Anthropic, My Local LLM"
              />
            </div>

            {/* API Key input: completely hidden for OAuth providers */}
            {!isSelectedOAuth && (
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>
                  {providerPreset === 'ollama' || providerPreset === 'vllm' ? 'API Key (Not required for local servers)' : 'API Key'}
                </label>
                <input
                  className={styles.formInput}
                  type="password"
                  value={providerApiKey}
                  onChange={e => setProviderApiKey(e.target.value)}
                  placeholder={presets.find(p => p.id === providerPreset)?.keyHint || 'sk-...'}
                />
                <span className={styles.formHelp}>
                  {providerPreset === 'ollama' || providerPreset === 'vllm'
                    ? 'Local endpoints do not require an API key unless configured with one.'
                    : 'Your API key is securely saved directly in your Chat backend.'}
                </span>
              </div>
            )}

            {!isSelectedOAuth && (providerPreset === 'custom' || providerPreset === 'ollama' || providerPreset === 'vllm') && (
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Base URL</label>
                <input
                  className={styles.formInput}
                  type="text"
                  value={providerBaseUrl}
                  onChange={e => setProviderBaseUrl(e.target.value)}
                  placeholder={providerPreset === 'ollama' ? 'http://localhost:11434/v1' : 'https://...'}
                />
              </div>
            )}

            {errorMsg && <div className={styles.diagnosticBanner} role="alert">{errorMsg}</div>}
            <div className={styles.modalActions}>
              <Button variant="ghost" onClick={() => setProviderModalOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={() => { void handleSaveProvider() }} disabled={providerSaving || loggingInProvider !== null}>
                {providerSaving ? t('providerSaving') : editingProvider ? t('providerSave') : t('providerAdd')}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Add Model Modal */}
      {modelModalOpen && (
        <Modal
          open={modelModalOpen}
          closeLabel="Close"
          title={t('modelsAddTitle')}
          onClose={() => setModelModalOpen(false)}
        >
          <div className={styles.modalBody}>
            <div className={styles.formGroup}>
              <label className={styles.formLabel} htmlFor="model-provider-select">Provider</label>
              <select
                id="model-provider-select"
                className={styles.formSelect}
                value={selectedProviderId}
                onChange={e => setSelectedProviderId(e.target.value)}
              >
                {providers.length === 0 ? (
                  <option value="">No providers available</option>
                ) : (
                  providers.map(p => (
                    <option key={p.id} value={p.id}>
                      {providerDisplayLabel(p, t)}
                    </option>
                  ))
                )}
              </select>
            </div>

            <ProviderModelPicker
              providerId={selectedProviderId}
              provider={providers.find(p => p.id === selectedProviderId)}
              value={selectedModelName}
              onChange={setSelectedModelName}
              t={t}
              loadModels={loadProviderModels}
            />

            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Max Tokens (Optional)</label>
              <input
                className={styles.formInput}
                type="number"
                value={selectedMaxTokens}
                onChange={e => setSelectedMaxTokens(e.target.value)}
                placeholder="e.g. 4096 (leave empty for model default)"
              />
            </div>

            <div className={styles.modalActions}>
              <Button variant="ghost" onClick={() => setModelModalOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleSaveModel} disabled={modelSaving}>
                {modelSaving ? 'Saving...' : 'Save Model'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Confirm Delete Provider Modal */}
      {deletingProviderId && (
        <Modal
          open={Boolean(deletingProviderId)}
          closeLabel="Close"
          title="Delete Provider"
          onClose={() => setDeletingProviderId(null)}
        >
          <div className={styles.modalBody}>
            <p style={{ margin: 0, color: 'var(--dsw-alias-label-secondary)', fontSize: 13, lineHeight: '20px' }}>
              Are you sure you want to delete this provider configuration? Any model referencing it will need to be reconfigured.
            </p>
            <div className={styles.modalActions}>
              <Button variant="ghost" onClick={() => setDeletingProviderId(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={() => deletingProviderId && handleDeleteProvider(deletingProviderId)}
              >
                Delete Provider
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

