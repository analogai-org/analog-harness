---
kind: upgrade-guide
description: "Model routing policy levels and default parameter ranges use the fastest, balanced, and smartest profiles."
---

# Model routing profiles use new names and ranges

English | [中文](guide.zh.md)

## Change

The Chat routing policy API replaces `low`, `medium`, and `high` with `fastest`, `balanced`, and `smartest`. Its default is now Fastest with 20–200B Operational and 200–1,000B Tactical and Strategist ranges; automatic intelligence adjustment is on and automatic model cycling is off. After retryable errors, automatic adjustment moves from Fastest to Balanced, then Smartest. Known saved profiles migrate to the matching new profile. Balanced routes through Terra for Tactical and Sol for Strategist; Smartest uses Astra for both.

## Migration

1. Update clients that call `PUT /v1/model-routing-policy` to send `fastest`, `balanced`, `smartest`, or `custom`; replace the old `low`, `medium`, or `high` values.
2. Keep using the existing numeric range fields. Chat migrates recognized saved profiles and retains custom ranges while enforcing ordered category bounds.
3. Confirm the active values with `GET /v1/model-routing-policy`. The response reports the selected profile's effective ranges and cycling settings.
