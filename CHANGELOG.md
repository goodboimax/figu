# Changelog

All notable changes to `figu` will be documented in this file.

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
