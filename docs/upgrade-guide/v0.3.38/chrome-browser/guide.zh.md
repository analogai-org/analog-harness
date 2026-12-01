---
kind: upgrade-guide
description: "Desktop 会话可在 Harness Sidebar 中使用由 agent 控制的 Chromium Browser。"
---

# Desktop 应用内 Browser 控件

[English](guide.md) | 中文

## 变更

Desktop 在右侧 Sidebar 中启用 Chromium Browser，并提供 `browser_*` 工具来操作用户看到的同一组 tab。Browser 按 workspace 使用持久 profile 保存 Cookie 与网站数据，不会导入系统 Chrome 的 profile 或 Cookie。Web 继续禁用 Sidebar Browser，也不提供这些工具。

允许的 HTTP(S) 登录 popup 会在 Desktop 中作为子窗口打开，保留 opener 关系并使用相同 workspace profile。关闭创建 popup 的 Browser tab 时，其 popup 也会关闭。

## 迁移

1. 移除将 `ui-sidebar-browser.disabled` 保持为 `true` 的 Desktop profile 覆盖。
2. 移除专门为 Harness 配置的浏览器连接器；Desktop Browser 控制不需要额外扩展或单独连接系统 Chrome。
3. 从右侧 Sidebar 打开**浏览器**并在其中登录网站。Harness Browser 会为该 workspace 跨重启保留网站 Cookie 与 storage。
