/** API-key authentication and discovery for the official DeepSeek route. */
import type { Context } from '@deepseek-ai/cordis'
import { assertUsableApiKey, LlmError } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/cordis-plugin-loader'
import { launchEnvironmentOf } from '@deepseek-ai/dsh-launch-environment'
import { registerDeepSeekProvider, catalogModelInfo } from '@deepseek-ai/dsh-llm-deepseek'
import { Config, plainOptions, resolveAdapterOptions } from './config.ts'
import type { ResolvedDeepSeekOptions } from './config.ts'

export { Config, plainOptions, resolveAdapterOptions } from './config.ts'
export type { Options, ResolvedDeepSeekOptions } from './config.ts'
export const name = 'llm-deepseek-api-key'
export const inject = ['llm']

const PROVIDER = 'deepseek-official'

function isLocalChatEndpoint(baseURL: string): boolean {
  const url = new URL(baseURL)
  return url.port === '8071'
    && (url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]')
}

export function apply(ctx: Context, config: Config): void {
  const options = () => resolveAdapterOptions(plainOptions(config), launchEnvironmentOf(ctx))
  options()
  const resolveApiKey = async (connection: ResolvedDeepSeekOptions): Promise<string> => {
    const ref = connection.apiKeyEnv
    const credentials = ctx.get('credentials')
    if (credentials !== undefined) {
      const hit = await credentials.resolve(ref)
      if (hit !== undefined) return assertUsableApiKey(hit.value, 'llm-deepseek', ref)
    } else {
      const ambient = launchEnvironmentOf(ctx).get(ref)
      if (ambient !== undefined && ambient.value.length > 0) return assertUsableApiKey(ambient.value, 'llm-deepseek', ref)
    }
    throw new LlmError(
      `llm-deepseek: no API key for provider route "${PROVIDER}"; store ${ref} through the credentials`
      + ` service (the web Models page writes it), or export ${ref} in the launching environment`,
      'MISSING_CREDENTIAL',
    )
  }
  ctx.llm.registerConfigurableProviders([
    { provider: PROVIDER, displayName: 'Direct API', settingsNs: ctx.fiber.entry?.options.id ?? name, settingsPath: [] },
  ])
  registerDeepSeekProvider(ctx, PROVIDER, {
    options, providerName: 'Direct API',
    resolveAuth: async connection => isLocalChatEndpoint(connection.baseURL)
      ? { headers: {} }
      : { headers: { 'x-api-key': await resolveApiKey(connection) } },
    discoverModels: async (provider) => {
      const connection = options()
      if (connection.models && connection.models.length > 0) {
        return connection.models.map(model => catalogModelInfo(provider, model))
      }
      try {
        const apiKey = await resolveApiKey(connection).catch(() => undefined)
        const headers: Record<string, string> = {}
        if (apiKey) {
          headers['Authorization'] = `Bearer ${apiKey}`
          headers['x-api-key'] = apiKey
        }
        const baseURL = (connection.baseURL || 'http://localhost:8071/v1').replace(/\/+$/, '')
        const res = await fetch(`${baseURL}/models`, { headers })
        if (res.ok) {
          const data = await res.json() as { data?: Array<{ id: string; name?: string; description?: string }> }
          if (data && Array.isArray(data.data)) {
            return data.data.map(m => catalogModelInfo(provider, {
              id: m.id,
              name: m.name ?? m.id,
              ...m.description ? { description: m.description } : {},
            }))
          }
        }
      } catch {
        // Chat service not reachable or unconfigured
      }
      return []
    },
  })
}
