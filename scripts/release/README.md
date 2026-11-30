---
description: "Combined Chat and Harness release commands, build hosts, uploads, cleanup, and recovery."
---

# Combined releases

English | [中文](README.zh.md)

## Summary

Use one deployment command to commit source changes across Harness, Chat, Foundation, Deepthink, and Deepact, align Chat and Harness versions, and publish the artifacts. Choose `local` to build on an Apple Silicon Mac and a Windows x64 VM, or `remote` to use GitHub-hosted runners. Both modes use the unsigned Analog packaging configuration; signing and notarization are not included.

## Contents

- [Prerequisites](#prerequisites)
- [Commands](#commands)
- [Cleanup and recovery](#cleanup-and-recovery)
- [Dev Note](#dev-note)

<a id="prerequisites"></a>
## Prerequisites

All five repositories must be checked out on `RELEASE_BRANCH` (default `main`), with Git, Node 24, pnpm, Python 3, authenticated `gh`, and Harness dependencies installed. The deployment command commits all Git-visible changes, including untracked files, in Harness, Chat, Foundation, Deepthink, and Deepact before it bumps versions. Chat defaults to the sibling `../chat`; `CHAT_REPO_DIR` overrides it. `RELEASE_BRANCH`, `HARNESS_REPO`, `CHAT_REPO`, `FOUNDATION_REPO`, `DEEPTHINK_REPO`, and `DEEPACT_REPO` override the branch or repository destinations. Each Git origin must match its selected destination.

Local mode requires an Apple Silicon Mac, Python 3.12 and native build tools on both hosts, Xcode command-line tools on macOS, and Visual C++ Build Tools on Windows. Configure the `windows-builder` SSH alias or set `WINDOWS_SSH_TARGET`. The Windows account needs PowerShell 7, Git, Node 24, pnpm, the `py -3.12` launcher, and authenticated `gh` with access to all five repositories and both release destinations. `CHAT_PYTHON` overrides the Mac's Python 3.12 executable. Each host uses its own authentication configuration.

Remote mode dispatches `build-desktop-release.yml` with the exact Foundation, Deepthink, and Deepact commit IDs included in the deployment. GitHub Actions needs `GH_PAT` or `ANALOG_CI_PAT` with read access to all four source repositories and permission to publish releases in Chat and Harness. It builds on GitHub-hosted macOS and Windows runners.

<a id="commands"></a>
## Commands

Run the command from Harness. The deployment type is required. The version request defaults to `patch`; `minor`, `major`, and an explicit SemVer version are also accepted. Automatic increments use the higher current Chat or Harness version. The command displays the proposed version and pending changes, commits the source changes in all five repositories, bumps Chat and Harness to the same version, then pushes the branches and release tags.

```sh
pnpm run deploy -- remote patch
```

Remote mode pushes `v<version>` tags and dispatches the GitHub workflow with the source commit IDs. GitHub-hosted runners build both Chat backends and both Desktop installers, then publish the releases after the build succeeds. The command returns after dispatch; check Actions for the final result. It creates no local build artifacts.

```sh
pnpm run deploy -- local patch
```

Local mode uses `windows-builder` by default and accepts `WINDOWS_SSH_TARGET` as an override. It uses `local-v<version>` tags, builds Windows on the VM first and then macOS on the current Mac from the committed source revisions, uploads Chat backends and Harness installers to GitHub draft releases, then publishes both drafts after all uploads succeed. Package versions remain ordinary SemVer without the `local-` tag prefix.

Before it commits or tags source changes, local preflight requires the Windows SSH target to be reachable and checks its x64 MSVC toolchain. The deployment uses an existing VM and does not create or delete it.

<a id="cleanup-and-recovery"></a>
## Cleanup and recovery

Local builds create temporary `analog-mac-chat.*` and `analog-mac-desktop.*` directories on macOS, plus a `C:\b\r-*` directory on the Windows VM. Disposable clones, virtual environments, download caches, temporary files, and artifacts live there and are removed on ordinary success or failure. Existing checkouts, development data, and shared caches are preserved. Abrupt termination, a disconnected VM, or locked Windows files can leave the printed temporary directory behind; inspect that directory before removing it. Upload or cleanup errors fail the command.

Source commits, version commits, tags, and remote uploads are not rolled back after failure. Cross-repository pushes and release publication cannot be atomic. Inspect all five repositories and release records before retrying. Tags created by the deployment command pin the Foundation, Deepthink, and Deepact commits. To resume local artifacts for one of those drafts, pass `--tag=local-v<version>` and optionally `--from=mac-chat`, `mac-desktop`, `win-chat`, `win-desktop`, or `publish`; the checkouts must be clean and at the tagged Chat and Harness commits, and completed artifacts are skipped. Remote mode reuses a running workflow or reruns a failed workflow for the same tag. Do not force-push or reuse a published version.

<a id="dev-note"></a>
## Dev Note

Release operators own installed application and VM cleanup acceptance. The backend startup check verifies the packaged executable; it does not exercise the installer or Electron UI.
