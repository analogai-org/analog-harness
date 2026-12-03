---
kind: upgrade-guide
description: "Model routing policy updates now require adjacent operational, tactical, and strategist ranges to overlap."
---

# Model routing ranges must overlap

English | [中文](guide.zh.md)

## Change

The Chat `PUT /v1/model-routing-policy` endpoint now rejects a Tactical minimum above the Operational maximum or a Strategist minimum above the Tactical maximum. Each category must keep its own minimum at or below its maximum, and category maximums must increase from Operational through Strategist. The endpoint accepts ranges with no current catalog match so users can save them and see a warning in Models settings.

## Migration

1. If a client writes `PUT /v1/model-routing-policy` directly, keep `minimum_tactical_size_b <= maximum_operational_size_b` and `minimum_strategist_size_b <= maximum_tactical_size_b`, while preserving ordered maxima and each category's own minimum and maximum.
2. Read the saved policy from `GET /v1/model-routing-policy`. In Models settings, adjust any category marked as having no matching cataloged model.
