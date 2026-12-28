// Figma MCP Universal: lo que corre dentro de Figma.
// Recibe órdenes por la ventana (ui.html). Leer es libre; todo lo que escribe pasa por una tarjeta que aprieta la persona.
const VERSION = "0.1.0";
const MAX_NODOS = 400, MAX_TEXTO = 400, MAX_LISTA = 60, MAX_TARJETAS = 12;

let directo = false; // solo la persona lo cambia, y dura hasta cerrar el plugin
let seguir = false; // spotlight en vivo: sigue con la cámara lo que la IA construye
let ocupado = null; // título de lo que está corriendo
const tarjetas = [];
let porConfirmar = null; // tarjeta de código ya ejecutada que espera Conservar o Descartar

class Falla extends Error { constructor(codigo, texto, extra) { super(texto); this.codigo = codigo; this.extra = extra; } }
const manda = (m) => figma.ui.postMessage(m);

let ultFoco = 0, ultMarcoFoco = "";
function marcoRaiz(n) {
  let q = n;
  while (q && q.parent && q.parent.type !== "PAGE" && q.parent.type !== "SECTION" && q.parent.type !== "DOCUMENT") q = q.parent;
  return q && !q.removed && q.type !== "PAGE" && q.type !== "DOCUMENT" ? q : null;
}
function enfocaVivo(lista, forzar = false) {
  if (!seguir && !forzar) return;
  const ahora = Date.now();
  if (!forzar && ahora - ultFoco < 900) return;
  const vivos = lista.filter((n) => n && !n.removed && n.type !== "PAGE" && n.type !== "DOCUMENT");
  if (!vivos.length) return;
  if (!forzar) {
    const m = marcoRaiz(vivos[0]) || vivos[0];
    if (m.id === ultMarcoFoco) return;
    ultMarcoFoco = m.id;
    ultFoco = ahora;
    try { figma.viewport.scrollAndZoomIntoView([m]); } catch (_) {}
    return;
  }
  ultFoco = ahora;
  try { figma.viewport.scrollAndZoomIntoView(vivos); } catch (_) {}
}
function marcoPrincipal(lista) {
  const cuenta = new Map();
  for (const n of lista) {
    const r = marcoRaiz(n);
    if (r) cuenta.set(r, (cuenta.get(r) || 0) + 1);
  }
  let mejor = null, max = 0;
  for (const [r, c] of cuenta) if (c > max) { mejor = r; max = c; }
  return mejor;
}
async function capturaVisual(n) {
  if (!n || n.removed || !("exportAsync" in n)) return null;
  try {
    const bytes = await n.exportAsync({ format: "PNG", constraint: { type: "WIDTH", value: 520 } });
    return { id: n.id, nombre: corta(n.name, 48), src: "data:image/png;base64," + figma.base64Encode(bytes) };
  } catch (_) { return null; }
}
async function listaTocadas(ids) {
  const res = [], vistos = new Set();
  for (const id of ids) {
    if (!id || vistos.has(id) || res.length >= 40) continue;
    vistos.add(id);
    const n = await figma.getNodeByIdAsync(id);
    if (n && !n.removed && n.type !== "PAGE" && n.type !== "DOCUMENT") res.push({ id: n.id, nombre: corta(n.name, 48) });
  }
  return res;
}

// Cede el turno con un mensaje de ida y vuelta. Sin ms contesta al tiro (un timer se congela en segundo plano; idea de figwright, MIT).
const cedidos = new Map(); let nCede = 0;
const respira = (ms) => new Promise((ok) => { const n = ++nCede; cedidos.set(n, ok); manda(ms ? { tipo: "cede", n, ms } : { tipo: "cede", n }); });
// Cada tarea tiene su propio reloj de pausas (sin interferir con lecturas concurrentes) y suaviza picos de autosave/GC.
function respirador(base = 250, tope = 2500, mult = 5) {
  let ult = Date.now(), pausa = base, costo = 0;
  return async (sigue) => {
    if (sigue) sigue();
    if (Date.now() - ult < pausa) return;
    const a = Date.now(); await respira(); ult = Date.now();
    const dt = Math.min(ult - a, 1200);
    costo = costo ? costo * 0.6 + dt * 0.4 : dt;
    pausa = Math.min(tope, Math.max(base, Math.round(costo * mult)));
    if (sigue) sigue();
  };
}
let saltosSi = 0, saltosNo = 0;
const ajustaSalto = () => { figma.skipInvisibleInstanceChildren = saltosSi > 0 && saltosNo === 0; };
async function conSalto(ocultas, fn) {
  if (ocultas) saltosNo++; else saltosSi++;
  ajustaSalto();
  try { return await fn(); } finally { if (ocultas) saltosNo--; else saltosSi--; ajustaSalto(); }
}
