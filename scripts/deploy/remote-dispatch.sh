#!/usr/bin/env bash
# Dispatch the pinned source revisions to GitHub-hosted release runners.
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/env.sh"

workflow=build-desktop-release.yml
release_commit=$(git -C "$RELEASE_ROOT" rev-parse "refs/tags/$RELEASE_TAG^{commit}")
run_json=$(gh run list --repo "$HARNESS_REPO" --workflow "$workflow" --limit 100 --json databaseId,status,conclusion,url,headSha,event)
run_match=$(node -e 'const [commit,raw]=process.argv.slice(1); const run=JSON.parse(raw).find(item=>item.event==="workflow_dispatch" && item.headSha===commit); console.log(JSON.stringify(run ?? null))' "$release_commit" "$run_json")
run_id=$(node -e 'const run=JSON.parse(process.argv[1]); console.log(run?.databaseId ?? "")' "$run_match")
if [[ -n $run_id ]]; then
  run_status=$(node -e 'console.log(JSON.parse(process.argv[1]).status ?? "")' "$run_match")
  run_conclusion=$(node -e 'console.log(JSON.parse(process.argv[1]).conclusion ?? "")' "$run_match")
  run_url=$(node -e 'console.log(JSON.parse(process.argv[1]).url ?? "")' "$run_match")
  if [[ $run_status == completed && $run_conclusion != success ]]; then
    gh run rerun "$run_id" --repo "$HARNESS_REPO"
    release_success "Restarted the failed GitHub release workflow: $run_url"
  elif [[ $run_status == completed ]]; then
    release_log "GitHub release workflow already succeeded: $run_url"
  else
    release_log "GitHub release workflow is already $run_status: $run_url"
  fi
  exit 0
fi

gh workflow run "$workflow" --repo "$HARNESS_REPO" --ref "$RELEASE_TAG" \
  --field "release_tag=$RELEASE_TAG" \
  --field runner_strategy=github-cloud \
  --field "foundation_ref=$RELEASE_FOUNDATION_REF" \
  --field "deepthink_ref=$RELEASE_DEEPTHINK_REF" \
  --field "deepact_ref=$RELEASE_DEEPACT_REF"
release_success "Dispatched $RELEASE_TAG to GitHub-hosted Mac and Windows runners."
printf 'Workflow: https://github.com/%s/actions/workflows/%s\n' "$HARNESS_REPO" "$workflow"
