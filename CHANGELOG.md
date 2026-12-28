# Changelog

All notable changes to `figu` will be documented in this file.

## [Unreleased]

### Added
- **Live Spotlight camera (`Seguir en vivo`)**: Optional camera tracking in the plugin that smoothly follows created/edited layers while the AI works and frames all touched nodes on completion.
- **Visual Before / After slider**: Captures real PNG snapshots before and after changes/scripts (`exportAsync`) with an interactive comparison slider, press-and-hold *Ver antes* toggle, and click-to-zoom.
- **Spotlight layer tour (`← 1/N →` + `Todo`)**: Step through touched layers directly on the Figma canvas, plus click-to-focus on any pending change row before applying.
- **Modular plugin source & zero-dep linter**: Split `plugin/code.js` into 7 focused modules under `plugin/src/*.js` assembled via `scripts/arma-plugin.js` (`npm run build:plugin`), plus `scripts/lint.js` (`npm run lint`) wired into CI.

### Security & Reliability
- **Mutual HMAC-SHA256 authentication**: Both `/salud?n=<nonce>` (HTTP client ↔ bridge) and `/plugin` WebSocket (bridge ↔ pure-JS HMAC in `plugin/ui.html`) mutually verify possession of the local secret before sending credentials or accepting commands.
- **Idempotent writes & safer rollbacks**: Client-generated order IDs prevent duplicate writes on mid-connection drops; partial-write tracking (`t.toco`) prevents accidental undo of prior human edits; `stylechange` and unwatched-page guards protect manual work.
- **Expanded test suite**: 69 automated tests across `pruebas/ui.test.js`, `pruebas/plugin.test.js`, and `pruebas/completo.test.js` (Node 20/22 on Ubuntu, macOS, and Windows).

## [0.1.0] - 2026-12-28

### Added
- **CLI (`figu`)**: `estado`, `resumen`, `leer`, `foto`, `revisar`, `ver`, `cambios`, `masivo`, `codigo`, `espera`, `instalar`, `doctor`, and `mcp`.
- **MCP server (`figu mcp`)**: 10 JSON-RPC 2.0 tools over `stdio` compatible with Claude Code, Antigravity (`agy`), and OpenCode.
- **Agent skill**: Auto-installed to `~/.agents/skills/figma-universal/SKILL.md` and `~/.claude/skills/figma-universal/SKILL.md`.
- **Figma development plugin (`plugin/code.js`, `plugin/ui.html`)**:
  - Interactive before/after diff cards for declarative changes (`cambios`, `masivo`).
  - Run & Review → Keep / Discard workflow with cancellation and undo guards for scripts (`codigo`).
  - WCAG 2.2 AA contrast, clipped text, touch target, unbound color, and default layer name auditor (`revisar`).
  - EWMA spike-clamped adaptive yielding (`respirador`) tuned for large 17,500+ layer Figma files, plus `skipInvisibleInstanceChildren` acceleration and caching.
- **Zero-dependency local bridge**: Fast `node:net` loopback client, custom RFC 6455 WebSocket server, IPv4/IPv6 loopback binding, bearer key authentication, and 53 automated unit/end-to-end tests across Node 20/22 on Linux, macOS, and Windows.
