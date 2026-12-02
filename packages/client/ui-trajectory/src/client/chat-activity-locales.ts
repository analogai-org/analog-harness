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
  'history.role.user': '用户消息',
  'history.role.assistant': '助手回复',
  'history.role.system': '系统消息',
  'history.status': '状态：{status}',
  'history.validity': '有效性：{percent}%',
  'history.toolCall': '工具调用：{name}',
  'history.arguments': '参数',
  'history.result': '结果',
  'history.procedure': '流程',
  'history.procedureDetails': '查看流程详情',
  'history.majorPremises': '主要前提',
  'history.minorPremises': '次要前提',
  'procedures.loading': '正在加载流程…',
  'procedures.loadingMore': '正在加载更多…',
  'procedures.empty': '暂无已保存的流程。',
  'procedures.error': '无法加载 Chat 流程。',
  'procedures.retry': '重试',
  'procedures.steps': '步骤',
  'procedures.content': '完整内容',
  'procedures.usage': '使用 {count} 次',
  'procedures.version': 'v{version}',
  'procedures.pendingActivation': '未启用 · {count}/{threshold} 次',
  'procedures.revisions': '{count} 个修订',
  'procedures.noDescription': '暂无描述。',
  'procedures.details': '查看流程详情',
  'procedures.archivedVersions': '历史版本',
  'procedures.triggerConditions': '触发条件',
  'procedures.pitfalls': '注意事项',
  'procedures.guardrails': '执行约束',
  'procedures.untitled': '未命名流程',
  'markdown.copy': '复制代码',
  'markdown.copied': '已复制',
  'markdown.footnotes': '脚注',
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
  'history.role.user': 'User message',
  'history.role.assistant': 'Assistant response',
  'history.role.system': 'System message',
  'history.status': 'Status: {status}',
  'history.validity': 'Validity: {percent}%',
  'history.toolCall': 'Tool call: {name}',
  'history.arguments': 'Arguments',
  'history.result': 'Result',
  'history.procedure': 'Procedure',
  'history.procedureDetails': 'View procedure details',
  'history.majorPremises': 'Major premises',
  'history.minorPremises': 'Minor premises',
  'procedures.loading': 'Loading procedures…',
  'procedures.loadingMore': 'Loading more…',
  'procedures.empty': 'No saved procedures yet.',
  'procedures.error': 'Could not load Chat procedures.',
  'procedures.retry': 'Retry',
  'procedures.steps': 'Steps',
  'procedures.content': 'Full procedure',
  'procedures.usage': 'Used {count} times',
  'procedures.version': 'v{version}',
  'procedures.pendingActivation': 'Inactive · {count}/{threshold} occurrences',
  'procedures.revisions': '{count} revisions',
  'procedures.noDescription': 'No description available.',
  'procedures.details': 'View procedure details',
  'procedures.archivedVersions': 'Previous versions',
  'procedures.triggerConditions': 'Trigger conditions',
  'procedures.pitfalls': 'Pitfalls',
  'procedures.guardrails': 'Guardrails',
  'procedures.untitled': 'Untitled procedure',
  'markdown.copy': 'Copy code',
  'markdown.copied': 'Copied',
  'markdown.footnotes': 'Footnotes',
  'timestamp.unavailable': 'Time unavailable',
}
