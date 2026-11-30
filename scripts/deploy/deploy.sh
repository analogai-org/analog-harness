#!/usr/bin/env bash
# Commit source changes, synchronize Chat and Harness versions, then build locally or on GitHub.
set -Eeuo pipefail
DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)

usage() {
  cat <<'EOF'
Usage: pnpm run deploy -- <local|remote> [patch|minor|major|VERSION] [OPTIONS]

Deployment types:
  local                 Build Windows first on windows-builder, then macOS on this Apple Silicon Mac.
  remote                Build macOS and Windows with GitHub-hosted Actions runners.

Options:
  --tag=TAG             Resume a release whose version commits and tags already exist.
  --from=STAGE           Resume local build stages at mac-chat, mac-desktop, win-chat,
                         win-desktop, or publish. Requires --tag.
  --only=STAGE            Run preflight, one local stage, mac, win, publish, or remote dispatch.
                         Build and publish stages require --tag.
  --help                 Show this help message.

Examples:
  pnpm run deploy -- local patch
  pnpm run deploy -- remote minor
  pnpm run deploy -- local --tag=local-v0.3.35 --from=win-chat
  pnpm run deploy -- remote --tag=v0.3.35
EOF
}

if [[ ${1:-} == -- ]]; then
  shift
fi

if [[ ${1:-} == --help || ${1:-} == -h ]]; then
  usage
  exit 0
