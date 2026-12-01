---
description: "在 official 构建中填充侧栏产品名称；供使用该客户端插件的用户与维护者阅读。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-brand-official

[English](README.md) | 中文

## 概述

本包会在 `official` 客户端构建中将中性产品名称填入侧边栏名称 slot。其他构建配置使用相同的外壳回退，因此各构建显示的身份一致。侧边栏标记保持空白，会话空白页只显示文字。本包没有运行时状态，也不会影响模型请求。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

将本插件挂载到浏览器插件名单，并以 `official` profile 构建客户端，以注册侧边栏名称 occupant。

### 选择 profile

`DSH_CLIENT_BUILD_PROFILE` 选择是否占用侧边栏名称 slot。`official` 构建显示与外壳回退相同的产品名称，并保持标记空白；其他值下两个 slot 均为空。所有 profile 的会话空白页都只显示文字。

### 替换品牌

产品名称不同的部署可以组合占用侧边栏名称 slot 的包。占用 slot 是唯一组合方式；这里没有品牌配置界面。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

侧边栏标记与名称 occupant 作为一组声明感知的注册安装。浏览器半部是 [`src/client/index.ts`](src/client/index.ts)；node 半部是一个空 Loader 座位。文档标题独立于这些 slot，并使用本地化的产品名称。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

当品牌面不够用时阅读以下页面。它们从本包占据的 slot 进入渲染这些 slot 的外壳。

- [ui-sidebar](../ui-sidebar/README.zh.md)——声明 `sidebar.brand.mark` 与 `sidebar.brand.name` 并渲染其回退。
- [ui-conversation](../ui-conversation/README.zh.md)——渲染只含文字的空白会话页。
- [Web 客户端架构](../../../docs/subsystems/web-client.zh.md)——浏览器插件行如何加载并注册 slot。

-----

<a id="model-experience"></a>
## 模型体验

无，因为本包只贡献浏览器呈现；这里没有任何内容进入模型请求。

#### KV Cache 影响

无；本包既不组装也不发送提供方请求。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>


这些限制界定了品牌呈现的供给方式。它们是当前包约束，不是品牌设计对比或任务积压。

- **只有一组填充**——替代呈现属于占据相同 slot 的另一个 Cordis 包。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

无。

</details>
