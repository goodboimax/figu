import { mkdirSync, readFileSync, writeFileSync, existsSync, symlinkSync, lstatSync, unlinkSync, chmodSync, statSync } from "node:fs"; import { join, delimiter } from "node:path";
import { clave, CASA, DATOS, RAIZ, PLUGIN, VERSION, PUERTO, codigoPlugin } from "./comun.js"; import { salud, estado } from "./cliente.js";
const SKILL = "figma-universal", pone = (f, t, mode) => { mkdirSync(join(f, ".."), { recursive: true }); writeFileSync(f, t, { mode }); if (mode) try { chmodSync(f, mode); } catch {} };
const skills = () => [join(CASA, ".agents", "skills", SKILL, "SKILL.md"), join(CASA, ".claude", "skills", SKILL, "SKILL.md")]; // OpenCode y Antigravity leen la primera; Claude Code, la segunda
const enRuta = () => (process.env.PATH || "").split(delimiter).map((d) => d.trim().replace(/^"|"$/g, "")).some((d) => d && ["figu", "figu.cmd", "figu.ps1"].some((n) => { try { return statSync(join(d, n)).isFile(); } catch { return false; } }));
export function instala() {
  const k = clave(), hecho = [];
  pone(join(PLUGIN, "manifest.json"), readFileSync(join(RAIZ, "plugin", "manifest.json"), "utf8")); pone(join(PLUGIN, "code.js"), codigoPlugin());
  pone(join(PLUGIN, "ui.html"), readFileSync(join(RAIZ, "plugin", "ui.html"), "utf8").replace("__CLAVE__", () => k), 0o600); hecho.push("Plugin en " + PLUGIN);
  const s = readFileSync(join(RAIZ, "skill", SKILL, "SKILL.md"), "utf8"); for (const f of skills()) pone(f, s); hecho.push("Skill para OpenCode, Antigravity y Claude Code");
  if (process.platform !== "win32") {
    const d = join(CASA, ".local", "bin"), l = join(d, "figu");
    if (!enRuta() || (existsSync(l) && lstatSync(l).isSymbolicLink())) {
      try { mkdirSync(d, { recursive: true }); try { if (lstatSync(l).isSymbolicLink()) unlinkSync(l); } catch {} symlinkSync(join(RAIZ, "bin", "figu.js"), l); chmodSync(join(RAIZ, "bin", "figu.js"), 0o755); hecho.push("Comando figu en " + d); } catch (e) { if (e.code !== "EEXIST") throw e; }
    }
  }
  const falta = enRuta() ? "" : process.platform === "win32"
    ? "\nTu terminal todavía no encuentra figu. Instala el comando con “npm install -g .” (o corre “node bin/figu.js”).\n"
    : `\nTu terminal todavía no encuentra figu. Agrega ${join(CASA, ".local", "bin")} al PATH y abre una terminal nueva.\n`;
  return `Listo, versión ${VERSION}.\n${hecho.map((x) => "  ✓ " + x).join("\n")}\n
Falta un paso, una sola vez, en la app de escritorio de Figma:
  1. Abre cualquier archivo.
  2. Menú → Plugins → Development → Import plugin from manifest…
  3. Elige ${join(PLUGIN, "manifest.json")}
  4. Ábrelo en Plugins → Development → Figma MCP Universal.
Después corre: figu doctor\n${falta}`;
}
export async function doctor() {
  const l = []; let todoBien = true;
  const mira = (ok, bien, mal) => { if (!ok) todoBien = false; l.push((ok ? "  ✓ " : "  ✗ ") + (ok ? bien : mal)); return ok; };
  mira(Number(process.versions.node.split(".")[0]) >= 20, "Node " + process.versions.node, "Node " + process.versions.node + " es muy antiguo. Instala la versión 20 o una más nueva.");
  const lee = (f) => { try { return readFileSync(f, "utf8"); } catch { return null; } };
  const k = lee(join(DATOS, "clave"))?.trim();
  const igual = !!k && lee(join(PLUGIN, "manifest.json")) === lee(join(RAIZ, "plugin", "manifest.json")) && lee(join(PLUGIN, "code.js")) === codigoPlugin() && lee(join(PLUGIN, "ui.html")) === lee(join(RAIZ, "plugin", "ui.html")).replace("__CLAVE__", () => k);
  mira(igual, "Plugin copiado en " + PLUGIN, "El plugin copiado falta o está atrasado. Corre: figu instalar");
  mira(skills().every((f) => lee(f) === lee(join(RAIZ, "skill", SKILL, "SKILL.md"))), "Skill instalada", "La skill falta o está atrasada. Corre: figu instalar");
  mira(enRuta(), "El comando figu está disponible", process.platform === "win32" ? "Tu terminal no encuentra figu. Corre: npm install -g ." : "Tu terminal no encuentra figu. Agrega " + join(CASA, ".local", "bin") + " al PATH.");
  const s = await salud(); if (s && s.ajeno) { mira(false, "", "Otro programa usa el puerto " + PUERTO + "."); return { ok: false, texto: l.join("\n") + "\n" }; }
  const e = await estado();
  if (!mira(e.ok, "Puente encendido en este computador", (e.error && e.error.texto) || "El puente no responde.")) return { ok: false, texto: l.join("\n") + "\n" };
  let c = (e.conectados || []);
  for (let i = 0; i < 6 && !c.length; i++) { await new Promise((r) => setTimeout(r, 400)); const x = await estado(); if (!x.ok) break; c = x.conectados || []; }
  if (mira(c.length > 0, "Figma conectado: " + c.map((x) => x.archivo).join(", "), "Figma no está conectado. Abre el plugin: Plugins → Development → Figma MCP Universal.")) mira(c.every((x) => x.alDia), "El plugin abierto está al día", "El plugin abierto es de una versión anterior. Ciérralo y ábrelo de nuevo.");
  return { ok: todoBien, texto: l.join("\n") + "\n" };
}
