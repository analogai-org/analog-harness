---
description: "Chat 与 Harness 联合发布的命令、构建主机、上传、清理及恢复说明。"
---

# 联合发布

[English](README.md) | 中文

## 概述

使用一个部署命令提交 Harness、Chat、Foundation、Deepthink 和 Deepact 的源代码更改，将 Chat 与 Harness 版本统一，并发布产物。选择 `local` 可在 Apple Silicon Mac 和 Windows x64 虚拟机上构建；选择 `remote` 可使用 GitHub 托管 runner。两种模式都使用未签名的 Analog 打包配置，不包含签名与公证。

## 目录

- [前提条件](#prerequisites)
- [命令](#commands)
- [清理与恢复](#cleanup-and-recovery)
- [开发备注](#dev-note)

<a id="prerequisites"></a>
## 前提条件

五个仓库都必须检出到 `RELEASE_BRANCH`（默认为 `main`），并安装 Harness 依赖；环境中还必须具备 Git、Node 24、pnpm、Python 3 和已认证的 `gh`。部署命令会在版本递增前提交 Harness、Chat、Foundation、Deepthink 和 Deepact 中所有 Git 可见的更改，包括未跟踪文件。Chat 默认位于同级 `../chat`，可通过 `CHAT_REPO_DIR` 覆盖。`RELEASE_BRANCH`、`HARNESS_REPO`、`CHAT_REPO`、`FOUNDATION_REPO`、`DEEPTHINK_REPO` 和 `DEEPACT_REPO` 可覆盖分支或仓库目标。每个 Git origin 都必须与所选目标一致。

本地模式需要 Apple Silicon Mac、Python 3.12、两台主机上的原生构建工具、macOS 的 Xcode 命令行工具以及 Windows 的 Visual C++ Build Tools。配置 `windows-builder` SSH 别名，或设置 `WINDOWS_SSH_TARGET`。Windows 账号需要 PowerShell 7、Git、Node 24、pnpm、`py -3.12` 启动器，以及有权访问全部五个仓库和两个发布目标的已认证 `gh`。`CHAT_PYTHON` 可覆盖 Mac 上的 Python 3.12 可执行文件。每台主机使用各自已有的认证配置。

远程模式会调用 `build-desktop-release.yml`，并传入部署中 Foundation、Deepthink 和 Deepact 的精确提交 ID。GitHub Actions 需要 `GH_PAT` 或 `ANALOG_CI_PAT`，具备对四个源仓库的读取权限，以及在 Chat 和 Harness 中发布 release 的权限。构建使用 GitHub 托管的 macOS 和 Windows runner。

<a id="commands"></a>
## 命令

在 Harness 仓库中运行该命令。部署类型为必填项。版本请求默认为 `patch`，也接受 `minor`、`major` 和显式 SemVer 版本。自动递增以 Chat 或 Harness 当前版本中较高者为基准。命令会显示拟发布版本和待提交更改，提交五个仓库的源代码更改，将 Chat 与 Harness 版本统一，再推送分支和发布标签。

```sh
pnpm run deploy -- remote patch
```

远程模式会推送 `v<version>` 标签，并将源代码提交 ID 传给 GitHub workflow。GitHub 托管 runner 会构建两个 Chat 后端和两个 Desktop 安装包，构建成功后发布 release。命令在触发 workflow 后返回；最终结果请查看 Actions。它不生成本地构建产物。

```sh
pnpm run deploy -- local patch
```

本地模式默认使用 `windows-builder`，也接受 `WINDOWS_SSH_TARGET` 覆盖。它使用 `local-v<version>` 标签，先在虚拟机上构建 Windows，再在当前 Mac 上构建 macOS，使用已提交的源代码版本，将 Chat 后端和 Harness 安装包上传到 GitHub release 草稿，并在全部上传成功后发布两个草稿。包版本仍为普通 SemVer，不包含标签中的 `local-` 前缀。

本地预检会先确认 Windows SSH 目标可连接，并检查 x64 MSVC 工具链，然后才提交或标记源代码更改。部署使用现有虚拟机，不会创建或删除虚拟机。

<a id="cleanup-and-recovery"></a>
## 清理与恢复

本地构建会在 macOS 上创建临时的 `analog-mac-chat.*` 和 `analog-mac-desktop.*` 目录，并在 Windows 虚拟机的 `C:\b\r-*` 下创建目录。临时克隆、虚拟环境、下载缓存、临时文件和产物均位于这些目录中，并在正常成功或失败时删除。已有仓库、开发数据和共享缓存予以保留。强制终止、虚拟机断连或 Windows 文件被占用可能留下输出中记录的临时目录；删除前请检查该目录。上传或清理错误会使命令失败。

失败后不会回滚源代码提交、版本提交、标签或远端上传。跨仓库推送和 release 发布无法保证原子性。重试前请检查五个仓库及 release 记录。部署命令创建的标签会固定 Foundation、Deepthink 和 Deepact 提交。要继续上传其中一个草稿的本地产物，请传入 `--tag=local-v<version>`，并可选用 `--from=mac-chat`、`mac-desktop`、`win-chat`、`win-desktop` 或 `publish`；工作区必须干净，且 Chat 与 Harness 必须检出标签对应的提交，已完成的产物会跳过。远程模式会复用正在运行的 workflow，或重新运行失败的 workflow。不要强制推送或复用已发布版本。

<a id="dev-note"></a>
## 开发备注

发布操作者负责安装后的应用及虚拟机清理验收。后端启动检查验证打包后的可执行文件，但不测试安装程序或 Electron 界面。
