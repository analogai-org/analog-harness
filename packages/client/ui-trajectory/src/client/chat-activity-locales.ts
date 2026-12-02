/** Localized copy for Chat memory views. */

/** Locale namespace owned by the History and Procedures tabs. */
export const CHAT_ACTIVITY_NS = 'chatActivity'

/** Chinese dictionary is the key-set source of truth. */
export const zhChatActivity = {
  'view.history': '历史',
  'view.procedures': '流程',
  'history.loading': '正在加载历史…',
  'history.loadingMore': '正在加载更多…',
  'history.empty': '暂无历史记录。',
  'history.error': '无法加载 Chat 历史。',
  'history.retry': '重试',
  'history.kind.turn': '对话',
  'history.kind.cognition': '记忆',
  'history.kind.deduction': '推理',
  'history.kind.procedure': '流程',
  'history.kind.event': '事件',
  'procedures.loading': '正在加载流程…',
  'procedures.loadingMore': '正在加载更多…',
  'procedures.empty': '暂无已保存的流程。',
  'procedures.error': '无法加载 Chat 流程。',
  'procedures.retry': '重试',
  'procedures.steps': '步骤',
  'procedures.content': '完整内容',
  'procedures.usage': '使用 {count} 次',
  'timestamp.unavailable': '时间未知',
} as const

/** Complete localized key set. */
export type ChatActivityKey = keyof typeof zhChatActivity

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Copy for the Chat-backed History and Procedures views. */
    chatActivity: ChatActivityKey
  }
}

/** English dictionary checked against the Chinese key set. */
export const enChatActivity: Record<ChatActivityKey, string> = {
  'view.history': 'History',
  'view.procedures': 'Procedures',
  'history.loading': 'Loading history…',
  'history.loadingMore': 'Loading more…',
  'history.empty': 'No history yet.',
  'history.error': 'Could not load Chat history.',
  'history.retry': 'Retry',
  'history.kind.turn': 'Conversation',
  'history.kind.cognition': 'Memory',
  'history.kind.deduction': 'Reasoning',
  'history.kind.procedure': 'Procedure',
  'history.kind.event': 'Event',
  'procedures.loading': 'Loading procedures…',
  'procedures.loadingMore': 'Loading more…',
  'procedures.empty': 'No saved procedures yet.',
  'procedures.error': 'Could not load Chat procedures.',
  'procedures.retry': 'Retry',
  'procedures.steps': 'Steps',
  'procedures.content': 'Full procedure',
  'procedures.usage': 'Used {count} times',
  'timestamp.unavailable': 'Time unavailable',
}
