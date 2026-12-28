#!/usr/bin/env node
// Ensambla plugin/src/*.js en un único plugin/code.js (requisito de Figma QuickJS) sin dependencias externas.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(RAIZ, "plugin", "src");
const DEST = join(RAIZ, "plugin", "code.js");

const archivos = readdirSync(SRC).filter((f) => f.endsWith(".js")).sort();
if (!archivos.length) { console.error("No hay módulos en plugin/src/"); process.exit(1); }

const banner = "// Archivo generado por scripts/arma-plugin.js desde plugin/src/*.js — edita los módulos en plugin/src/ y corre `npm run build:plugin`.\n";
const salida = banner + archivos.map((f) => {
  const cuerpo = readFileSync(join(SRC, f), "utf8").replace(/\r\n/g, "\n").trimEnd();
  return `\n// === ${f} ===\n${cuerpo}\n`;
}).join("");

if (process.argv.includes("--check")) {
  const actual = readFileSync(DEST, "utf8").replace(/\r\n/g, "\n");
  if (actual !== salida) {
    console.error("plugin/code.js está desactualizado respecto a plugin/src/*.js. Corre `npm run build:plugin`.");
    process.exit(1);
  }
  console.log(`OK: plugin/code.js sincronizado (${archivos.length} módulos).`);
} else {
  writeFileSync(DEST, salida, "utf8");
  console.log(`Generado plugin/code.js (${archivos.length} módulos, ${salida.split("\n").length} líneas).`);
}
