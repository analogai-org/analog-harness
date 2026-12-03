# Agent Note: Live Chat model route preview

Status: implemented

English | [中文](2026-12-03-live-chat-model-route-preview.zh.md)

## Problem

The composer needed to show its selected Chat routes beside the Agent intelligence control, and profile changes needed a read-only way to inspect eligible operational, tactical, and strategist models. Saving a profile just to inspect its routes would alter Chat settings while the user was still exploring.

## Decision

The composer displays the selected route names as plain text separated by `/` beside an Agent intelligence button. The names omit role and provider prefixes; only the button opens the route editor. Changing Cost effective, Balanced, or Smartest requests `GET /v1/agents/{agent_id}/models/routing-preview?intelligence_level=<level>` from Chat. The read-only response returns each role's eligible model options and preferred model without changing policy, assignments, or route rings. The UI retains a selected model while it remains eligible and otherwise adopts the preview's preferred model. Custom keeps its selected routes, hides the preview, and does not request the preview endpoint; its route selectors remain editable. Save submits the profile, all selected routes, and both routing switches together; Chat validates routes against the submitted profile before writing. Settings displays live routing status in a three-role card using the preview card design.

The UI calls the `fastest` profile “Cost effective”; the wire enum remains `fastest` for stored policy compatibility.

## Alternatives considered

**Save the profile as soon as it changes.** Rejected because previewing a profile would change persisted settings and runtime routing before the user chose Save.

**Derive eligible models in the Harness client.** Rejected because it would duplicate Chat's profile ranges and model classification rules, allowing previews to drift from the runtime.

## Consequences

- Standard-profile route selectors and previews respond to a profile change without writing settings; Custom uses its saved routes without a preview. Save applies the draft to later requests.
- Standard-profile preview requires the local Chat service. While a preview loads or fails, the dialog reports its state and offers retry; Save stays disabled until that profile's route options load. Custom can be saved without a preview request.
- The input shows the three selected model names as plain slash-separated text, and the Agent intelligence button opens the editor. Settings shows Operational, Tactical, and Strategist labels with current model names.

## Testing

Component coverage checks the three composer routes, the combined dialog, profile-dependent option refresh, and the complete Save request. Chat endpoint coverage checks profile-specific route candidates and that previewing does not replace the configured route assignment.
