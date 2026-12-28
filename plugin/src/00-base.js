// Figma MCP Universal: lo que corre dentro de Figma.
// Recibe órdenes por la ventana (ui.html). Leer es libre; todo lo que escribe pasa por una tarjeta que aprieta la persona.
const VERSION = "0.1.0";
const MAX_NODOS = 400, MAX_TEXTO = 400, MAX_LISTA = 60, MAX_TARJETAS = 12;

let directo = false; // solo la persona lo cambia, y dura hasta cerrar el plugin
let ocupado = null; // título de lo que está corriendo
const tarjetas = [];
let porConfirmar = null; // tarjeta de código ya ejecutada que espera Conservar o Descartar

class Falla extends Error { constructor(codigo, texto, extra) { super(texto); this.codigo = codigo; this.extra = extra; } }
const manda = (m) => figma.ui.postMessage(m);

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
