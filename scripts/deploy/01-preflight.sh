#!/usr/bin/env bash
# Validate source repositories and the selected build hosts without changing them.
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/env.sh"
source "$RELEASE_ROOT/scripts/release/common.sh"

deployment_type=${1:?Deployment type is required}
[[ $deployment_type == local || $deployment_type == remote ]] || release_fail 'Deployment type must be local or remote'

for tool in git node pnpm gh python3; do
  command -v "$tool" >/dev/null || release_fail "$tool is required"
done
gh api user --jq .login >/dev/null || release_fail 'GitHub CLI authentication is required'
[[ -d "$RELEASE_ROOT/node_modules" ]] || release_fail 'Install Harness dependencies before deploying'

repo_names=(analog-harness chat foundation deepthink deepact)
repo_dirs=("$RELEASE_ROOT" "$CHAT_ROOT" "$FOUNDATION_ROOT" "$DEEPTHINK_ROOT" "$DEEPACT_ROOT")
repo_namespaces=("$HARNESS_REPO" "$CHAT_REPO" "$FOUNDATION_REPO" "$DEEPTHINK_REPO" "$DEEPACT_REPO")

for index in "${!repo_names[@]}"; do
  repository=${repo_dirs[$index]}
  [[ -d "$repository" ]] || release_fail "Missing ${repo_names[$index]} checkout: $repository"
  [[ $(git -C "$repository" rev-parse --show-toplevel) == "$repository" ]] || release_fail "Not a repository root: $repository"
  [[ $(git -C "$repository" branch --show-current) == "$RELEASE_BRANCH" ]] || release_fail "Check out $RELEASE_BRANCH in $repository"
  git -C "$repository" fetch origin "refs/heads/$RELEASE_BRANCH"
  git -C "$repository" merge-base --is-ancestor FETCH_HEAD HEAD || release_fail "Update $repository from origin/$RELEASE_BRANCH first"
  git -C "$repository" var GIT_AUTHOR_IDENT >/dev/null || release_fail "Configure a Git author in $repository"
  git -C "$repository" var GIT_COMMITTER_IDENT >/dev/null || release_fail "Configure a Git committer in $repository"
  origin=$(git -C "$repository" remote get-url origin)
  owner=$(gh repo view "$origin" --json nameWithOwner --jq .nameWithOwner)
  [[ $owner == "${repo_namespaces[$index]}" ]] || release_fail "Origin for ${repo_names[$index]} is $owner, expected ${repo_namespaces[$index]}"
  if git -C "$repository" rev-parse --verify -q MERGE_HEAD >/dev/null \
    || git -C "$repository" rev-parse --verify -q REBASE_HEAD >/dev/null \
    || git -C "$repository" rev-parse --verify -q CHERRY_PICK_HEAD >/dev/null \
    || git -C "$repository" rev-parse --verify -q REVERT_HEAD >/dev/null \
    || [[ -n $(git -C "$repository" diff --name-only --diff-filter=U) ]]; then
    release_fail "Finish the in-progress merge, rebase, cherry-pick, or revert in $repository"
  fi
done

if [[ $deployment_type == local ]]; then
  [[ $(uname -s) == Darwin && $(uname -m) == arm64 ]] || release_fail 'Local deployment requires an Apple Silicon Mac'
  command -v ssh >/dev/null || release_fail 'ssh is required for the Windows build host'
  command -v "$CHAT_PYTHON" >/dev/null || release_fail "$CHAT_PYTHON is required"
  "$CHAT_PYTHON" -c 'import sys; assert sys.version_info[:2] == (3, 12), "Python 3.12 required"'

  windows_check='
if (-not $IsWindows -or [Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne "X64") { exit 1 }
Get-Command gh,git,node,pnpm,py -ErrorAction Stop | Out-Null
gh api user --jq .login | Out-Null
if ($LASTEXITCODE) { exit $LASTEXITCODE }
py -3.12 --version | Out-Null
if ($LASTEXITCODE) { exit $LASTEXITCODE }
$vcvars = "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat"
if (-not (Test-Path $vcvars)) { throw "Visual Studio 2022 C++ Build Tools are required at $vcvars" }
$compiler = cmd.exe /c ("call " + [char]34 + $vcvars + [char]34 + " && where cl.exe")
if ($LASTEXITCODE -or -not $compiler) { throw "The x64 MSVC compiler is not available through vcvars64.bat" }
Write-Output "Windows build host is ready."
'
  windows_powershell "$windows_check" || release_fail "Windows build host $WINDOWS_SSH_TARGET is not ready"
else
  gh workflow view build-desktop-release.yml --repo "$HARNESS_REPO" >/dev/null || release_fail 'GitHub Actions workflow build-desktop-release.yml is unavailable'
fi

release_success "Preflight checks passed for $deployment_type deployment."
