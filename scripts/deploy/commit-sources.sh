#!/usr/bin/env bash
# Commit all Git-visible source changes before versioning or building the release.
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/env.sh"

repo_names=(analog-harness chat foundation deepthink deepact)
repo_dirs=("$RELEASE_ROOT" "$CHAT_ROOT" "$FOUNDATION_ROOT" "$DEEPTHINK_ROOT" "$DEEPACT_ROOT")

for index in "${!repo_names[@]}"; do
  repository=${repo_dirs[$index]}
  if [[ -z $(git -C "$repository" status --porcelain) ]]; then
    release_log "No source changes in ${repo_names[$index]}"
    continue
  fi
  git -C "$repository" add --all
  if git -C "$repository" diff --cached --quiet; then
    release_log "No committable source changes in ${repo_names[$index]}"
    continue
  fi
  git -C "$repository" commit -m "chore(release): source changes for $RELEASE_TAG"
done

for repository in "${repo_dirs[@]}"; do
  [[ -z $(git -C "$repository" status --porcelain) ]] || release_fail "Source commit left changes in $repository"
done
release_success "All Git-visible source changes are committed."
