#!/usr/bin/env bash
# Push committed source changes in all five repositories before creating release tags.
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/env.sh"

for repository in "$FOUNDATION_ROOT" "$DEEPTHINK_ROOT" "$DEEPACT_ROOT" "$CHAT_ROOT" "$RELEASE_ROOT"; do
  git -C "$repository" push --atomic origin "HEAD:refs/heads/$RELEASE_BRANCH"
done
release_success 'Source branches were pushed.'
