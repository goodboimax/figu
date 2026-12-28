# Security Policy

## Threat Model

`figu` is a **local-only** developer bridge between your terminal/AI agent and Figma Desktop on the same machine.

### What `figu` protects against
- **Remote / network access:** The local bridge binds strictly to `127.0.0.1` and `::1` on port `38473` (failing loudly if `::1` is already occupied by another process).
- **Malicious websites & DNS rebinding:** HTTP rejects non-local `Host`, any `Origin`, and cross-site `Sec-Fetch-Site`. The WebSocket `/plugin` endpoint requires a local `Host` and a Figma Desktop / `figma-linux` User-Agent.
- **Unauthorized local HTTP/WS clients:** Requires a 48-character random bearer secret stored in `~/.figma-mcp-universal/clave` (`0600` on POSIX), compared with `crypto.timingSafeEqual`. Clients probe `/salud` before sending credentials so foreign processes on port `38473` never receive the secret.
- **Accidental or silent canvas mutations:** Every write requires explicit approval in the Figma plugin UI (unless the user manually enables *Aplicar sin preguntar* for the current session), detects mid-flight edits, and locks *Discard/Undo* after manual edits.
- **Data exfiltration via the plugin:** `plugin/manifest.json` restricts `networkAccess` to `ws://localhost:38473` only (`allowedDomains: ["none"]`). Logs (`registro.txt`) record only action names, status codes, and durations — never design content or secrets.

### Out of scope
- **Malicious software already running under your OS user account:** Any local process with permission to read `~/.figma-mcp-universal/clave` can talk to the bridge. Always review `figu codigo` scripts before clicking **Ejecutar y revisar** — `figmaDePrograma` guards against accidental `commitUndo`/`triggerUndo`/`ui` misuse, not adversarial JavaScript.

## Reporting a Vulnerability

If you discover a security vulnerability, please do **not** open a public issue. Use GitHub's private **Security Advisories** tab on [`goodboimax/figu`](https://github.com/goodboimax/figu/security) to report it privately with reproduction steps.
