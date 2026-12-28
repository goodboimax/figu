#!/usr/bin/env node
// Linter y verificador estático sin dependencias externas.
import { readdirSync, readFileSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const errores = [];
const falla = (archivo, msg) => errores.push(`${relative(RAIZ, archivo)}: ${msg}`);

function listaJS(dir) {
  const res = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "node_modules") continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) res.push(...listaJS(p));
    else if (e.name.endsWith(".js")) res.push(p);
  }
  return res;
}

// 1. Verificar sincronización plugin/src/*.js -> plugin/code.js
try {
  execFileSync(process.execPath, [join(RAIZ, "scripts", "arma-plugin.js"), "--check"], { stdio: "pipe" });
} catch (e) {
  falla(join(RAIZ, "plugin", "code.js"), (e.stderr || e.stdout || e.message).toString().trim());
}

// 2. Revisión de sintaxis en todos los .js ejecutables por Node (bin, src, scripts, pruebas, plugin/code.js)
const archivos = [
  ...listaJS(join(RAIZ, "bin")),
  ...listaJS(join(RAIZ, "src")),
  ...listaJS(join(RAIZ, "scripts")),
  ...listaJS(join(RAIZ, "pruebas")),
  join(RAIZ, "plugin", "code.js"),
];
for (const f of archivos) {
  try { execFileSync(process.execPath, ["--check", f], { stdio: "pipe" }); }
  catch (e) { falla(f, "error de sintaxis: " + (e.stderr || e.message).toString().trim()); }
}

// 3. Revisión de sintaxis del <script> embebido en plugin/ui.html
const uiPath = join(RAIZ, "plugin", "ui.html");
const uiHtml = readFileSync(uiPath, "utf8");
const mScript = /<script>([\s\S]*?)<\/script>/.exec(uiHtml);
if (!mScript) falla(uiPath, "no se encontró bloque <script>");
else {
  try { new Function(mScript[1]); }
  catch (e) { falla(uiPath, "error de sintaxis en <script>: " + e.message); }
}

// 4. Reglas de higiene en código fuente
const fuentes = [
  ...listaJS(join(RAIZ, "bin")),
  ...listaJS(join(RAIZ, "src")),
  ...listaJS(join(RAIZ, "plugin", "src")),
  ...listaJS(join(RAIZ, "scripts")),
  uiPath,
];
for (const f of fuentes) {
  const txt = readFileSync(f, "utf8");
  const rel = relative(RAIZ, f).replace(/\\/g, "/");
  if (/^(<{7}|={7}|>{7})/m.test(txt)) falla(f, "marcador de conflicto git encontrado");
  if (rel === "scripts/lint.js") continue;
  if (/\bdebugger\b/.test(txt)) falla(f, "sentencia debugger encontrada");
  if (/(\/home\/[a-z0-9_-]+\/|\/Users\/[a-z0-9_-]+\/)/i.test(txt)) falla(f, "ruta personal hardcodeada");
  if (rel.startsWith("plugin/src/") && /\bsetTimeout\s*\(/.test(txt)) falla(f, "no usar setTimeout en plugin/src/ (usa respira())");
  if (rel.startsWith("src/") && /\bconsole\.log\s*\(/.test(txt)) falla(f, "evitar console.log en src/ (usa anota() o stderr)");
}

// 5. Validar JSONs clave
for (const j of ["package.json", "plugin/manifest.json"]) {
  const p = join(RAIZ, j);
  try { JSON.parse(readFileSync(p, "utf8")); }
  catch (e) { falla(p, "JSON inválido: " + e.message); }
}

if (errores.length) {
  console.error("Lint falló:\n" + errores.map((e) => "  ✗ " + e).join("\n"));
  process.exit(1);
}
console.log(`Lint OK: ${archivos.length} archivos JS + ui.html + manifest + sincronización plugin/src.`);
