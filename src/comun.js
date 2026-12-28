import { homedir } from "node:os"; import { join, dirname } from "node:path"; import { fileURLToPath } from "node:url";
import { readFileSync, writeFileSync, mkdirSync, chmodSync, statSync } from "node:fs"; import { createRequire } from "node:module";
export const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
export const VERSION = JSON.parse(readFileSync(join(RAIZ, "package.json"), "utf8")).version;
export const PUERTO = Number(process.env.FIGU_PUERTO) || 38473; // el mismo de plugin/manifest.json y plugin/ui.html; la variable es solo para las pruebas
export const CASA = process.env.FIGU_CASA || homedir();
export const DATOS = join(CASA, ".figma-mcp-universal"), PLUGIN = join(CASA, "FigmaMCPUniversal"); // carpeta a la vista: en Mac no se puede elegir una oculta
let guardada = null, firmaClave = "";
function generaClave() { return createRequire(import.meta.url)("node:crypto").randomBytes(24).toString("hex"); }
export function clave() {
  const f = join(DATOS, "clave");
  try {
    const s = statSync(f), sig = s.mtimeMs + ":" + s.size;
    if (guardada && firmaClave === sig) return guardada;
    const v = readFileSync(f, "utf8").trim();
    if (v.length >= 32) { try { chmodSync(f, 0o600); } catch {} firmaClave = sig; return (guardada = v); }
  } catch (e) { if (e.code !== "ENOENT") throw e; }
  mkdirSync(DATOS, { recursive: true, mode: 0o700 });
  try { chmodSync(DATOS, 0o700); } catch {}
  const nueva = generaClave();
  try { writeFileSync(f, nueva, { mode: 0o600, flag: "wx" }); } catch (e) {
    if (e.code !== "EEXIST") throw e;
    const v = readFileSync(f, "utf8").trim();
    if (v.length < 32) writeFileSync(f, nueva, { mode: 0o600 });
  }
  try { chmodSync(f, 0o600); } catch {}
  const s = statSync(f); firmaClave = s.mtimeMs + ":" + s.size;
  return (guardada = readFileSync(f, "utf8").trim());
}
// Sello rápido sin importar node:crypto (FNV-1a doble de 64 bits). Solo detecta cambios locales en el disco.
function fnv64(bufs) {
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (const buf of bufs) for (let i = 0; i < buf.length; i++) {
    const x = buf[i];
    a = Math.imul(a ^ x, 0x01000193) >>> 0;
    b = Math.imul(b ^ (x + (i & 255)), 0x85ebca6b) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}
const sellos = new Map();
function sello(clave_, archivos) {
  const fs = archivos.map((f) => join(RAIZ, f)), firma = fs.map((f) => { const s = statSync(f); return s.mtimeMs + ":" + s.size; }).join(), v = sellos.get(clave_);
  if (v && v.firma === firma) return v.x;
  const x = fnv64(fs.map((f) => readFileSync(f)));
  sellos.set(clave_, { firma, x }); return x;
}
export const huella = () => sello("src", ["package.json", "src/servidor.js", "src/ws.js", "src/comun.js"]).slice(0, 12); // se lee cada vez: un MCP abierto sobrevive a una actualización
// La versión del plugin lleva un sello de su código, para saber si el que está abierto es el último.
export const VERSION_PLUGIN = () => VERSION + "-" + sello("plugin", ["plugin/code.js", "plugin/ui.html", "plugin/manifest.json"]).slice(0, 7);
export const codigoPlugin = () => readFileSync(join(RAIZ, "plugin", "code.js"), "utf8").replace(/const VERSION = "[^"]*"/, `const VERSION = "${VERSION_PLUGIN()}"`);