fi
[[ $# -ge 1 ]] || { usage >&2; exit 2; }

DEPLOYMENT_TYPE=$1
shift
[[ $DEPLOYMENT_TYPE == local || $DEPLOYMENT_TYPE == remote ]] || { usage >&2; exit 2; }
RELEASE_TAG_PREFIX=local-v
[[ $DEPLOYMENT_TYPE != remote ]] || RELEASE_TAG_PREFIX=v
BUMP_REQUEST=patch
RELEASE_TAG=
FROM_STAGE=
ONLY_STAGE=
version_arg_seen=false

while [[ $# -gt 0 ]]; do
  case $1 in
    --tag=*) RELEASE_TAG=${1#*=} ;;
    --from=*) FROM_STAGE=${1#*=} ;;
    --only=*) ONLY_STAGE=${1#*=} ;;
    --help|-h) usage; exit 0 ;;
    --*) printf 'Unknown option: %s\n' "$1" >&2; usage >&2; exit 2 ;;
    *)
      [[ $version_arg_seen == false ]] || { printf 'Only one version request is allowed.\n' >&2; usage >&2; exit 2; }
      BUMP_REQUEST=$1
      version_arg_seen=true
      ;;
  esac
  shift
done
[[ -z $RELEASE_TAG || $version_arg_seen == false ]] || { printf 'Do not combine --tag with a version request.\n' >&2; exit 2; }

export DEPLOYMENT_TYPE RELEASE_TAG_PREFIX BUMP_REQUEST RELEASE_TAG
source "$DIR/env.sh"
source "$RELEASE_ROOT/scripts/release/common.sh"
cd "$RELEASE_ROOT"

run_preflight() {
  bash "$DIR/01-preflight.sh" "$DEPLOYMENT_TYPE"
}

repo_names=(analog-harness chat foundation deepthink deepact)
repo_dirs=("$RELEASE_ROOT" "$CHAT_ROOT" "$FOUNDATION_ROOT" "$DEEPTHINK_ROOT" "$DEEPACT_ROOT")

show_pending_changes() {
  for index in "${!repo_names[@]}"; do
    printf '\n%s\n' "${repo_names[$index]}"
    git -C "${repo_dirs[$index]}" status --short --branch
  done
}

confirm_release() {
  local remote_tag
  RELEASE_VERSION=$(release_version "$BUMP_REQUEST")
  RELEASE_TAG="$RELEASE_TAG_PREFIX$RELEASE_VERSION"
  export RELEASE_VERSION RELEASE_TAG
  for repository in "$RELEASE_ROOT" "$CHAT_ROOT"; do
    if git -C "$repository" show-ref --verify --quiet "refs/tags/$RELEASE_TAG"; then
      release_fail "Release tag already exists: $RELEASE_TAG"
    fi
    remote_tag=$(git -C "$repository" ls-remote --refs --tags origin "refs/tags/$RELEASE_TAG") || release_fail "Could not check remote tag availability for $RELEASE_TAG"
    [[ -z $remote_tag ]] || release_fail "Remote release tag already exists: $RELEASE_TAG"
  done
  printf 'Deployment: %s\nProposed version: %s\nTag: %s\n' "$DEPLOYMENT_TYPE" "$RELEASE_VERSION" "$RELEASE_TAG"
  printf 'The next stages commit and push Git-visible changes from Harness, Chat, Foundation, Deepthink, and Deepact.\n'
  show_pending_changes
}

validate_resume() {
  local repository tag_commit head_commit tag_message release_json is_draft
  [[ $RELEASE_TAG == "$RELEASE_TAG_PREFIX"* ]] || release_fail "Tag must start with $RELEASE_TAG_PREFIX for $DEPLOYMENT_TYPE deployment"
  RELEASE_VERSION=${RELEASE_TAG#"$RELEASE_TAG_PREFIX"}
  node -e 'if (!require("semver").valid(process.argv[1])) process.exit(1)' "$RELEASE_VERSION" || release_fail "Invalid release version in tag: $RELEASE_TAG"
  local harness_version chat_version
  harness_version=$(node -p 'JSON.parse(require("fs").readFileSync("package.json", "utf8")).version')
  chat_version=$(node --input-type=module -e 'import {readFileSync} from "node:fs"; import {parse} from "smol-toml"; console.log(parse(readFileSync(process.argv[1], "utf8")).tool.poetry.version)' "$CHAT_ROOT/pyproject.toml")
  [[ $harness_version == "$RELEASE_VERSION" && $chat_version == "$RELEASE_VERSION" ]] || release_fail "Tag $RELEASE_TAG does not match the current Chat and Harness versions"
  for repository in "$RELEASE_ROOT" "$CHAT_ROOT"; do
    tag_commit=$(git -C "$repository" rev-parse "refs/tags/$RELEASE_TAG^{commit}")
    head_commit=$(git -C "$repository" rev-parse HEAD)
    [[ $tag_commit == "$head_commit" ]] || release_fail "Check out the commit tagged as $RELEASE_TAG in $repository"
  done
  for repository in "${repo_dirs[@]}"; do
    [[ -z $(git -C "$repository" status --porcelain) ]] || release_fail "Commit or move changes before resuming $RELEASE_TAG: $repository"
  done
  tag_message=$(git -C "$RELEASE_ROOT" for-each-ref --format='%(contents)' "refs/tags/$RELEASE_TAG")
  RELEASE_FOUNDATION_REF=$(printf '%s\n' "$tag_message" | sed -n 's/^foundation=//p')
  RELEASE_DEEPTHINK_REF=$(printf '%s\n' "$tag_message" | sed -n 's/^deepthink=//p')
  RELEASE_DEEPACT_REF=$(printf '%s\n' "$tag_message" | sed -n 's/^deepact=//p')
  for ref in "$RELEASE_FOUNDATION_REF" "$RELEASE_DEEPTHINK_REF" "$RELEASE_DEEPACT_REF"; do
    [[ ${#ref} == 40 && $ref != *[^0123456789abcdef]* ]] || release_fail "Release tag $RELEASE_TAG does not pin all dependency commits"
  done
  tag_message=$(git -C "$CHAT_ROOT" for-each-ref --format='%(contents)' "refs/tags/$RELEASE_TAG")
  [[ $(printf '%s\n' "$tag_message" | sed -n 's/^foundation=//p') == "$RELEASE_FOUNDATION_REF" ]] || release_fail "Chat and Harness tags disagree about Foundation for $RELEASE_TAG"
  [[ $(printf '%s\n' "$tag_message" | sed -n 's/^deepthink=//p') == "$RELEASE_DEEPTHINK_REF" ]] || release_fail "Chat and Harness tags disagree about Deepthink for $RELEASE_TAG"
  [[ $(printf '%s\n' "$tag_message" | sed -n 's/^deepact=//p') == "$RELEASE_DEEPACT_REF" ]] || release_fail "Chat and Harness tags disagree about Deepact for $RELEASE_TAG"
  for pair in "$FOUNDATION_ROOT:$RELEASE_FOUNDATION_REF" "$DEEPTHINK_ROOT:$RELEASE_DEEPTHINK_REF" "$DEEPACT_ROOT:$RELEASE_DEEPACT_REF"; do
    repository=${pair%%:*}
    ref=${pair#*:}
    git -C "$repository" cat-file -e "$ref^{commit}" || release_fail "Dependency commit $ref is missing from $repository"
    git -C "$repository" merge-base --is-ancestor "$ref" FETCH_HEAD || release_fail "Dependency commit $ref was not pushed to $RELEASE_BRANCH in $repository"
  done
  for repository in "$RELEASE_ROOT" "$CHAT_ROOT"; do
    git -C "$repository" show-ref --verify --quiet "refs/tags/$RELEASE_TAG" || release_fail "Local release tag is missing in $repository: $RELEASE_TAG"
    if release_json=$(gh release view "$RELEASE_TAG" --repo "$( [[ $repository == "$RELEASE_ROOT" ]] && printf '%s' "$HARNESS_REPO" || printf '%s' "$CHAT_REPO" )" --json isDraft 2>/dev/null); then
      is_draft=$(node -e 'console.log(JSON.parse(process.argv[1]).isDraft)' "$release_json")
      [[ $is_draft == true ]] || release_fail "Release $RELEASE_TAG is already published"
    fi
  done
  export RELEASE_VERSION RELEASE_TAG
  export RELEASE_FOUNDATION_REF RELEASE_DEEPTHINK_REF RELEASE_DEEPACT_REF
  release_log "Resuming $DEPLOYMENT_TYPE deployment for $RELEASE_TAG"
}

run_local_stage() {
  case $1 in
    mac-chat) bash "$DIR/04-build-mac-chat.sh" "$RELEASE_TAG" ;;
    mac-desktop) bash "$DIR/05-build-mac-desktop.sh" "$RELEASE_TAG" ;;
    win-chat) bash "$DIR/06-build-win-chat.sh" "$RELEASE_TAG" ;;
    win-desktop) bash "$DIR/07-build-win-desktop.sh" "$RELEASE_TAG" ;;
    publish) bash "$DIR/08-publish.sh" "$RELEASE_TAG" ;;
    *) release_fail "Unknown local deployment stage: $1" ;;
  esac
}

