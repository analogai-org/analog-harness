/** Desktop setup for primary providers and optional free fallback models. */
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { StateDot } from '@deepseek-ai/dsh-client-ui-primitives/src/StateDot.tsx'
import type { WelcomeApi, AnalogSetupParams } from '../welcome-api.ts'

interface ProviderPreset {
  name: string
  baseUrl: string
  teacherModel: string
  studentModel: string
  keyRequired: boolean
}

interface OAuthStatus {
  connected: boolean
  account_email?: string
  expires_at?: number
  expires_in?: number
  tool?: string
}

function OpenAIIcon({ style }: { style?: React.CSSProperties }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" style={style}>
      <path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1683a.071.071 0 0 1 .038.052v5.5826a4.5045 4.5045 0 0 1-4.4945 4.4947zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1683a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.597 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.406-.6669zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1636a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813l-.0048 6.7227zm1.1458-1.9776l2.5475-1.4725 2.5476 1.4725v2.9451l-2.5476 1.4725-2.5475-1.4725z" />
    </svg>
  )
}

function AnthropicIcon({ style }: { style?: React.CSSProperties }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" style={style}>
      <path d="M13.827 3.522h4.296L24 20.478h-4.296l-1.424-3.84H11.53l-1.424 3.84H5.81L11.688 3.522h2.139zm2.864 10.237L14.8 8.441l-1.891 5.318h3.782zM0 20.478l5.879-16.956h4.296L4.296 20.478H0z" />
    </svg>
  )
}

const CHAT_BASE_URL = 'http://localhost:8071'

