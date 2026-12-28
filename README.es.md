<div align="center">

# figu

**Lee, audita y edita Figma desde la terminal o desde cualquier IA — con un botón humano para aprobar cada cambio.**

[![CI](https://github.com/goodboimax/figu/actions/workflows/pruebas.yml/badge.svg)](https://github.com/goodboimax/figu/actions/workflows/pruebas.yml)
[![Licencia: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js >= 20](https://img.shields.io/badge/node-%3E%3D20-339933.svg)](https://nodejs.org)
[![Dependencias: 0](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)

[English](README.md) · **Español**

*Funciona en el **plan gratis (Starter) de Figma** · 100% local · Sin relays externos · Cero dependencias npm*

</div>

---

> **Proyecto independiente:** `figu` (Figma MCP Universal) es una herramienta open-source no oficial y no tiene relación, respaldo ni afiliación con Figma, Inc.

---

## ¿Por qué `figu`?

La mayoría de las integraciones entre IA y Figma requieren planes pagos, dependen de servidores relay externos con códigos de canal manuales, o editan tu archivo a ciegas sin dejarte revisar nada antes.

`figu` está diseñado con otra filosofía:

- **Funciona con cualquier IA o directo en la terminal:** Incluye el CLI `figu`, un **servidor MCP estándar (`figu mcp`)** y una skill que se instala sola para **Claude Code**, **Antigravity (`agy`)** y **OpenCode**.
- **Tú apruebas cada escritura:** Leer es libre e instantáneo. Todo lo que escribe aparece como una tarjeta dentro de Figma — con el **antes y después** en cambios declarativos, o **Ejecutar y revisar → Conservar / Descartar** en programas. Nada toca tu diseño hasta que aprietas el botón.
- **Antes/Después visual y Spotlight en vivo:** Activa **Seguir en vivo (Spotlight)** para que la cámara de Figma siga lo que tu IA construye en tiempo real, compara capturas PNG reales con el **slider interactivo Antes ↔ Después**, y recorre lo tocado con el **tour `← 1/N →`** (o haz clic en cualquier fila para ir directo a esa capa en el canvas).
- **Deshacer seguro de verdad:** Detecta ediciones intermedias para no pisar tu trabajo, revierte automáticamente si algo falla a medias y bloquea *Descartar / Deshacer* apenas editas algo a mano (incluyendo estilos) para nunca borrarte tu propio avance.
- **Rápido y sin dependencias:** Node.js puro (`>= 20`), cliente loopback sobre `node:net`, servidor WebSocket RFC 6455 propio y pausas adaptativas suavizadas (EWMA) medidas sobre archivos reales de 17.500 capas.

| Capacidad | `figu` | TalkToFigma / figwright | MCP oficial de Figma |
|---|:---:|:---:|:---:|
| Funciona en el plan gratis (Starter) de Figma | Sí | Sí | Lecturas mensuales limitadas; escribir pide plan pago |
| Lee **y** escribe diseños | Sí | Sí | Lectura + escritura (plan pago) |
| Sin relay aparte ni códigos de canal manuales | Sí | No (TalkToFigma) / Sí (figwright) | Nube |
| Tarjeta humana de antes/después + slider visual y Spotlight | **Sí** | No | No |
| Deshacer seguro que se bloquea si editas a mano | **Sí** | No | N/A |
| CLI + MCP compacto (10 tools) + Skill | **Sí** | Solo MCP (40–150+ tools) | Solo MCP |
| Dependencias npm en runtime | **0** | Varias | Cloud |

---

## Arquitectura

```mermaid
flowchart LR
    AI["IA o Terminal<br/>(Claude Code · Antigravity · OpenCode)"]
    CLI["figu CLI / figu mcp<br/>(node:net local)"]
    BR["Puente local<br/>127.0.0.1 y ::1 :38473<br/>Clave Bearer + filtro Origin/UA"]
    UI["Ventana del Plugin<br/>(WebSocket + Tarjetas)"]
    SANDBOX["Sandbox de Figma<br/>(API QuickJS)"]

    AI --> CLI
    CLI -- "HTTP + clave Bearer" --> BR
    BR <-- "WebSocket local" --> UI
    UI -- "Aprietas Aplicar / Ejecutar" --> SANDBOX
    SANDBOX -- "Comprobación + guardia de Undo" --> UI
```

---

## Instalación rápida (60 segundos)

### Requisitos

- **[Node.js 20 o más nuevo](https://nodejs.org)** (`node -v`)
- **App de escritorio de Figma** (macOS, Windows o [`figma-linux`](https://github.com/Figma-Linux/figma-linux) en Linux)
- Permiso de edición en el archivo que quieras modificar

### 1. Clonar e instalar

<details open>
<summary><strong>macOS y Linux</strong></summary>

```bash
git clone https://github.com/goodboimax/figu.git
cd figu
npm install -g .
figu instalar
```

*En Linux sin permisos globales de `npm` (sin `sudo`):*

```bash
git clone https://github.com/goodboimax/figu.git
cd figu
node bin/figu.js instalar
```

Esto copia el plugin en `~/FigmaMCPUniversal`, instala la skill para Claude Code / Antigravity / OpenCode y enlaza `figu` en `~/.local/bin/figu`. Asegúrate de tener `~/.local/bin` en tu `PATH`.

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

### 2. Importar el plugin en Figma (una sola vez)

1. Abre cualquier archivo en la app de escritorio de **Figma**.
2. Ve a **Plugins → Development → Import plugin from manifest…**
3. Elige `FigmaMCPUniversal/manifest.json` dentro de tu carpeta personal (`~/FigmaMCPUniversal/manifest.json` en macOS/Linux, `%USERPROFILE%\FigmaMCPUniversal\manifest.json` en Windows).
4. Ábrelo desde **Plugins → Development → Figma MCP Universal**.

### 3. Comprobar que todo quedó listo

```bash
figu doctor
```

Salida esperada:

```text
  ✓ Node 22.x.x
  ✓ Plugin copiado en ~/FigmaMCPUniversal
  ✓ Skill instalada
  ✓ El comando figu está disponible
  ✓ Puente encendido en este computador
  ✓ Figma conectado: Mi Archivo
  ✓ El plugin abierto está al día
```

### Para actualizar

```bash
cd figu
git pull
figu instalar
```

Figma recarga solo el plugin de desarrollo (si no, ciérralo y ábrelo de nuevo).

---

## Usarlo con tu IA

`figu instalar` deja la skill instalada automáticamente en:
- `~/.agents/skills/figma-universal/SKILL.md` (**Antigravity** y **OpenCode**)
- `~/.claude/skills/figma-universal/SKILL.md` (**Claude Code**)

Con el plugin abierto, pídele lo que quieras (*“revisa el contraste de esta pantalla”*, *“cambia Pagar por Saldar en esta página”*). Si prefieres **MCP**:

| IA | Configuración MCP |
|---|---|
| **Claude Code** | `claude mcp add --scope user figma-universal -- figu mcp` |
| **Antigravity (`agy`)** | Fusiona dentro de `mcpServers` en `~/.gemini/config/mcp_config.json`:<br>`"figma-universal": {"command": "figu", "args": ["mcp"]}` |
| **OpenCode** | Fusiona dentro de `mcp.servers` en `~/.config/opencode/opencode.json`:<br>`"figma-universal": {"type": "local", "command": ["figu", "mcp"]}` |
| **Otro cliente MCP** | Comando: `figu`, argumentos: `["mcp"]`, transporte: `stdio` |

**Comprobación rápida:** con el plugin abierto, pídele a tu IA *"resume el archivo abierto en Figma"* — debería listar tus marcos, componentes y variables.

---

## Cómo se aprueba

| Qué llega | Qué ves en Figma | Qué aprietas |
|---|---|---|
| **Lista de cambios** (`cambios` / `masivo`) | Cada capa y propiedad con su **antes → después** y muestra de color | **Aplicar** (o **No**). Después queda **Deshacer** a un clic |
| **Programa** (`codigo`) | El código desplegable y avisos de riesgo (borrados, variables, estilos, otras páginas) | **Ejecutar y revisar**, miras cómo quedó y eliges **Conservar** o **Descartar** |

**Protecciones integradas:**
- **No pisa tu trabajo:** Si alguien edita el archivo mientras la tarjeta espera, recalcula el antes/después y te pide revisar de nuevo.
- **Comprobación real:** Relee cada propiedad escrita en Figma y avisa con `comprobado: false` si algo no quedó igual (por ejemplo, `x` dentro de Auto Layout).
- **Reversión automática:** Si un lote o programa falla a mitad de camino, deshace lo que alcanzó y comprueba que todo volvió atrás.
- **Bloqueo ante ediciones humanas:** Apenas editas manualmente una capa o estilo en Figma (`nodechange` / `stylechange`), *Descartar* y *Deshacer* se bloquean para no borrar tu trabajo. *(Nota: la API de plugins de Figma no emite evento por ediciones manuales de variables.)*
- **Modo directo opcional:** **Aplicar sin preguntar** solo lo puedes activar tú desde la ventana del plugin y se apaga solo al cerrarlo.

---

## Referencia del CLI

Ejecuta `figu` sin argumentos para ver la ayuda completa. Todos los comandos aceptan `--archivo "<nombre|sesion>"` (si hay varios archivos abiertos) y `--espera <segundos>` (por defecto `100`).

### Comandos de lectura (no piden permiso)

| Comando | Qué hace | Ejemplo |
|---|---|---|
| `figu estado` | Estado del puente, archivos conectados y órdenes activas | `figu estado` |
| `figu resumen` | Marcos, componentes, variables y estilos existentes | `figu resumen` |
| `figu leer <id…\|seleccion\|pagina>` | Inspecciona capas o busca (`--tipo`, `--nombre`, `--texto`, `--campos`, `--hondo`, `--max`, `--ocultas`) | `figu leer pagina --tipo TEXT --campos texto` |
| `figu foto <id…\|seleccion>` | Exporta PNG / JPG / SVG / PDF (`--escala`, `--formato`, `--dir`) | `figu foto 12:34 --escala 2 --dir fotos` |
| `figu revisar [id]` | Audita contraste WCAG 2.2 AA, textos cortados, zonas táctiles (<44px / <24px), colores sueltos y nombres por defecto (`--sin`) | `figu revisar seleccion` |
| `figu ver <id…>` | Selecciona y enfoca capas en Figma | `figu ver 12:34` |

### Comandos de escritura (piden aprobación en el plugin)

| Comando | Qué hace | Ejemplo |
|---|---|---|
| `figu cambios <archivo.json\|->` | Propone crear, editar, mover o borrar capas | `figu cambios cambios.json --titulo "Ajustar botón"` |
| `figu masivo texto\|color\|nombre <de> <a>` | Reemplazo masivo en la página actual (o `--en <id>`, `--regex`, `--ocultas`) | `figu masivo color "#FF0000" "var:Error"` |
| `figu codigo <receta.js\|->` | Corre un script async con la API de plugins (`--datos '{...}'`) | `figu codigo recetas/numerar-pantallas.js` |
| `figu espera <orden>` | Sigue esperando una orden pendiente sin enviarla de nuevo | `figu espera 4b1dcb72` |

#### Códigos de salida

| Código | Significado |
|---:|---|
| `0` | Todo bien |
| `1` | Falló, fue rechazado/cancelado o error del puente |
| `2` | Argumentos o JSON mal escritos |
| `3` | `PENDIENTE` o `SIGUE` — falta aprobación o sigue corriendo (usa `figu espera <orden>`, nunca lo repitas) |
| `4` | `SIN_PLUGIN` — el plugin no está abierto en Figma |

---

## Herramientas MCP (`figu mcp`)

Las 10 herramientas exponen exactamente las mismas capacidades por JSON-RPC 2.0 sobre `stdio`:

`figma_estado` · `figma_resumen` · `figma_leer` · `figma_foto` (devuelve imágenes inline) · `figma_revisar` · `figma_ver` · `figma_cambios` · `figma_masivo` · `figma_codigo` · `figma_espera`.

---

## Recetas (`recetas/`)

Guarda automatizaciones repetibles como archivos `.js` con encabezados `// titulo:` y `// detalle:` y córrelas con `figu codigo receta.js`. Reciben `figma`, `datos`, `console` y `ayuda` (`nodo`, `letras`, `color`, `pinturas`, `pon`, `svg`, `pide`, `avance`, `respira`).

Mira los ejemplos en [`recetas/contar-iconos.js`](recetas/contar-iconos.js) y [`recetas/numerar-pantallas.js`](recetas/numerar-pantallas.js).

---

## Rendimiento medido

Medido en vivo sobre un archivo real de **17.500 capas** en Figma Desktop (`figma-linux`, Node.js):

| Operación | Tiempo medido | Notas |
|---|---:|---|
| `figu estado` (CLI frío) | **~70 ms** | Cliente `node:net` sin `node:http` (piso vacío de Node: 39 ms) |
| `figma_estado` (MCP persistente) | **1,2 ms** | `stdio` persistente + caché de verificación del puente |
| Escaneo de componentes (`resumen`) | **10 ms** | 7,9× más rápido con `skipInvisibleInstanceChildren = true` |
| Buscar 3.665 textos en 17.500 capas | **1,39 s** | Bajó desde 2,11 s (`--campos texto` + caché de rutas + pausas adaptativas) |
| Revisión de accesibilidad en 2.825 capas (`revisar`) | **3,45 s** | Bajó desde 5,89 s (caché de cajas + recorridos sin copias) |
| Receta pesada creando 2.825 capas + 60 vars + 59 componentes | **26–29 s** | Bajó desde **63,2 s** (2,2× más rápido con EWMA adaptativo; el piso con 0 pausas del motor de Figma en el mismo archivo es 21,2–26,8 s) |

---

## Seguridad

- Escucha solo en `127.0.0.1` y `::1` en el puerto `38473` (y falla si `::1` está ocupado por otro proceso).
- Autenticación mutua: clave aleatoria local (`0600`) en `~/.figma-mcp-universal/clave`; el cliente verifica un desafío **HMAC-SHA256** en `/salud?n=<nonce>` antes de enviar `Bearer`, y el plugin usa desafío **HMAC-SHA256 mutuo** (nunca envía la clave en claro ni obedece órdenes antes de verificar al puente).
- Rechaza peticiones desde páginas web (`Origin`, `Sec-Fetch-Site`, `Host` no local) y exige User-Agent de Figma Desktop / `figma-linux` en WebSocket.
- El plugin no tiene acceso a internet (solo `ws://localhost:38473`).
- El registro (`registro.txt`) guarda solo acción, estado y duración — nunca contenido de diseños ni claves.

Detalles completos en [SECURITY.md](SECURITY.md).

---

## Límites

- Figma permite abrir un solo plugin a la vez y hay que abrirlo en cada sesión.
- No está en la tienda de Figma porque sus políticas restringen plugins que controlan archivos desde agentes externos; por eso se importa a mano una sola vez.
- En Linux se usa con [figma-linux](https://github.com/Figma-Linux/figma-linux) (cliente comunitario).

---

## Contribuir y licencia

Revisa [CONTRIBUTING.md](CONTRIBUTING.md) y corre las 53 pruebas locales sin dependencias con:

```bash
npm test
```

Licencia [MIT](LICENSE). Créditos de terceros en [CREDITOS.md](CREDITOS.md).
