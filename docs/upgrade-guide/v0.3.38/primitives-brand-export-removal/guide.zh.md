---
kind: upgrade-guide
description: "客户端基础组件包不再导出 DeepSeek 标志和字标组件。"
---

# 客户端品牌图形导出已移除

[English](guide.md) | 中文

## 变更

`@deepseek-ai/dsh-client-ui-primitives` 不再导出 `FishLogo`、`FISH_LOGO_PATH`、`FISH_LOGO_VIEWBOX`、`BrandWordmark` 或 `BrandWordmarkProps`。升级前，导入这些符号的使用方必须移除相关导入。

## 迁移

1. 在应用中搜索已移除的符号，并删除导入和渲染调用。仍需显示产品标志或字标时，请使用应用自有图形资源。
2. 删除依赖已导出的鱼形路径或 viewBox 的代码；该包不再发布这些图形资源。
3. 构建使用方，并确认没有从 `@deepseek-ai/dsh-client-ui-primitives` 导入已移除的符号。
