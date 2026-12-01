---
description: "Sidebar product-name occupant for official builds; for users and maintainers composing this client plugin."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-brand-official

English | [中文](README.zh.md)

## Summary

This package fills the sidebar name slot with the neutral product name in an `official` client build. Other profiles use the same shell fallback, so the displayed identity is consistent across builds. It leaves the sidebar mark empty, and the blank-session hero is text-only. The package has no runtime state and does not affect model requests.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Mount this plugin in the browser roster and build with the `official` profile to register the sidebar name occupant.

### Choosing the profile

`DSH_CLIENT_BUILD_PROFILE` selects whether the sidebar name slot is occupied. An `official` build renders the same product name as the shell fallback and leaves the mark empty; other values leave both slots empty. The conversation hero is text-only for every profile.

### Replacing the brand

A deployment with a different product name can compose a package that occupies the sidebar name slot. Occupying a slot is the only composition route; there is no brand configuration surface here.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The sidebar mark and name occupants install as one declaration-aware registration set. The browser half is [`src/client/index.ts`](src/client/index.ts); the node half is an empty Loader seat. The document title uses the localized product name independently of these slots.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

Read these pages when the brand surface is not enough. They move from the slots this package occupies to the shell that renders them.

- [ui-sidebar](../ui-sidebar/README.md) — declares `sidebar.brand.mark` and `sidebar.brand.name` and renders their fallbacks.
- [ui-conversation](../ui-conversation/README.md) — renders the text-only blank-session hero.
- [Web client architecture](../../../docs/subsystems/web-client.md) — how browser plugin rows load and register slots.

-----

<a id="model-experience"></a>
## Model Experience

None, as the package contributes browser presentation only; nothing here reaches a model request.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>


These limits define how brand presentation is supplied. They are current package constraints, not a brand-design comparison or a task backlog.

- **One occupant set** — alternative presentation belongs in another Cordis package occupying the same slots.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
