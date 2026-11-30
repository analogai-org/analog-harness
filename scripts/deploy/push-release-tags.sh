#!/usr/bin/env bash
# Push Chat and Harness version commits and tags after source branches are available.
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/env.sh"
source "$RELEASE_ROOT/scripts/release/common.sh"

release_push "$CHAT_ROOT"
release_push "$RELEASE_ROOT"
release_success "Version commits and $RELEASE_TAG were pushed."