run_local_stages() {
  local stages=(win-chat win-desktop mac-chat mac-desktop publish)
  local selected=() started=false stage
  case ${ONLY_STAGE:-} in
    mac) selected=(mac-chat mac-desktop) ;;
    win) selected=(win-chat win-desktop) ;;
    '') selected=("${stages[@]}") ;;
    *) selected=("$ONLY_STAGE") ;;
  esac
  if [[ -n $FROM_STAGE ]]; then
    selected=()
    started=false
    for stage in "${stages[@]}"; do
      [[ $stage != "$FROM_STAGE" ]] || started=true
      if [[ $started == true ]]; then selected+=("$stage"); fi
    done
  fi
  for stage in "${selected[@]}"; do
    run_local_stage "$stage"
  done
}

if [[ -n $FROM_STAGE && -z $RELEASE_TAG ]]; then
  release_fail '--from requires --tag to resume an existing release'
fi
if [[ -n $FROM_STAGE && -n $ONLY_STAGE ]]; then
  release_fail 'Use either --from or --only, not both'
fi
if [[ -n $ONLY_STAGE && -z $RELEASE_TAG && $ONLY_STAGE != preflight ]]; then
  release_fail 'Build and publish stages require --tag'
fi
if [[ $DEPLOYMENT_TYPE == remote && -n $FROM_STAGE ]]; then
  release_fail '--from is available only for local deployment stages'
fi
if [[ $DEPLOYMENT_TYPE == local ]]; then
  case ${ONLY_STAGE:-} in
    ''|preflight|mac|win|mac-chat|mac-desktop|win-chat|win-desktop|publish) ;;
    *) release_fail "Unknown local deployment stage: $ONLY_STAGE" ;;
  esac
  if [[ -n $FROM_STAGE && $FROM_STAGE != mac-chat && $FROM_STAGE != mac-desktop && $FROM_STAGE != win-chat && $FROM_STAGE != win-desktop && $FROM_STAGE != publish ]]; then
    release_fail "Unknown local build stage: $FROM_STAGE"
  fi
else
  case ${ONLY_STAGE:-} in
    ''|preflight|remote) ;;
    *) release_fail "Unknown remote deployment stage: $ONLY_STAGE" ;;
  esac
fi

run_preflight
if [[ $ONLY_STAGE == preflight ]]; then
  exit 0
fi

if [[ -n $RELEASE_TAG ]]; then
  validate_resume
else
  confirm_release
  bash "$DIR/commit-sources.sh"
  RELEASE_FOUNDATION_REF=$(git -C "$FOUNDATION_ROOT" rev-parse HEAD)
  RELEASE_DEEPTHINK_REF=$(git -C "$DEEPTHINK_ROOT" rev-parse HEAD)
  RELEASE_DEEPACT_REF=$(git -C "$DEEPACT_ROOT" rev-parse HEAD)
  export RELEASE_FOUNDATION_REF RELEASE_DEEPTHINK_REF RELEASE_DEEPACT_REF
  bash "$DIR/push-source-branches.sh"
  bash "$DIR/02-bump-and-tag.sh" "$BUMP_REQUEST" "$RELEASE_TAG_PREFIX"
fi
bash "$DIR/push-release-tags.sh"

if [[ $DEPLOYMENT_TYPE == remote ]]; then
  bash "$DIR/remote-dispatch.sh"
  exit 0
fi

bash "$DIR/03-create-draft-release.sh" "$RELEASE_TAG"
run_local_stages
