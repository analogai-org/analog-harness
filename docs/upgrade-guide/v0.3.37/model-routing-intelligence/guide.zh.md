---
kind: upgrade-guide
description: "模型路由策略等级和默认参数范围改用最快、均衡与最智能配置。"
---

# 模型路由配置采用新的名称和范围

[English](guide.md) | 中文

## 变更

Chat 路由策略 API 将 `low`、`medium` 和 `high` 替换为 `fastest`、`balanced` 和 `smartest`。默认配置现在是 Fastest：Operational 范围为 20–200B，Tactical 和 Strategist 范围均为 200–1,000B；自动智能调整默认开启，自动模型轮换默认关闭。遇到可重试错误后，自动调整会从 Fastest 切换到 Balanced，再切换到 Smartest。系统会迁移已识别的已存配置。Balanced 会在 Tactical 中使用 Terra、在 Strategist 中使用 Sol；Smartest 会在这两个类别中使用 Astra。

## 迁移

1. 更新调用 `PUT /v1/model-routing-policy` 的客户端，使用 `fastest`、`balanced`、`smartest` 或 `custom`，替换旧值 `low`、`medium` 或 `high`。
2. 继续使用现有的数值范围字段。Chat 会迁移可识别的已存配置、保留自定义范围，并强制类别范围按顺序递增。
3. 调用 `GET /v1/model-routing-policy` 确认当前值。响应会显示所选配置的有效范围和轮换设置。
