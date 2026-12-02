import { clientBundle } from '../tsdown.client.ts'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const bundle = clientBundle('@deepseek-ai/dsh-client-ui-brand-official', ['lib/types/index.js'])

const markPath = fileURLToPath(new URL('./src/client/assets/analog-ai-mark.png', import.meta.url))
const markUrl = markPath.replaceAll('\\', '/')

export default ((options) => bundle(options).map(config => ({
  ...config,
  plugins: [...(config.plugins ?? []), {
    name: 'analogai-brand-mark-asset',
    resolveId(source: string) {
      return source === './assets/analog-ai-mark.png' ? markPath : null
    },
    async load(id: string) {
      if (id.replaceAll('\\', '/') !== markUrl) return null
      this.addWatchFile(id)
      const data = await readFile(id)
      return `export default ${JSON.stringify(`data:image/png;base64,${data.toString('base64')}`)}`
    },
  }],
}))) satisfies typeof bundle
