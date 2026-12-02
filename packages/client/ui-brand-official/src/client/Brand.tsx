import type { SidebarBrandMarkOwnerProps } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import analogAiMark from './assets/analog-ai-mark.png'
import styles from './Brand.module.css'

/**
 * Render the Analog AI mark in the host-supplied size.
 * @param props - Host-supplied mark presentation.
 * @returns the Analog AI mark.
 */
export function OfficialBrandMark({ size }: SidebarBrandMarkOwnerProps) {
  return <img className={styles.mark} src={analogAiMark} width={size} height={size} alt="" aria-hidden="true" />
}

/**
 * Render the Analog AI wordmark.
 * @returns the Analog AI name.
 */
export function OfficialBrandName() {
  return <span>Analog AI</span>
}
