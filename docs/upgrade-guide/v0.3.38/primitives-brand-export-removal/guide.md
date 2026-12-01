---
kind: upgrade-guide
description: "The client primitives package no longer exports its DeepSeek logo and wordmark components."
---

# Client brand artwork exports were removed

English | [中文](guide.zh.md)

## Change

`@deepseek-ai/dsh-client-ui-primitives` no longer exports `FishLogo`, `FISH_LOGO_PATH`, `FISH_LOGO_VIEWBOX`, `BrandWordmark`, or `BrandWordmarkProps`. Consumers that import these symbols must remove those imports before upgrading.

## Migration

1. Search the application for the removed symbols and delete the imports and render calls. Use application-owned artwork for any remaining product-specific mark or wordmark.
2. Remove code that depends on the exported fish path or viewBox; the package no longer publishes that artwork.
3. Build the consumer and confirm that no removed symbol is imported from `@deepseek-ai/dsh-client-ui-primitives`.
