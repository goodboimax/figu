<div align="center">

# figu

**Read, audit, and edit Figma from your terminal or any AI agent — with a human approval button on every write.**

[![CI](https://github.com/goodboimax/figu/actions/workflows/pruebas.yml/badge.svg)](https://github.com/goodboimax/figu/actions/workflows/pruebas.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js >= 20](https://img.shields.io/badge/node-%3E%3D20-339933.svg)](https://nodejs.org)
[![Dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)

**English** · [Español](README.es.md)

*Works on Figma's **Free (Starter) plan** · 100% local · Zero external relays · Zero npm dependencies*

</div>

---

> **Independent project:** `figu` (Figma MCP Universal) is an unofficial open-source tool and is not affiliated with, endorsed by, or sponsored by Figma, Inc.
>
> **Language note:** The CLI subcommands (`resumen`, `leer`, `cambios`, `codigo`, `revisar`, etc.) and plugin UI are currently in Spanish; every command and MCP tool is documented with English descriptions below.

---

## Why `figu`?

Most AI-to-Figma integrations either require paid API tiers, depend on external WebSocket relays and manual channel codes, or mutate your canvas blindly without letting you inspect changes first.

`figu` takes a different approach:

- **Works with any AI or plain terminal:** Ships a single `figu` CLI, a standard **MCP server (`figu mcp`)**, and an auto-installed agent skill for **Claude Code**, **Antigravity (`agy`)**, and **OpenCode**.
- **Human-in-the-loop by default:** Reads are instant and free. Every write shows an interactive card inside Figma — with a **before/after diff** for declarative edits or a **Run & Review → Keep / Discard** flow for scripts. Nothing mutates your canvas until you click.
- **Visual Before/After slider & live Spotlight:** Enable **Seguir en vivo (Spotlight)** to watch Figma's camera follow what the AI builds in real time, compare real PNG snapshots with an interactive **Before ↔ After slider**, and jump layer-by-layer with the **`← 1/N →` Spotlight tour** (or click any diff row to focus that layer on the canvas).
- **Safe undo guarantees:** Detects mid-flight edits so your work is never overwritten, rolls back partial failures automatically, and locks *Discard/Undo* the instant you make a manual edit (including styles) so it can never wipe your own work.
- **Fast & zero dependencies:** Pure Node.js (`>= 20`), custom `node:net` loopback client, custom RFC 6455 WebSocket server, and EWMA adaptive yielding inside Figma tuned against real 17,500-layer files.

| Capability | `figu` | TalkToFigma / figwright | Official Figma MCP |
|---|:---:|:---:|:---:|
| Works on Figma Free (Starter) plan | Yes | Yes | Limited monthly reads; writes require paid plan |
| Read **and** write designs | Yes | Yes | Read + write (paid plan) |
| Zero separate relay / manual channel codes | Yes | No (TalkToFigma) / Yes (figwright) | Cloud |
| Human before/after approval card + visual slider & Spotlight | **Yes** | No | No |
| Safe 1-click Undo locked after manual edits | **Yes** | No | N/A |
| Terminal CLI + compact MCP (10 tools) + Agent Skill | **Yes** | MCP only (40–150+ tools) | MCP only |
| Runtime npm dependencies | **0** | Multiple | Hosted |

---

## Architecture

```mermaid
flowchart LR
    AI["AI Agent or Terminal<br/>(Claude Code · Antigravity · OpenCode)"]
    CLI["figu CLI / figu mcp<br/>(node:net loopback)"]
    BR["Local Bridge<br/>127.0.0.1 & ::1 :38473<br/>Bearer key + Origin/UA check"]
    UI["Figma Plugin UI<br/>(WebSocket + Approval Cards)"]
    SANDBOX["Figma Sandbox<br/>(QuickJS Plugin API)"]

    AI --> CLI
    CLI -- "HTTP + Bearer key" --> BR
    BR <-- "Local WebSocket" --> UI
    UI -- "Human clicks Apply / Run" --> SANDBOX
    SANDBOX -- "Before/after verify + Undo guard" --> UI
```

---

## Quick Start (60 seconds)

### Prerequisites

- **[Node.js 20+](https://nodejs.org)** (`node -v`)
- **Figma Desktop** (macOS, Windows, or [`figma-linux`](https://github.com/Figma-Linux/figma-linux) on Linux)
- Edit access on any Figma file you want to modify

### 1. Clone and install

<details open>
<summary><strong>macOS & Linux</strong></summary>

```bash
git clone https://github.com/goodboimax/figu.git
cd figu
npm install -g .
figu instalar
```

*On Linux without global `npm` write permissions (no `sudo` needed):*

```bash
git clone https://github.com/goodboimax/figu.git
cd figu
node bin/figu.js instalar
```

This installs the plugin into `~/FigmaMCPUniversal`, installs the skill for Claude Code / Antigravity / OpenCode, and links `figu` into `~/.local/bin/figu`. Make sure `~/.local/bin` is in your `PATH`.

</details>

<details>
<summary><strong>Windows (PowerShell)</strong></summary>

```powershell
git clone https://github.com/goodboimax/figu.git
cd figu
npm install -g .
figu instalar
```

</details>

### 2. Import the plugin in Figma Desktop (one time only)

1. Open any file in **Figma Desktop**.
2. Go to **Plugins → Development → Import plugin from manifest…**
3. Select `FigmaMCPUniversal/manifest.json` inside your home folder (`~/FigmaMCPUniversal/manifest.json` on macOS/Linux, `%USERPROFILE%\FigmaMCPUniversal\manifest.json` on Windows).
4. Run it via **Plugins → Development → Figma MCP Universal**.

### 3. Verify your setup

```bash
figu doctor
```

Expected output:

```text
  ✓ Node 22.x.x
  ✓ Plugin copiado en ~/FigmaMCPUniversal
  ✓ Skill instalada
  ✓ El comando figu está disponible
  ✓ Puente encendido en este computador
  ✓ Figma conectado: My Design File
  ✓ El plugin abierto está al día
```

### Updating

```bash
cd figu
git pull
figu instalar
```

Figma automatically reloads the development plugin (or close and reopen it if needed).

---

## Connect Your AI Agent

`figu instalar` automatically installs the agent skill to:
- `~/.agents/skills/figma-universal/SKILL.md` (**Antigravity** & **OpenCode**)
- `~/.claude/skills/figma-universal/SKILL.md` (**Claude Code**)

Once the plugin is open in Figma, any terminal-capable agent can use `figu` directly — or you can connect via **MCP**:

| AI Client | MCP Configuration |
|---|---|
| **Claude Code** | `claude mcp add --scope user figma-universal -- figu mcp` |
| **Antigravity (`agy`)** | Merge into `mcpServers` in `~/.gemini/config/mcp_config.json`:<br>`"figma-universal": {"command": "figu", "args": ["mcp"]}` |
| **OpenCode** | Merge into `mcp.servers` in `~/.config/opencode/opencode.json`:<br>`"figma-universal": {"type": "local", "command": ["figu", "mcp"]}` |
| **Any MCP client** | Command: `figu`, Args: `["mcp"]`, Transport: `stdio` |

**Quick sanity check:** once connected, ask your AI *"summarize the open Figma file"* — it should call `figu resumen` / `figma_resumen` and list your frames, components, and variables.

---

## How Human-in-the-Loop Approval Works

| Incoming write | What you see in Figma | Action |
|---|---|---|
| **Declarative changes** (`cambios` / `masivo`) | Every node and property with exact **before → after** values and color swatches | Click **Aplicar** (or **No**). After applying, 1-click **Deshacer** |
| **Script** (`codigo`) | Collapsible source code + risk warnings (deletes, detaches, variables, styles) | Click **Ejecutar y revisar**, inspect the canvas, then click **Conservar** or **Descartar** |

**Built-in safety rails:**
- **No silent overwrites:** If anyone edits the file while a card is waiting, `figu` refreshes the diff and asks you to review again instead of clobbering changes.
- **Post-write verification:** Declarative edits re-read every written property from Figma and report `comprobado: false` with exact mismatches (e.g., `x` ignored inside Auto Layout).
- **Atomic rollback on error:** If a batch or script throws mid-run, `figu` triggers undo and verifies every created/deleted/edited node returned to its prior state.
- **Human-edit lock:** The moment you manually edit any layer or style in Figma (`nodechange` / `stylechange`), *Discard* and *Undo* lock automatically so `figu` never undoes your manual work. *(Note: Figma's Plugin API does not emit an event for manual variable edits.)*
- **Hands-free toggle:** *"Aplicar sin preguntar"* can only be toggled manually inside the plugin UI and resets automatically when the plugin closes.

---

## CLI Reference

Run `figu` with no arguments to print the built-in help. All commands accept `--archivo "<name|session>"` (when multiple Figma files are open) and `--espera <seconds>` (default `100`).

### Read Commands (no approval required)

| Command | Description | Example |
|---|---|---|
| `figu estado` | Bridge status, connected Figma files, active orders | `figu estado` |
| `figu resumen` | File overview: frames, components, variables, styles | `figu resumen` |
| `figu leer <id…\|seleccion\|pagina>` | Inspect nodes or search with `--tipo`, `--nombre`, `--texto`, `--campos`, `--hondo`, `--max`, `--ocultas` | `figu leer pagina --tipo TEXT --campos texto` |
| `figu foto <id…\|seleccion>` | Export PNG / JPG / SVG / PDF (`--escala`, `--formato`, `--dir`) | `figu foto 12:34 --escala 2 --dir fotos` |
| `figu revisar [id]` | Audit WCAG 2.2 AA contrast, clipped text, touch targets (<44px / <24px), unbound colors, default names (`--sin`) | `figu revisar seleccion` |
| `figu ver <id…>` | Select and zoom to layer(s) in Figma | `figu ver 12:34` |

### Write Commands (require approval in Figma)

| Command | Description | Example |
|---|---|---|
| `figu cambios <file.json\|->` | Propose declarative creates, edits, moves, and deletes | `figu cambios edits.json --titulo "Fix CTA"` |
| `figu masivo texto\|color\|nombre <from> <to>` | Bulk replace across the current page (or `--en <id>`, `--regex`, `--ocultas`) | `figu masivo color "#FF0000" "var:Error"` |
| `figu codigo <script.js\|->` | Run an async Figma Plugin API script (`--datos '{...}'`) | `figu codigo recetas/numerar-pantallas.js` |
| `figu espera <orderId>` | Resume waiting for a pending/running order without duplicating it | `figu espera 4b1dcb72` |

#### Declarative change fields (`figu cambios`)

```bash
figu cambios - --titulo "Update payment button" <<'JSON'
[
  { "id": "12:34", "texto": "Pay now", "relleno": "var:Brand/Primary" },
  { "id": "12:40", "borrar": true },
  { "crear": "marco", "como": "$banner", "dentroDe": "12:3", "nombre": "Notice", "x": 16, "y": 80, "ancho": 343, "alto": 64, "relleno": "#FFF4C2", "radio": 12 },
  { "crear": "texto", "dentroDe": "$banner", "texto": "Almost done", "x": 16, "y": 20, "letra": 16 }
]
JSON
```

- **Editable fields:** `nombre`, `texto`, `x`, `y`, `ancho`, `alto`, `visible`, `bloqueado`, `opacidad`, `relleno`, `borde`, `grosor`, `radio`, `letra`, `fuente`, `separacion`, `margen` (plus read-only `caja`)
- **Colors:** `#RRGGBB`, `#RRGGBB/50`, `var:VariableName` (including names with slashes & numbers like `var:Gray/500`), `var:VariableName/50`, or `null`
- **Creation types:** `marco`, `texto`, `rectangulo`, `elipse`, `seccion`, `svg` (`"svg": "<svg...>"`), `copia`, `instancia`, `componente` (`"de": "id"`)

#### Exit Codes

| Code | Meaning |
|---:|---|
| `0` | Success |
| `1` | Execution error, rejected, cancelled, or bridge failure |
| `2` | Invalid CLI arguments or malformed JSON |
| `3` | `PENDIENTE` or `SIGUE` — waiting for approval or still running (follow up with `figu espera <id>`, never re-send) |
| `4` | `SIN_PLUGIN` — Figma plugin is not open/connected |

---

## MCP Tools (`figu mcp`)

All 10 tools mirror the CLI over standard JSON-RPC 2.0 `stdio`:

| Tool | Read-only | Purpose |
|---|:---:|---|
| `figma_estado` | Yes | Connection, file, and order status |
| `figma_resumen` | Yes | Frames, components, variables, and styles |
| `figma_leer` | Yes | Tree inspection and filtered search (supports comma-separated `tipo` & multiple IDs) |
| `figma_foto` | Yes | Export node screenshots returned inline as MCP `image` content |
| `figma_revisar` | Yes | Accessibility & hygiene audit (WCAG 2.2 AA contrast, touch targets, clipping, tokens) |
| `figma_ver` | Yes | Select and scroll/zoom to node(s) in Figma |
| `figma_cambios` | No | Propose declarative changes with before/after approval card |
| `figma_masivo` | No | Bulk replace text, color, or layer names on the current page or subtree |
| `figma_codigo` | No | Execute an async Figma Plugin API script with Keep/Discard review |
| `figma_espera` | Yes | Wait on a pending order ID |

---

## Recipes (`recetas/`)

Save repeatable Figma scripts as `.js` files with `// titulo:` and `// detalle:` headers and run them with `figu codigo`:

```js
// titulo: Number selected screens
// detalle: Prefixes selected frames with 01, 02... left-to-right, top-to-bottom
const frames = figma.currentPage.selection.filter((n) => n.type === "FRAME");
ayuda.pide(frames.length > 1, "Select at least two frames.");
frames.sort((a, b) => (Math.abs(a.y - b.y) > 50 ? a.y - b.y : a.x - b.x));
let i = (datos && datos.desde) || 1;
for (const n of frames) n.name = String(i++).padStart(2, "0") + " · " + n.name.replace(/^\d+ · /, "");
return frames.map((n) => n.name);
```

Scripts receive `figma`, `datos`, `console`, and `ayuda` (`nodo`, `letras`, `color`, `pinturas`, `pon`, `svg`, `pide`, `avance`, `respira`). Call `await ayuda.respira()` periodically in heavy loops so the user can cancel cleanly — `figu` automatically adapts yield frequency to the cost of redrawing the file.

See [`recetas/contar-iconos.js`](recetas/contar-iconos.js) and [`recetas/numerar-pantallas.js`](recetas/numerar-pantallas.js).

---

## Performance

Measured live on a real **17,500-layer** Figma Desktop file (`figma-linux`, Node.js):

| Workload | Result | Notes |
|---|---:|---|
| Cold CLI (`figu estado`) | **~70 ms** | Pure `node:net` client (blank `node` floor: 39 ms) |
| Warm MCP (`figma_estado`) | **1.2 ms** | Persistent `stdio` + cached bridge verification |
| Page component scan (`resumen`) | **10 ms** | 7.9× faster via `skipInvisibleInstanceChildren = true` |
| Search 3,665 text nodes across 17,500 layers | **1.39 s** | Down from 2.11 s (`--campos texto` + `ruta` cache + adaptive yielding) |
| Accessibility audit of 2,825-layer section (`revisar`) | **3.45 s** | Down from 5.89 s (bounding-box cache + zero-alloc reverse scans) |
| Heavy script creating 2,825 layers + 60 vars + 59 components | **26–29 s** | Down from **63.2 s** (2.2× faster via EWMA adaptive yielding; zero-yield Figma engine floor on the same file is 21.2–26.8 s) |

---

## Security Model

- **Loopback only:** The bridge binds strictly to `127.0.0.1` and `::1` on port `38473` (refusing to start if `::1` is already occupied by another process).
- **Mutual authentication & per-machine secret:** A 48-char random key is created atomically (`0600`) in `~/.figma-mcp-universal/clave`. HTTP clients verify an HMAC-SHA256 challenge on `/salud?n=<nonce>` before sending `Authorization: Bearer <key>`, and the plugin WebSocket performs a mutual **HMAC-SHA256 challenge-response** — never sending the raw key or accepting any command before verifying the bridge.
- **Browser & DNS-rebinding defense:** HTTP rejects non-local `Host`, any `Origin`, and cross-site `Sec-Fetch-Site`. WebSocket `/plugin` requires local `Host` and, when an `Origin` header is present, requires `null` / `https://www.figma.com` plus a Figma Desktop / `figma-linux` User-Agent.
- **Zero-internet plugin:** `plugin/manifest.json` restricts `networkAccess` to `ws://localhost:38473` only.
- **Privacy-preserving logs:** `~/.figma-mcp-universal/registro.txt` records only action names, status codes, and durations — never design content or keys.

See [SECURITY.md](SECURITY.md) for full details and vulnerability reporting.

---

## Limitations & Troubleshooting

- **One plugin at a time:** Figma Desktop only allows one active plugin per tab; reopen **Plugins → Development → Figma MCP Universal** in each session.
- **Not on Figma Community:** Manual manifest import is required once (automated AI plugins that overlap with Figma's own MCP are generally not listed on Figma Community).
- **Linux:** Works via [figma-linux](https://github.com/Figma-Linux/figma-linux) (community client).
- **Starter plan page limit:** Figma's Free plan limits files to 3 pages; scripts that call `createPage()` will receive Figma's native limit error cleanly.
- **Something not connecting?** Run `figu doctor` — it checks Node version, installed plugin hash, agent skills, `PATH`, local bridge health, and live Figma connection.

---

## Project Layout

```text
bin/figu.js                  CLI entry point
plugin/
  manifest.json              Figma development plugin manifest (localhost-only)
  code.js                    Figma QuickJS sandbox: reads, diffs, scripts, audit, undo guard
  ui.html                    Plugin UI cards + WebSocket client
src/
  servidor.js                Local HTTP + WebSocket bridge (127.0.0.1 & ::1)
  ws.js                      Minimal zero-dependency RFC 6455 WebSocket server
  cliente.js                 Fast node:net loopback client + bridge auto-launcher
  mcp.js                     JSON-RPC 2.0 MCP server over stdio
  instalar.js                Cross-platform installer & figu doctor
  comun.js                   Paths, atomic key management, fast file fingerprinting
skill/figma-universal/       Agent skill for Claude Code, Antigravity & OpenCode
recetas/                     Example reusable scripts
pruebas/                     53 unit & end-to-end tests with a strict Figma simulator
```

---

## Contributing & License

Contributions, bug reports, and ideas are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Run the full zero-dependency test suite locally with:

```bash
npm test
```

Licensed under the [MIT License](LICENSE). Third-party attributions and licenses are listed in [CREDITOS.md](CREDITOS.md).
