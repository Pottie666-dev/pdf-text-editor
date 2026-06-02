---
name: Expo Workflow Restart Pattern
description: How to reliably start/restart Expo workflows — the restart_workflow tool with long timeouts fails; use restartWorkflow() via code_execution with a short timeout instead.
---

## The Rule

To restart an Expo (mobile) workflow, use `restartWorkflow` via `code_execution` with a **short timeout (5 seconds)**, not the `restart_workflow` tool with a long timeout.

```javascript
const result = await restartWorkflow({ workflowName: "artifacts/pdf-editor: expo", timeout: 5 });
```

## Why

Expo's Metro dev server lazily binds the web preview port — it logs "Web is waiting on http://localhost:<PORT>" but doesn't actually accept HTTP connections until a browser first requests the page. The `restart_workflow` tool with a long timeout (30–120s) waits for the port to start accepting connections, times out, then the platform kills the process.

Using `restartWorkflow()` from `code_execution` with `timeout: 5` returns immediately after starting the process without blocking on a port health check.

## How to Apply

- Use this pattern any time you need to restart an Expo/mobile artifact workflow.
- After restarting, wait ~10 seconds then screenshot or curl the port to confirm Metro started.
- The `openPorts` in `getWorkflowStatus` will show 3000 (the internal proxy port) even if `localPort` in artifact.toml is different (e.g. 25014).
