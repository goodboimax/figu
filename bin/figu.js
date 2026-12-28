#!/usr/bin/env node
import { readFileSync, writeFileSync, mkdirSync } from "node:fs"; import { join, resolve } from "node:path"; import { parseArgs } from "node:util";
process.stdout.on("error", (e) => { if (e.code === "EPIPE") process.exit(0); });
const AYUDA = `figu: maneja Figma desde la terminal o desde tu IA.

Leer (no pide permiso)
  figu estado                          ¿está conectado?
  figu resumen                         marcos, componentes de todo el archivo, variables y estilos
  figu tokens                          exporta variables locales  --formato json|css
  figu leer <id…|seleccion|pagina>     --hondo 2  --tipo TEXT,FRAME  --nombre "re"  --texto "re"  --campos a,b  --max 400  --ocultas
  figu foto <id…|seleccion>            --escala 2  --formato svg  --dir carpeta
  figu revisar [id]                    contraste, textos cortados, botones chicos…  --sin color,nombre
  figu ver <id…>                       lo muestra en Figma

Cambiar (la persona aprueba en el plugin)
  figu cambios <archivo.json|->        --titulo "Qué hace"
  figu codigo <archivo.js|->           --titulo "Qué hace"  --datos '{"a":1}'
  figu masivo texto|color|nombre <de> <a>   --en id  --regex  --ocultas
  figu espera <orden>                  sigue esperando una orden pendiente  --decision

Instalar
  figu instalar   ·   figu doctor   ·   figu mcp

En todas: --archivo "nombre" si hay varios abiertos, --espera segundos (100).
Salida: 0 bien, 1 falló, 2 mal escrito, 3 pendiente de aprobación, 4 Figma no está conectado.`;
const sale = (t, c = 0) => { process.stdout.write(t.endsWith("\n") ? t : t + "\n", () => process.exit(c)); };
const mal = (t) => { process.stderr.write(t + "\nEscribe “figu” para ver los comandos.\n"); process.exit(2); };
let leyoStdin = false;
const lee = (f) => {
  if (!f) mal("Falta el archivo. Usa - para leerlo de la entrada.");
  if (f === "-") { if (leyoStdin) mal("No puedes usar - dos veces en el mismo comando."); leyoStdin = true; }
  try { return readFileSync(f === "-" ? 0 : f, "utf8").replace(/^\uFEFF/, ""); } catch (e) { mal("No pude leer " + f + ": " + e.message); }
};
const json = (t, que) => { try { return JSON.parse(t); } catch (e) { mal(que + " no es JSON válido: " + e.message); } };
const num = (v, nombre, { min = -Infinity, max = Infinity, entero = false } = {}) => {
  if (v === undefined) return undefined;
  const x = Number(v);
  if (!Number.isFinite(x) || (entero && !Number.isInteger(x)) || x < min || x > max) mal(`--${nombre} inválido: “${v}”.`);
  return x;
};
let a; try { const T = { type: "string" }, B = { type: "boolean" }; a = parseArgs({ allowPositionals: true, options: { hondo: T, tipo: T, nombre: T, texto: T, campos: T, max: T, escala: T, formato: T, dir: T, sin: T, titulo: T, detalle: T, datos: T, en: T, regex: B, ocultas: B, decision: B, archivo: T, espera: T, help: { type: "boolean", short: "h" } } }); } catch (e) { mal(e.message); }
const [c, ...r] = a.positionals, o = a.values, lista = (s) => (s ? s.split(",").map((x) => x.trim()).filter(Boolean) : undefined);
if (!c || o.help) sale(AYUDA);
else if (c === "servidor") { const { sirve } = await import("../src/servidor.js"); sirve().catch((e) => { process.stderr.write(e.message + "\n"); process.exit(1); }); }
else if (c === "mcp") (await import("../src/mcp.js")).mcp();
else if (c === "instalar") sale((await import("../src/instalar.js")).instala());
else if (c === "doctor") { const d = await (await import("../src/instalar.js")).doctor(); sale(d.texto, d.ok ? 0 : 1); }
else {
  const C = await import("../src/cliente.js");
  const op = { archivo: o.archivo, espera: o.espera !== undefined ? num(o.espera, "espera", { min: 0, max: 3600 }) : 100 }, ids = r.length ? r : undefined;
  const HACE = {
    estado: () => C.estado(), resumen: () => C.orden("resumen", {}, op),
    tokens: () => C.orden("tokens", { formato: o.formato || "json" }, op),
    leer: () => C.orden("leer", { id: ids, hondo: num(o.hondo, "hondo", { min: 0, max: 100, entero: true }), tipo: lista(o.tipo), nombre: o.nombre, texto: o.texto, campos: lista(o.campos), max: num(o.max, "max", { min: 1, max: 5000, entero: true }), ...(o.ocultas && { ocultas: true }) }, op),
    foto: () => C.orden("foto", { id: ids, escala: num(o.escala, "escala", { min: 0.01, max: 100 }), formato: o.formato }, op),
    revisar: () => C.orden("revisar", { id: r[0], sin: lista(o.sin), max: num(o.max, "max", { min: 1, max: 5000, entero: true }) }, op),
    ver: () => (ids ? C.orden("ver", { id: ids }, op) : mal("Falta el id.")),
    cambios: () => { const j = json(lee(r[0]), "El archivo de cambios"); if (!j || typeof j !== "object") mal("El archivo de cambios tiene que ser una lista o un objeto JSON."); const d = Array.isArray(j) ? { cambios: j } : j; return C.orden("cambios", { ...d, titulo: o.titulo || d.titulo, detalle: o.detalle || d.detalle }, op); },
    codigo: () => { const s = lee(r[0]), cab = (k) => { const m = new RegExp("^//\\s*" + k + ":\\s*(.+)$", "mi").exec(s); return m && m[1].trim(); }; return C.orden("codigo", { codigo: s, titulo: o.titulo || cab("titulo"), detalle: o.detalle || cab("detalle"), datos: o.datos ? json(o.datos[0] === "@" ? lee(o.datos.slice(1)) : o.datos, "--datos") : undefined }, op); },
    masivo: () => (r.length === 3 ? C.orden("masivo", { que: r[0], de: r[1], a: r[2], en: o.en, regex: o.regex, ...(o.ocultas && { ocultas: true }), titulo: o.titulo }, op) : mal("Se usa: figu masivo texto|color|nombre <de> <a>")),
    espera: () => (r[0] ? C.espera(r[0], op.espera, !!o.decision) : mal("Falta el número de orden.")),
  };
  if (!Object.hasOwn(HACE, c)) mal("No conozco “" + c + "”.");
  let x; try { x = await HACE[c](); } catch (e) { x = C.falla("PUENTE", e.message); }
  if (x.resultado && x.resultado.fotos) {
    try {
      const d = resolve(o.dir || "."); mkdirSync(d, { recursive: true });
      x.resultado.fotos = x.resultado.fotos.map(({ base64, ...f }) => {
        const ext = String(f.formato || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
        const v = join(d, String(f.id || "capa").replace(/[^\w]+/g, "-") + "." + ext);
        writeFileSync(v, Buffer.from(base64, "base64"));
        return { ...f, guardada: v };
      });
    } catch (e) { x = C.falla("ARCHIVO_LOCAL", "No pude guardar la foto: " + e.message); }
  }
  sale(JSON.stringify(x, null, process.stdout.isTTY ? 2 : 0), x.ok !== false ? 0 : x.pendiente ? 3 : x.error && x.error.codigo === "SIN_PLUGIN" ? 4 : 1);
}
