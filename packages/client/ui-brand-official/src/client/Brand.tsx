import type { SidebarBrandMarkOwnerProps } from '@deepseek-ai/dsh-client-ui-sidebar/client'

/**
 * Leave the optional mark slot empty.
 * @returns no image.
 */
export function OfficialBrandMark(_props: SidebarBrandMarkOwnerProps) {
  return null
}

/**
 * Render the same product name used by the shell fallback.
 * @returns the product name.
 */
export function OfficialBrandName() {
  return <span>Harness</span>
}
