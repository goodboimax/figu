// ---------- programas: no se sabe de antemano qué tocan ----------
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const PARAMS = ["figma", "datos", "ayuda", "console"];
function compila(codigo) {
  try { return Object.assign(new AsyncFunction(...PARAMS, codigo), { desfase: 2 }); } // AsyncFunction agrega dos líneas antes del programa: visto en Figma real
  catch (e) { if (e instanceof SyntaxError) throw new Falla("CODIGO_MALO", "El programa no compila: " + e.message); }
  try { return Object.assign((0, eval)("(async function(" + PARAMS.join(",") + "){" + codigo + "\n})"), { desfase: 0 }); } // algunas versiones de Figma no dejan usar AsyncFunction
  catch (e) { throw new Falla("CODIGO_MALO", "El programa no compila: " + e.message); }
}
const PISTAS = [[/\.remove\s*\(/, "Borra capas"], [/\.detachInstance\s*\(/, "Suelta instancias de su componente"], [/setPluginData|setSharedPluginData/, "Guarda datos dentro del archivo"], [/createVariable|\.addMode\s*\(|setValueForMode/, "Crea o cambia variables"], [/loadAllPagesAsync|figma\.root\.children/, "Puede tocar otras páginas"], [/teamLibrary|importComponent/, "Usa bibliotecas del equipo"]];
const pistas = (c) => PISTAS.filter((p) => p[0].test(c)).map((p) => p[1]);
const ESCONDIDO = /createVariable|setValueForMode|(add|rename|remove)Mode|create(Paint|Text|Effect|Grid)Style|getLocal(Paint|Text|Effect|Grid)Styles|getStyleById|getMainComponentAsync|mainComponent|getInstancesAsync|setCurrentPageAsync|loadAllPagesAsync|root\.children|createPage|set(Shared)?PluginData|\bvariables\b/; // cambios que los avisos de la página no muestran
// Un programa recibe figma sin lo que maneja el plugin. Evita accidentes; no es una barrera contra código malicioso.
const TAPADO = { ui: undefined, showUI: () => {}, closePlugin: () => {}, commitUndo: () => {}, triggerUndo: () => { throw new Error("Deshacer lo maneja el plugin."); } };
const RIESGO_ESCONDIDO = new Set(["variables", "createPaintStyle", "createTextStyle", "createEffectStyle", "createGridStyle", "getLocalPaintStylesAsync", "getLocalTextStylesAsync", "getLocalEffectStylesAsync", "getLocalGridStylesAsync", "getStyleByIdAsync", "getStyleById", "setCurrentPageAsync", "loadAllPagesAsync", "createPage", "root"]);
const paginaDe = (n) => { let p = n; while (p && p.type !== "PAGE") p = p.parent; return p && p.type === "PAGE" ? p : null; };
const revisaPagina = (t, n) => { const p = paginaDe(n); if (p && !paginas.has(p.id)) t.escondido = true; return n; };
function creaFigmaDePrograma(t) {
  return new Proxy({}, {
    get: (_, k) => {
      if (k in TAPADO) return TAPADO[k];
      if (RIESGO_ESCONDIDO.has(k)) t.escondido = true;
      if (k === "getNodeByIdAsync") return async (id) => revisaPagina(t, await figma.getNodeByIdAsync(id));
      if (k === "getNodeById") return (id) => revisaPagina(t, figma.getNodeById(id));
      return typeof figma[k] === "function" ? figma[k].bind(figma) : figma[k];
    },
    set: (_, k, v) => { if (k in TAPADO) return true; figma[k] = v; return true; },
    has: (_, k) => k in figma,
  });
}

// ---------- vigilar el archivo ----------
// Mientras corre una orden, los avisos son de ella. Fuera de eso, son ediciones de la persona: desde ahí ya no se ofrece deshacer.
let observa = null, ultimoAviso = 0; const paginas = new Set();
function marcaEdicionHumana() {
  let toco = false;
  for (const t of tarjetas) if (t.puedeDeshacer) { t.puedeDeshacer = undefined; toco = true; }
  if (porConfirmar && !porConfirmar.trabada) { porConfirmar.trabada = true; porConfirmar.nota = "Editaste el archivo después de ejecutarlo. Descartar borraría también eso, así que ya no se puede: consérvalo, o deshaz a mano con Ctrl+Z."; toco = true; }
  if (toco) panel();
}
function alCambiar(e) {
  const propios = e.nodeChanges.filter((c) => c.origin !== "REMOTE"); if (!propios.length) return; // lo de otras personas no entra en nuestro deshacer
  ultimoAviso = Date.now();
  if (observa) {
    let foco = null;
    for (const c of propios) {
      const id = c.id || c.node.id;
      (c.type === "CREATE" ? observa.creadas : c.type === "DELETE" ? observa.borradas : observa.cambiadas).add(id);
      if (seguir && c.type !== "DELETE" && c.node && !c.node.removed) foco = c.node;
    }
    if (foco) enfocaVivo([foco]);
    return;
  }
  marcaEdicionHumana();
}
function alCambiarEstilo(e) {
  if (e && Array.isArray(e.styleChanges) && !e.styleChanges.some((c) => c.origin !== "REMOTE")) return;
  ultimoAviso = Date.now();
  if (observa) { observa.estilos = true; return; }
  marcaEdicionHumana();
}
function vigila() { const p = figma.currentPage; if (!paginas.has(p.id)) { paginas.add(p.id); p.on("nodechange", alCambiar); } }
const cuantos = () => ({ creadas: observa.creadas.size, borradas: observa.borradas.size, cambiadas: [...observa.cambiadas].filter((x) => !observa.creadas.has(x)).length });
// Espera al menos 2 vueltas (incluso si la 1ª pausa costó >250 ms) para drenar nodechange atrasados antes de soltar observa.
async function asienta() { const t0 = Date.now(); let n = 0; do { await respira(25); n++; } while (n < 2 || Date.now() - t0 < 250 || (Date.now() - ultimoAviso < 200 && Date.now() - t0 < 3000)); }
function empieza() { figma.commitUndo(); observa = { creadas: new Set(), borradas: new Set(), cambiadas: new Set() }; }
async function deshaz(t) { const mio = !observa; if (mio) observa = { creadas: new Set(), borradas: new Set(), cambiadas: new Set() }; try { figma.triggerUndo(); await asienta(); } finally { if (mio) observa = null; } return volvioTodo(t); } // si observa quedara puesto, dejaríamos de notar las ediciones de la persona

const limpio = (v, h = 0) => { // lo que devuelve un programa, sin capas ni ciclos
  if (v === undefined || v === null || typeof v === "string" || typeof v === "boolean") return v === undefined ? null : v;
  if (typeof v === "number") return Number.isFinite(v) ? v : String(v);
  if (typeof v === "symbol" || typeof v === "function" || typeof v === "bigint") return String(v);
  if (h > 8) return "…";
  if (Array.isArray(v)) return v.map((x) => limpio(x, h + 1));
  if (typeof v.id === "string" && typeof v.type === "string" && "parent" in v) return { id: v.id, tipo: v.type, nombre: v.name };
  if (v instanceof Map) return limpio([...v], h + 1); if (v instanceof Set) return limpio([...v], h + 1);
  const o = {}; for (const k of Object.keys(v)) o[k] = limpio(v[k], h + 1); return o;
};
async function corre(t, registro) {
  const di = (nivel) => (...a) => { if (registro.length < 200) registro.push((nivel ? nivel + ": " : "") + a.map((x) => (typeof x === "string" ? x : JSON.stringify(limpio(x)))).join(" ")); };
  if (!nombreVar.size) await cargaVariables();
  const cede = respirador(300, 2500, 5);
  const sigue = () => { if (t.cancelado) throw new Falla("CANCELADO", "La persona lo canceló"); };
  const ayuda = {
    nodo: async (id, c) => revisaPagina(t, await nodo(id, c)), letras, color, pinturas, respira: () => cede(sigue),
    pon: async (n, campos) => { for (const k of Object.keys(campos)) { if (!CAMPOS[k]) throw new Error("No conozco el campo " + k); await CAMPOS[k].pone(n, campos[k]); } return n; },
    svg: (texto, padre, x, y) => { const n = figma.createNodeFromSvg(texto); if (padre) padre.appendChild(n); if (x !== undefined) n.x = x; if (y !== undefined) n.y = y; return n; },
    pide: (ok, texto) => { if (!ok) throw new Falla("NO_CALZA", texto || "No se cumple una condición previa."); },
    avance: (v, texto) => { sigue(); manda({ tipo: "avance", id: t.id, v, texto: String(texto || "") }); },
  };
  saltosNo++; ajustaSalto();
  try {
    return limpio(await t.fn(creaFigmaDePrograma(t), t.datos, ayuda, { log: di(""), info: di(""), warn: di("aviso"), error: di("error") }));
  } finally {
    saltosNo--; ajustaSalto();
  }
}
