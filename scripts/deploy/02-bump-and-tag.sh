#!/usr/bin/env bash
# 02-bump-and-tag.sh: Bump Chat and Harness versions and create matching tags.
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/env.sh"

bump_request="${1:-patch}"
source "$RELEASE_ROOT/scripts/release/common.sh"
release_init
release_prepare "$bump_request" "$RELEASE_TAG_PREFIX"
release_success "Versioned Chat and Harness as $RELEASE_TAG."
