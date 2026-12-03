---
kind: upgrade-guide
description: "模型路由策略更新现在要求操作、战术和策略范围彼此重叠。"
---

# 模型路由范围必须重叠

[English](guide.md) | 中文

## 变更

Chat 的 `PUT /v1/model-routing-policy` 接口现在会拒绝战术下限高于操作上限，或策略下限高于战术上限的范围。每个类别的下限必须小于或等于其上限，类别上限必须从操作到策略依次递增。即使当前目录中没有匹配模型，接口也会接受并保存该范围，Models 设置会显示警告。

## 迁移

1. 如果客户端直接写入 `PUT /v1/model-routing-policy`，请确保 `minimum_tactical_size_b <= maximum_operational_size_b` 且 `minimum_strategist_size_b <= maximum_tactical_size_b`，同时保持类别上限递增，并确保每个类别的下限不高于自身上限。
2. 从 `GET /v1/model-routing-policy` 读取已保存策略。在 Models 设置中调整任何显示没有匹配目录模型的类别。
