# Contributing to figu

Thank you for your interest in contributing! `figu` is designed to stay **small, fast, safe, and zero-dependency**.

## Development Setup

```bash
git clone https://github.com/goodboimax/figu.git
cd figu
npm run lint
npm test
```

No `npm install` is required — the project has **zero runtime or dev dependencies** and runs on Node.js 20+.

If you edit the Figma plugin logic, edit the modular source files in `plugin/src/*.js` and rebuild `plugin/code.js`:

```bash
npm run build:plugin
npm run lint && npm test
```

To test changes against your local Figma Desktop installation:

```bash
node bin/figu.js instalar
figu doctor
```

Figma automatically reloads the development plugin when `~/FigmaMCPUniversal/code.js` changes.

## Project Guidelines

- **Zero dependencies:** Stick to Node.js built-ins and standard Web/Figma Plugin APIs.
- **Keep it minimal:** Prefer small, readable changes over abstractions or layers of indirection.
- **Protect human work:** Never weaken approval cards, mid-flight edit checks, undo guards, or localhost-only security boundaries.
- **Test every fix:** Add or update tests in [`pruebas/plugin.test.js`](pruebas/plugin.test.js) (Figma sandbox logic) or [`pruebas/completo.test.js`](pruebas/completo.test.js) (bridge, WebSocket, CLI, MCP).
- **Cross-platform:** CI runs on Ubuntu, macOS, and Windows across Node 20 and Node 22. Avoid POSIX-only assumptions.

## Pull Requests

1. Fork the repository and create a focused branch.
2. Run `npm test` and confirm all tests pass.
3. Open a pull request explaining **what** changed, **why**, and how you verified it (including real Figma verification if touching `plugin/`).