const PRESET_MODELS: Record<string, Array<{ id: string; name?: string }>> = {
  openai_oauth: [
    { id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol' },
    { id: 'gpt-6.2-astra', name: 'GPT-6.2 Astra' },
    { id: 'gpt-6.1-terra', name: 'GPT-6.1 Terra (Terra)' },
    { id: 'gpt-6.1-sol', name: 'GPT-6.1 Sol' },
    { id: 'gpt-6-astra', name: 'GPT-6 Astra (Astra)' },
    { id: 'gpt-6-sol', name: 'GPT-6 Sol' },
    { id: 'gpt-6-luna', name: 'GPT-6 Luna (Luna)' },
    { id: 'gpt-5.6-sol', name: 'GPT-5.6 Sol' },
    { id: 'gpt-5.6-terra', name: 'GPT-5.6 Terra' },
    { id: 'gpt-5.6-luna', name: 'GPT-5.6 Luna' },
  ],
  anthropic_oauth: [
    { id: 'claude-3-7-sonnet-20250219', name: 'Claude 3.7 Sonnet' },
    { id: 'claude-3-5-sonnet-20241022', name: 'Claude 3.5 Sonnet' },
    { id: 'claude-3-5-haiku-20241022', name: 'Claude 3.5 Haiku' },
    { id: 'claude-opus-4.7', name: 'Claude Opus 4.7' },
    { id: 'claude-opus-4.5', name: 'Claude Opus 4.5' },
    { id: 'claude-fable-5', name: 'Claude Fable 5' },
    { id: 'claude-haiku-4.5', name: 'Claude Haiku 4.5' },
    { id: 'claude-3-opus-20240229', name: 'Claude 3 Opus' },
  ],
  openai: [
    { id: 'o3-mini', name: 'o3-mini' },
    { id: 'o1', name: 'o1' },
    { id: 'o1-mini', name: 'o1-mini' },
    { id: 'gpt-4o', name: 'GPT-4o' },
    { id: 'gpt-4o-mini', name: 'GPT-4o Mini' },
    { id: 'gpt-4-turbo', name: 'GPT-4 Turbo' },
  ],
  anthropic: [
    { id: 'claude-3-7-sonnet-20250219', name: 'Claude 3.7 Sonnet' },
    { id: 'claude-3-5-sonnet-20241022', name: 'Claude 3.5 Sonnet' },
    { id: 'claude-3-5-haiku-20241022', name: 'Claude 3.5 Haiku' },
    { id: 'claude-opus-4.7', name: 'Claude Opus 4.7' },
    { id: 'claude-opus-4.5', name: 'Claude Opus 4.5' },
    { id: 'claude-fable-5', name: 'Claude Fable 5' },
    { id: 'claude-haiku-4.5', name: 'Claude Haiku 4.5' },
    { id: 'claude-3-opus-20240229', name: 'Claude 3 Opus' },
  ],
  deepseek: [
    { id: 'deepseek-reasoner', name: 'DeepSeek R1 (Reasoner)' },
    { id: 'deepseek-chat', name: 'DeepSeek V3 (Chat)' },
    { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro' },
    { id: 'deepseek-v4-flash', name: 'DeepSeek V4 Flash' },
  ],
  gemini: [
    { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro' },
    { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash' },
    { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash' },
    { id: 'gemini-1.5-pro', name: 'Gemini 1.5 Pro' },
    { id: 'gemini-1.5-flash', name: 'Gemini 1.5 Flash' },
    { id: 'gemini-3.5-flash', name: 'Gemini 3.5 Flash' },
    { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash' },
  ],
  grok: [
    { id: 'grok-2-1212', name: 'Grok 2' },
    { id: 'grok-2-vision-1212', name: 'Grok 2 Vision' },
    { id: 'grok-beta', name: 'Grok Beta' },
    { id: 'grok-4.3', name: 'Grok 4.3' },
    { id: 'grok-4.5', name: 'Grok 4.5' },
  ],
  openrouter: [
    { id: 'deepseek/deepseek-r1', name: 'DeepSeek R1 (OpenRouter)' },
    { id: 'deepseek/deepseek-chat', name: 'DeepSeek V3 (OpenRouter)' },
    { id: 'anthropic/claude-3.7-sonnet', name: 'Claude 3.7 Sonnet (OpenRouter)' },
    { id: 'anthropic/claude-3.5-haiku', name: 'Claude 3.5 Haiku (OpenRouter)' },
    { id: 'openai/gpt-4o', name: 'GPT-4o (OpenRouter)' },
    { id: 'openai/o3-mini', name: 'o3-mini (OpenRouter)' },
  ],
  ollama: [
    { id: 'llama3.3', name: 'Llama 3.3' },
    { id: 'llama3.1', name: 'Llama 3.1' },
    { id: 'qwen2.5-coder', name: 'Qwen 2.5 Coder' },
    { id: 'deepseek-r1', name: 'DeepSeek R1' },
    { id: 'mistral', name: 'Mistral' },
  ],
  vllm: [
    { id: 'default', name: 'vLLM Model' },
  ],
}

void PRESET_MODELS

const DEFAULT_WELCOME_PRESETS: Record<string, ProviderPreset> = {
  openai_oauth: {
    name: 'OpenAI Subscription (Codex)',
    baseUrl: 'https://api.openai.com/v1',
    teacherModel: 'gpt-6-astra',
    studentModel: 'gpt-6-luna',
    keyRequired: false,
  },
  anthropic_oauth: {
    name: 'Anthropic Subscription (Claude Code)',
    baseUrl: 'https://api.anthropic.com/v1',
    teacherModel: 'claude-3-7-sonnet-20250219',
    studentModel: 'claude-3-5-haiku-20241022',
    keyRequired: false,
  },
  openai: {
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    teacherModel: 'o3-mini',
    studentModel: 'gpt-4o-mini',
    keyRequired: true,
  },
  anthropic: {
    name: 'Anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    teacherModel: 'claude-3-7-sonnet-20250219',
    studentModel: 'claude-3-5-haiku-20241022',
    keyRequired: true,
  },
  ollama: {
    name: 'Ollama (Local)',
    baseUrl: 'http://localhost:11434/v1',
    teacherModel: 'llama3.3',
    studentModel: 'llama3.1',
    keyRequired: false,
  },
  gemini: {
    name: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    teacherModel: 'gemini-2.5-pro',
    studentModel: 'gemini-2.5-flash',
    keyRequired: true,
  },
  deepseek: {
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    teacherModel: 'deepseek-reasoner',
    studentModel: 'deepseek-chat',
    keyRequired: true,
  },
  grok: {
    name: 'xAI Grok',
    baseUrl: 'https://api.x.ai/v1',
    teacherModel: 'grok-2-1212',
    studentModel: 'grok-beta',
    keyRequired: true,
  },
  openrouter: {
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    teacherModel: 'deepseek/deepseek-r1',
    studentModel: 'deepseek/deepseek-chat',
    keyRequired: true,
  },
  vllm: {
    name: 'vLLM / Local OpenAI compatible',
    baseUrl: 'http://localhost:8000/v1',
    teacherModel: 'default',
    studentModel: 'default',
    keyRequired: false,
  },
  custom: {
    name: 'Custom Provider',
    baseUrl: '',
    teacherModel: '',
    studentModel: '',
    keyRequired: false,
  },
}

const FREE_PROVIDER_STEPS = [
  { type: 'openrouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', keyUrl: 'https://openrouter.ai/keys', instructionKey: 'freeOpenRouterInstructions' },
  { type: 'nvidia', name: 'NVIDIA NIM', baseUrl: 'https://integrate.api.nvidia.com/v1', keyUrl: 'https://build.nvidia.com/settings/api-keys', instructionKey: 'freeNvidiaInstructions' },
  { type: 'gemini', name: 'Google AI Studio', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', keyUrl: 'https://aistudio.google.com/app/apikey', instructionKey: 'freeGeminiInstructions' },
] as const

export function Welcome({ api }: { api: WelcomeApi }) {
  const [step, setStep] = useState<'entry' | 'primary' | 'fallbackOffer' | 'fallback' | 'ready'>('entry')
  const [includePrimary, setIncludePrimary] = useState(true)
  const [freeProviderIndex, setFreeProviderIndex] = useState(0)
  const [freeKeys, setFreeKeys] = useState<Record<string, string>>({})
  const [freeKey, setFreeKey] = useState('')
  const providers = DEFAULT_WELCOME_PRESETS
  const messages = api.messages
  const [providerType, setProviderType] = useState('openai_oauth')
  const [apiKey, setApiKey] = useState('')
  const [baseUrl, setBaseUrl] = useState(DEFAULT_WELCOME_PRESETS.openai_oauth?.baseUrl || '')

  // OAuth statuses
  const [openAIAuth, setOpenAIAuth] = useState<OAuthStatus | null>(null)
  const [anthropicAuth, setAnthropicAuth] = useState<OAuthStatus | null>(null)
  const [loggingInProvider, setLoggingInProvider] = useState<'openai' | 'anthropic' | null>(null)
  const previousOAuthExpiry = useRef<number | undefined>(undefined)

  const [busy, setBusy] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [error, setError] = useState('')
  const mounted = useRef(true)

  const checkAuthStatuses = async () => {
    try {
      const [oRes, aRes] = await Promise.all([
        fetch(`${CHAT_BASE_URL}/v1/auth/openai/status`, { signal: AbortSignal.timeout(3000) }).catch(() => null),
        fetch(`${CHAT_BASE_URL}/v1/auth/anthropic/status`, { signal: AbortSignal.timeout(3000) }).catch(() => null),
      ])
      if (mounted.current && oRes && oRes.ok) {
        const data = await oRes.json()
        setOpenAIAuth({
          connected: Boolean(data.connected) && data.is_expired !== true,
          expires_at: data.expires_at,
          account_email: data.account_email,
          expires_in: data.expires_in,
          tool: data.tool,
        })
      }
      if (mounted.current && aRes && aRes.ok) {
        const data = await aRes.json()
        setAnthropicAuth({
          connected: Boolean(data.connected) && data.is_expired !== true,
          expires_at: data.expires_at,
          account_email: data.account_email,
          expires_in: data.expires_in,
          tool: data.tool,
        })
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    mounted.current = true
    document.title = 'Analog AI Harness Setup'

    void checkAuthStatuses()

    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    if (step !== 'primary' || !loggingInProvider) return
    const controller = new AbortController()
    const deadline = Date.now() + 120_000
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(3000)])
      const status = await fetch(`${CHAT_BASE_URL}/v1/auth/${loggingInProvider}/status`, { signal })
        .then(response => response.ok ? response.json() : null)
        .catch(() => null)
      if (controller.signal.aborted) return
      if (status?.connected && status.is_expired !== true
        && (previousOAuthExpiry.current === undefined || status.expires_at !== previousOAuthExpiry.current)) {
        setLoggingInProvider(null)
        setIncludePrimary(true)
        setStep('fallbackOffer')
        void checkAuthStatuses()
        void api.focusWelcome?.().catch(() => undefined)
        return
      }
      if (Date.now() < deadline) timer = setTimeout(() => { void poll() }, 1000)
      else setLoggingInProvider(null)
    }
    timer = setTimeout(() => { void poll() }, 1000)
    return () => { controller.abort(); clearTimeout(timer) }
  }, [api, loggingInProvider, step])

  const handleOAuthLogin = async (pType: 'openai' | 'anthropic') => {
    setError('')
    const previous = pType === 'openai' ? openAIAuth : anthropicAuth
    previousOAuthExpiry.current = previous?.connected ? previous.expires_at : undefined
    setLoggingInProvider(pType)
    try {
      void fetch(`${CHAT_BASE_URL}/v1/auth/${pType}/tools/login?agent_id=default`, {
        method: 'POST', signal: AbortSignal.timeout(3000),
      }).catch(() => null)
      const loginUrl = `${CHAT_BASE_URL}/v1/auth/${pType}/login?agent_id=default&create_provider=false&desktop_setup=true`
      if (api.openExternal) await api.openExternal(loginUrl)
      else window.open(loginUrl, `${pType}_oauth_popup`)
    } catch (err: unknown) {
      if (mounted.current) {
        setLoggingInProvider(null)
        setError(`Failed to launch ${pType} login: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
  }

  function handleProviderChange(type: string) {
    setLoggingInProvider(null)
    setProviderType(type)
    setApiKey('')
    const preset = providers[type]
    if (preset) {
      setBaseUrl(preset.baseUrl)
    }
    setError('')
    if (type === 'openai_oauth' || type === 'anthropic_oauth' || type === 'openai' || type === 'anthropic') {
      void checkAuthStatuses()
    }
  }

  function handleStep1Next() {
    if (step === 'fallback') {
      if (!freeProvider || !freeKey.trim()) return
      setFreeKeys(current => ({ ...current, [freeProvider.type]: freeKey.trim() }))
      advanceFreeProvider()
      return
    }
    if (Object.keys(providers).length === 0) {
      setError('Chat microservice is unavailable. Please ensure the service is running.')
      return
    }

    const preset = providers[providerType]
    const isOpenAIOAuth = providerType === 'openai_oauth'
    const isAnthropicOAuth = providerType === 'anthropic_oauth'

    if (isOpenAIOAuth) {
      if (!openAIAuth?.connected) {
        setError('Please sign in with OpenAI before continuing.')
        return
      }
    } else if (isAnthropicOAuth) {
      if (!anthropicAuth?.connected) {
        setError('Please sign in with Anthropic before continuing.')
        return
      }
    } else {
      const keyRequired = preset ? preset.keyRequired : true
      if (keyRequired && !apiKey.trim()) {
        setError(`Please provide an API key for ${preset?.name ?? providerType}`)
        return
      }

      if ((providerType === 'custom' || providerType === 'ollama') && !baseUrl.trim()) {
        setError('Please provide a Base URL for your provider.')
        return
      }
    }

    setError('')
    setLoggingInProvider(null)
    setIncludePrimary(true)
    setStep('fallbackOffer')
  }

  function advanceFreeProvider() {
    setError('')
    const next = fallbackProviders[freeProviderIndex + 1]
    if (next === undefined) {
      setFreeKey('')
      setStep('ready')
    } else {
      setFreeKey(freeKeys[next.type] ?? '')
      setFreeProviderIndex(index => index + 1)
    }
  }

  function handleFreeProviderSkip() {
    if (busy || !freeProvider) return
    setFreeKeys(({ [freeProvider.type]: _skipped, ...remaining }) => remaining)
    advanceFreeProvider()
  }

  async function handleSubmit(event?: FormEvent) {
    if (event) event.preventDefault()
    if (busy) return

    setBusy(true)
    setError('')
    setStatusMessage('Configuring Analog AI distillation proxy...')

    const effectiveApiKey =
      providerType === 'openai_oauth'
        ? 'oauth:openai:default'
        : providerType === 'anthropic_oauth'
          ? 'oauth:anthropic:default'
          : apiKey.trim()

    const params: AnalogSetupParams = {
      ...(includePrimary ? {
        providerType: primaryType,
        providerApiKey: effectiveApiKey,
        providerBaseUrl: baseUrl.trim() || undefined,
      } : {}),
      freeProviders: fallbackProviders.map(provider => ({
        providerType: provider.type,
        apiKey: freeKeys[provider.type] ?? '',
        baseUrl: provider.baseUrl,
        freeOnly: true,
      })).filter(provider => provider.apiKey),
      agentName: 'Analog Assistant',
    }

    try {
      const result = await api.saveSetup(params)
      if (!mounted.current) return
      if (!result.ok) {
        if (result.providerType !== undefined) {
          const index = fallbackProviders.findIndex(provider => provider.type === result.providerType)
          if (index >= 0) {
            setFreeProviderIndex(index)
            setFreeKey(freeKeys[result.providerType] ?? '')
            setStep('fallback')
          } else {
            setStep('primary')
          }
        }
        setError(result.error ?? 'Failed to complete Analog AI setup. Please verify the local server.')
        setBusy(false)
        setStatusMessage('')
      }
    } catch (err: unknown) {
      if (mounted.current) {
        setError(err instanceof Error ? err.message : 'An unexpected error occurred during setup.')
        setBusy(false)
        setStatusMessage('')
      }
    }
  }

  async function handleSkip() {
    if (busy) return
    setBusy(true)
    try {
      await api.skip()
    } catch {
      if (mounted.current) {
        setError('Failed to skip setup.')
        setBusy(false)
      }
    }
  }

  const selectedPreset = providers[providerType]
  const primaryType = providerType.replace(/_oauth$/, '')
  const fallbackProviders = FREE_PROVIDER_STEPS.filter(provider => !includePrimary || provider.type !== primaryType)
  const freeProvider = fallbackProviders[freeProviderIndex]
  const addingFallback = step === 'fallback'
  const isOpenAIOAuth = providerType === 'openai_oauth'
  const isAnthropicOAuth = providerType === 'anthropic_oauth'
  const isOAuthProvider = isOpenAIOAuth || isAnthropicOAuth
  const providerError = error && <p className="key-error" role="alert">{error}</p>
  const showBaseUrl = providerType === 'custom' || providerType === 'ollama'

  return (
    <>
      <div className="titlebar" aria-hidden="true" />
      <main className="welcome">
        <img className="brand" src="assets/analog-logo.png" alt="Analog AI" />

        {step === 'entry' && (
          <>
            <div id="tagline" className="tagline">
              <h1 id="welcome-heading">
                <span>Welcome to </span>
                <em>Analog AI</em>
                <span> Harness</span>
              </h1>
              <p id="welcome-description">
                Harness for reasoning & executor agents
              </p>
            </div>

            <div id="entry-actions" className="actions">
              <button
                id="start-config-btn"
                className="primary"
                type="button"
                onClick={() => { setError(''); setStep('primary') }}
              >
                {messages.setupConnectProvider}
              </button>
              <button className="back" type="button" onClick={() => { void handleSkip() }}>{messages.usageSkip}</button>
            </div>
          </>
        )}

        {(step === 'primary' || addingFallback) && (
          <>
            {addingFallback && freeProvider && (
              <div className="key-form">
                <header className="key-heading">
                  <h1>{messages.freeProviderStep.replace('{step}', String(freeProviderIndex + 1)).replace('{total}', String(fallbackProviders.length)).replace('{provider}', freeProvider.name)}</h1>
                  <p>{messages[freeProvider.instructionKey]}</p>
                </header>
                <div className="key-field">
                  <label htmlFor="free-key-input">{messages.freeApiKey}</label>
                  <input id="free-key-input" type="password" value={freeKey} disabled={busy} autoFocus
                    onChange={event => { setFreeKey(event.target.value); setError('') }}
                    placeholder={messages.freeApiKeyPlaceholder.replace('{provider}', freeProvider.name)} />
                </div>
                <a className="text-link" href={freeProvider.keyUrl} onClick={event => {
                  event.preventDefault()
                  void api.openExternal?.(freeProvider.keyUrl)
                }}>
                  {messages.freeOpenKeyPage.replace('{provider}', freeProvider.name)}
                </a>
                {providerError}
              </div>
            )}
            {step === 'primary' && <div className="key-form">
              <header className="key-heading">
                <h1>{messages.setupPrimaryTitle}</h1>
                <p>{messages.setupPrimaryDescription}</p>
              </header>

              <div className="key-field">
                <label htmlFor="provider-select">Provider</label>
                <select
                  id="provider-select"
                  value={providerType}
                  disabled={busy}
                  onChange={(e) => handleProviderChange(e.target.value)}
                >
                  {Object.entries(providers).map(([key, val]) => (
                    <option key={key} value={key}>
                      {val.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* OpenAI OAuth Card */}
              {isOpenAIOAuth && (
                <div className="openai-subscription-card">
                  <div className="openai-subscription-header">
                    <div className="openai-subscription-title">
                      <OpenAIIcon style={{ color: '#10a37f' }} />
                      <span>OpenAI / ChatGPT Subscription (Codex)</span>
                    </div>
                    <button
                      type="button"
                      className="openai-login-btn"
                      disabled={busy || loggingInProvider !== null}
                      onClick={() => { void handleOAuthLogin('openai') }}
                    >
                      {loggingInProvider === 'openai' ? 'Connecting…' : 'Connect'}
                    </button>
                  </div>
                  {openAIAuth?.connected ? (
                    <div className="openai-connected-status">
                      <span>✓ Connected: {openAIAuth.account_email || 'Account active'}</span>
                    </div>
                  ) : (
                    <p className="openai-desc">
                      Sign in to authenticate directly with your OpenAI account. No API key required.
                    </p>
                  )}
                </div>
              )}

              {/* Anthropic OAuth Card */}
              {isAnthropicOAuth && (
                <div className="anthropic-subscription-card">
                  <div className="anthropic-subscription-header">
                    <div className="anthropic-subscription-title">
                      <AnthropicIcon style={{ color: '#f59e0b' }} />
                      <span>Anthropic / Claude Subscription (Claude Code)</span>
                    </div>
                    <button
                      type="button"
                      className="anthropic-login-btn"
                      disabled={busy || loggingInProvider !== null}
                      onClick={() => { void handleOAuthLogin('anthropic') }}
                    >
                      {loggingInProvider === 'anthropic' ? 'Connecting…' : 'Connect'}
                    </button>
                  </div>
                  {anthropicAuth?.connected ? (
                    <div className="anthropic-connected-status">
                      <span>✓ Connected: {anthropicAuth.account_email || 'Account active'}</span>
                    </div>
                  ) : (
                    <p className="anthropic-desc">
                      Sign in to authenticate directly with your Anthropic account. No API key required.
                    </p>
                  )}
                </div>
              )}

              {/* Standard API Key / Base URL for other providers */}
              {!isOAuthProvider && (
                    <>
                      <div className="key-field">
                        <label htmlFor="key-input">
                          {!selectedPreset?.keyRequired || providerType === 'ollama' || providerType === 'vllm'
                            ? 'API Key (Not required for local servers)'
                            : 'API Key'}
                        </label>
                        <input
                          id="key-input"
                          type="password"
                          autoComplete="new-password"
                          autoCapitalize="off"
                          spellCheck={false}
                          placeholder={
                            !selectedPreset?.keyRequired || providerType === 'ollama' || providerType === 'vllm'
                              ? 'Leave empty for local default or enter key'
                              : 'Enter your API key...'
                          }
                          value={apiKey}
                          disabled={busy}
                          onChange={(e) => {
                            setApiKey(e.target.value)
                            setError('')
                          }}
                          autoFocus
                        />
                      </div>

                      {showBaseUrl && (
                        <div className="key-field">
                          <label htmlFor="base-url-input">Base URL</label>
                          <input
                            id="base-url-input"
                            type="text"
                            placeholder="e.g. http://localhost:11434"
                            value={baseUrl}
                            disabled={busy}
                            onChange={(e) => {
                              setBaseUrl(e.target.value)
                              setError('')
                            }}
                          />
                        </div>
                      )}
                    </>
                  )}

              {providerError}
            </div>}

            <div className="actions">
              {addingFallback && (
                <a className="text-link" href="#skip-provider" onClick={event => {
                  event.preventDefault()
                  handleFreeProviderSkip()
                }}>
                  {messages.freeSkipProvider}
                </a>
              )}
              <button
                id="step1-next-btn"
                className="primary"
                type="button"
                disabled={busy || (addingFallback && !freeKey.trim())}
                onClick={handleStep1Next}
              >
                Next
              </button>
              {!addingFallback && (
                <a className="text-link" href="#skip-provider" onClick={event => {
                  event.preventDefault()
                  setLoggingInProvider(null)
                  setError('')
                  setIncludePrimary(false)
                  setStep('fallbackOffer')
                }}>{messages.freeSkipProvider}</a>
              )}
              <button
                id="step1-back-btn"
                className="back"
                type="button"
                disabled={busy}
                onClick={() => {
                  setLoggingInProvider(null)
                  setError('')
                  const previous = fallbackProviders[freeProviderIndex - 1]
                  if (addingFallback && previous) {
                    setFreeProviderIndex(index => index - 1)
                    setFreeKey(freeKeys[previous.type] ?? '')
                  } else {
                    setStep(addingFallback ? 'fallbackOffer' : 'entry')
                  }
                }}
              >
                Back
              </button>
            </div>
          </>
        )}

        {step === 'fallbackOffer' && (
          <>
            <div className="key-form">
              <header className="key-heading">
                <h1>{messages.setupFallbackTitle}</h1>
                <p>{messages.setupFallbackDescription}</p>
              </header>
            </div>
            <div className="actions">
              <button id="add-fallback-btn" className="primary" type="button" onClick={() => {
                const first = fallbackProviders[0]
                if (!first) return
                setFreeProviderIndex(0)
                setFreeKey(freeKeys[first.type] ?? '')
                setStep('fallback')
              }}>{messages.setupAddFallback}</button>
              <button id="skip-fallback-btn" className="secondary" type="button" onClick={() => {
                setFreeKeys({})
                setStep('ready')
              }}>{messages.setupSkipFallback}</button>
              <button className="back" type="button" onClick={() => { setStep('primary') }}>Back</button>
            </div>
          </>
        )}


        {step === 'ready' && (
          <>
            <form className="key-form" onSubmit={(e) => { void handleSubmit(e) }}>
              <header className="key-heading">
                <h1>{messages.welcomeReadyTitle}</h1>
                <p>{messages.welcomeReadyDescription}</p>
              </header>

              {error && (
                <p className="key-error" role="alert">
                  {error}
                </p>
              )}

              {busy && (
                <div className="key-status">
                  <StateDot state="ongoing" size={14} />
                  <span>{statusMessage}</span>
                </div>
              )}
            </form>

            <div className="actions">
              <button
                id="finish-btn"
                className="primary"
                type="button"
                disabled={busy}
                onClick={() => { void handleSubmit() }}
              >
                {busy ? <StateDot state="ongoing" size={16} /> : 'Launch Harness'}
              </button>
              <button
                id="step2-back-btn"
                className="back"
                type="button"
                disabled={busy}
                onClick={() => {
                  setError('')
                  setStep('fallbackOffer')
                }}
              >
                Back
              </button>
            </div>
          </>
        )}
      </main>
    </>
  )
}
