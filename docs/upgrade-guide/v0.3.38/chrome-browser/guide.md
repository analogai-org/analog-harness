---
kind: upgrade-guide
description: "Desktop sessions use an agent-controllable Chromium Browser inside the Harness Sidebar."
---

# Desktop in-app Browser controls

English | [中文](guide.zh.md)

## Change

Desktop enables the Chromium Browser in the right Sidebar and provides `browser_*` tools that operate the same tabs users see. The Browser stores cookies and site data in a persistent profile per workspace. It does not import the profile or cookies from standalone Chrome. Web keeps the Sidebar Browser disabled and does not provide these tools.

Allowed HTTP(S) sign-in popups open as child windows inside Desktop, retain their opener relationship, and use the same workspace profile. Closing the originating Browser tab closes its popups.

## Migration

1. Remove any Desktop profile override that leaves `ui-sidebar-browser.disabled` set to `true`.
2. Remove any custom browser connector configured specifically for Harness; Desktop Browser control does not require a separate extension or Chrome connection.
3. Open **Browser** from the right Sidebar and sign in to sites there. The Harness Browser retains site cookies and storage across restarts for that workspace.
