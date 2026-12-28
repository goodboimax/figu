// Un Figma de mentira y estricto, lo justo para probar code.js: capas, letras, variables, avisos de cambio y deshacer.
import { readFileSync } from "node:fs"; import { join, dirname } from "node:path"; import { fileURLToPath } from "node:url";
const CODIGO = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "plugin", "code.js"), "utf8");
export const rgb = (h) => ({ r: parseInt(h.slice(1, 3), 16) / 255, g: parseInt(h.slice(3, 5), 16) / 255, b: parseInt(h.slice(5, 7), 16) / 255 });
export const solido = (h, opacity = 1) => [{ type: "SOLID", color: rgb(h), opacity, visible: true }];
export function simula({ sinAsyncFunction, sinDeshacer } = {}) {
  let datos = {};
  let id = 1; const todos = new Map(), letras = new Set(), mixed = Symbol("mixed"), oyentes = new Set(); let avisos = [], historia = [], falla = null;
  const no = (t) => { throw new Error(t); };
  const cambio = (type, n, properties) => { if (!avisos.length) setTimeout(() => { const l = avisos; avisos = []; for (const f of oyentes) f({ nodeChanges: l }); }, 15); avisos.push({ type, node: n, properties, origin: "LOCAL" }); };
  const CON = ["PAGE", "FRAME", "COMPONENT", "INSTANCE", "GROUP", "SECTION"], FORMA = ["FRAME", "COMPONENT", "INSTANCE", "RECTANGLE", "ELLIPSE", "TEXT", "VECTOR", "SECTION"];
  const PROPS = ["name", "x", "y", "visible", "locked", "opacity", "strokeWeight", "cornerRadius", "itemSpacing", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "layoutMode", "clipsContent", "textAutoResize"];
  class N {
    constructor(type, name, w = 100, h = 100) { this.id = type === "PAGE" ? "0:1" : "1:" + id++; this.type = type; this.removed = false; this.parent = null; this._ = { name, x: 0, y: 0, w, h, visible: true, locked: false, opacity: 1, hijos: [] };
      if (type !== "PAGE" && FORMA.includes(type)) { Object.assign(this._, { fills: [], strokes: [], strokeWeight: 1 }); this.blendMode = "PASS_THROUGH"; this.fillStyleId = ""; this.strokeStyleId = ""; }
      if (["FRAME", "COMPONENT", "INSTANCE", "RECTANGLE"].includes(type)) this._.cornerRadius = 0;
      if (["FRAME", "COMPONENT", "INSTANCE"].includes(type)) { Object.assign(this._, { layoutMode: "NONE", itemSpacing: 0, paddingTop: 0, paddingRight: 0, paddingBottom: 0, paddingLeft: 0, clipsContent: true }); this.reactions = []; }
      if (type === "TEXT") Object.assign(this._, { characters: "", fontName: { family: "Inter", style: "Regular" }, fontSize: 12, textAutoResize: "WIDTH_AND_HEIGHT" });
      for (const k of PROPS) if (k in this._) Object.defineProperty(this, k, { enumerable: true, get: () => this._[k], set: (v) => { this.toca(k); if (["x", "y"].includes(k) && this.parent && this.parent._.layoutMode && this.parent._.layoutMode !== "NONE") return; if (["x", "y", "opacity", "strokeWeight", "cornerRadius"].includes(k) && !(typeof v === "number" && Number.isFinite(v))) no("in set_" + k + ": Expected number"); this._[k] = v; } });
      if ("fills" in this._) for (const k of ["fills", "strokes"]) Object.defineProperty(this, k, { get: () => this._[k], set: (v) => { this.toca(k); if (!Array.isArray(v)) no("pinturas inválidas"); this._[k] = Object.freeze(v.map((p) => Object.freeze({ visible: true, opacity: 1, ...p }))); } });
      if (CON.includes(type)) { Object.defineProperty(this, "children", { get: () => Object.freeze([...this._.hijos]) }); this.appendChild = (n) => this.insertChild(this._.hijos.length - (n.parent === this ? 1 : 0), n); this.insertChild = (i, n) => { this.toca("children"); if (n.removed) no("nodo borrado"); if (this.type === "INSTANCE" || this.enInstancia) no("Cannot move node. New parent is an instance"); let q = this; while (q) { if (q === n) no("ciclo"); q = q.parent; } n.saca(); this._.hijos.splice(i, 0, n); n.parent = this; cambio("PROPERTY_CHANGE", n, ["parent"]); }; }
      if (type !== "PAGE" && type !== "SECTION" && type !== "GROUP") { this.resize = (w, h) => { this.toca("resize"); if (!(w >= 0.01 && h >= 0.01)) no("tamaño inválido"); this._.w = w; this._.h = h; }; }
      if (type === "TEXT") { for (const k of ["characters", "fontSize", "fontName"]) Object.defineProperty(this, k, { get: () => this._[k], set: (v) => { this.toca(k); const f = this._.fontName; if (f !== mixed && !letras.has(f.family + "/" + f.style)) no("Cannot write to node with unloaded font \"" + f.family + " " + f.style + "\""); this._[k] = v; } }); this.getRangeAllFontNames = () => (this._.fontName === mixed ? [{ family: "Inter", style: "Regular" }, { family: "Inter", style: "Bold" }] : [this._.fontName]); this.getStyledTextSegments = () => [{ characters: this._.characters, fontSize: this._.fontSize, fontWeight: { Bold: 700, Regular: 400 }[this._.fontName.style] || 400, fills: this._.fills }]; }
      if (type === "PAGE") { this.selection = []; this.loadAsync = async () => {}; this.on = (e, f) => oyentes.add(f); this.off = (e, f) => oyentes.delete(f); } else this.exportAsync = async (o) => new TextEncoder().encode(o.format + " " + this.name + " " + (o.constraint ? o.constraint.value : ""));
      todos.set(this.id, this); }
    get width() { return this._.w; } get height() { return this._.h; }
    get enInstancia() { let q = this.parent; while (q) { if (q.type === "INSTANCE") return true; q = q.parent; } return false; }
    toca(k) { if (this.removed) no("The node with id \"" + this.id + "\" does not exist"); if (falla && falla(this, k)) no("falla de prueba"); cambio("PROPERTY_CHANGE", this, [k]); }
    saca() { if (this.parent) { this.parent._.hijos = this.parent._.hijos.filter((n) => n !== this); this.parent = null; } }
    get absoluteBoundingBox() { let x = 0, y = 0, q = this; while (q && q.type !== "PAGE") { x += q._.x; y += q._.y; q = q.parent; } return { x, y, width: this._.w, height: this._.h }; }
    get absoluteRenderBounds() { return this.render || this.absoluteBoundingBox; }
    findAll(f = () => true) { const o = [], w = (n) => n._.hijos.forEach((h) => { if (f(h)) o.push(h); w(h); }); w(this); return o; }
    findAllWithCriteria({ types }) { return this.findAll((n) => types.includes(n.type)); }
    remove() { this.toca("remove"); if (this.enInstancia) no("Removing this node is not allowed"); const w = (n) => { n.removed = true; n._.hijos.forEach(w); }; this.saca(); w(this); cambio("DELETE", this); }
    clone() { return nace(copia(this)); }
    createInstance() { if (this.type !== "COMPONENT") no("no es componente"); return nace(copia(this, "INSTANCE")); }
  }
  const copia = (n, tipo) => { const c = new N(tipo || n.type, n._.name, n._.w, n._.h); Object.assign(c._, n._, { hijos: [] }); c._.hijos = n._.hijos.map((h) => { const q = copia(h); q.parent = c; return q; }); return c; };
  const pagina = new N("PAGE", "Página 1"), nace = (n) => { pagina._.hijos.push(n); n.parent = pagina; cambio("CREATE", n); return n; };
  const guarda = () => Object.assign([...todos.values()].map((n) => [n, { ...n._, hijos: [...n._.hijos] }, n.parent, n.removed]), { datos: { ...datos } });
  const vuelve = (s) => { const hay = new Set(s.map((x) => x[0])); for (const n of todos.values()) if (!hay.has(n)) { n.removed = true; todos.delete(n.id); cambio("DELETE", n); } for (const [n, d, p, r] of s) { if (JSON.stringify({ ...n._, hijos: 0 }) !== JSON.stringify({ ...d, hijos: 0 }) || n.removed !== r) cambio("PROPERTY_CHANGE", n, []); n._ = { ...d, hijos: [...d.hijos] }; n.parent = p; n.removed = r; } };
  const firma = (s) => JSON.stringify(s.map(([n, d, p, r]) => [n.id, { ...d, hijos: d.hijos.map((h) => h.id) }, p && p.id, r]));
  const vars = [], cols = [], ventana = [], notas = [], oyentesFigma = new Map();
  const figma = {
    mixed, root: { name: "Archivo de prueba", children: [pagina], getPluginData: (k) => datos[k] || "", setPluginData: (k, v) => { datos = { ...datos, [k]: v }; } }, currentPage: pagina, viewport: { scrollAndZoomIntoView() {} }, showUI() {}, notify: (t) => notas.push(t), on(e, f) { if (!oyentesFigma.has(e)) oyentesFigma.set(e, new Set()); oyentesFigma.get(e).add(f); },
    ui: { postMessage: (m) => { m = structuredClone(m); if (m.tipo === "cede") return setImmediate(() => figma.ui.onmessage({ tipo: "cedido", n: m.n })); ventana.push(m); mundo.alMandar(m); } },
    getNodeById() { no("in getNodeById: Cannot call with documentAccess: dynamic-page. Use getNodeByIdAsync"); }, getNodeByIdAsync: async (i) => { const n = todos.get(i); return n && !n.removed ? n : null; },
    createFrame: () => { const n = nace(new N("FRAME", "Frame 1")); n._.fills = solido("#FFFFFF"); return n; }, createText: () => nace(new N("TEXT", "Text", 40, 15)), createRectangle: () => nace(new N("RECTANGLE", "Rectangle 1")), createEllipse: () => nace(new N("ELLIPSE", "Ellipse 1")), createSection: () => nace(new N("SECTION", "Section 1")),
    createNodeFromSvg: (t) => { const m = /<svg[^>]*width="(\d+)"[^>]*height="(\d+)"/.exec(t); if (!m) no("Failed to convert SVG"); const n = nace(new N("FRAME", "Frame", +m[1], +m[2])), v = new N("VECTOR", "Vector", +m[1], +m[2]); n._.hijos.push(v); v.parent = n; return n; },
    createComponentFromNode: (n) => { const c = nace(copia(n, "COMPONENT")); n.remove(); return c; },
    loadFontAsync: async (f) => { if (f.family === "NoExiste") no("The font \"NoExiste Regular\" could not be loaded"); letras.add(f.family + "/" + f.style); }, base64Encode: (b) => Buffer.from(b).toString("base64"),
    commitUndo() { const s = guarda(), f = firma(s), u = historia.at(-1); if (!u || u.f !== f) historia.push({ s, f }); }, triggerUndo() { if (sinDeshacer || !historia.length) return; const s = guarda(); if (firma(s) === historia.at(-1).f) historia.pop(); if (historia.length) vuelve(historia.at(-1).s); },
    getLocalPaintStylesAsync: async () => [], getLocalTextStylesAsync: async () => [], getLocalEffectStylesAsync: async () => [],
    variables: { getLocalVariablesAsync: async () => vars, getLocalVariableCollectionsAsync: async () => cols, setBoundVariableForPaint: (p, k, v) => ({ ...p, boundVariables: { color: { type: "VARIABLE_ALIAS", id: v.id } } }) },
  };
  const mundo = {
    figma, pagina, todos, ventana, notas, N, letras, alMandar() {}, rompe: (f) => { falla = f; },
    pon: (tipo, nombre, d = {}, padre = pagina) => { const n = new N(tipo, nombre, d.w, d.h); for (const k of Object.keys(d)) if (!["w", "h"].includes(k)) { if (k in n._) n._[k] = d[k]; else n[k] = d[k]; } padre._.hijos.push(n); n.parent = padre; return n; },
    variable: (name, h) => { if (!cols.length) cols.push({ id: "c1", name: "Colores", modes: [{ modeId: "m1", name: "Base" }], variableIds: [] }); const v = { id: "v" + (vars.length + 1), name, resolvedType: "COLOR", valuesByMode: { m1: { ...rgb(h), a: 1 } } }; vars.push(v); cols[0].variableIds.push(v.id); return v; },
    foto: () => firma(guarda()), panel: () => ventana.filter((m) => m.tipo === "panel").at(-1), fin: (i) => ventana.find((m) => m.tipo === "fin" && m.id === i),
    dile: (m) => figma.ui.onmessage(m),
    emite: (e, d) => { for (const f of oyentesFigma.get(e) || []) f(d); },
    async hasta(f, que = "algo") { for (let i = 0; i < 2500; i++) { const v = f(); if (v) return v; await new Promise((ok) => setTimeout(ok, 1)); } throw new Error("nunca llegó: " + que); },
    quieto: () => new Promise((ok) => setTimeout(ok, 60)),
    async orden(accion, datos, id = "o" + Math.random().toString(36).slice(2, 7)) { this.dile({ tipo: "orden", id, accion, datos }); const x = await this.hasta(() => this.fin(id) || (this.panel() && this.panel().tarjetas.find((t) => t.id === id)), accion); return x.tipo === "fin" ? x.r : id; },
    async aprieta(id, tipo, estado) { this.dile({ tipo, id }); return this.hasta(() => { const t = this.panel().tarjetas.find((x) => x.id === id); return t && !this.panel().ocupado && (estado ? t.estado === estado : t.estado !== "lista") && t; }, tipo + " → " + estado); },
  };
  let c = CODIGO; if (sinAsyncFunction) c = c.replace("const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;", 'const AsyncFunction = function () { throw new TypeError("AsyncFunction bloqueado"); };');
  new Function("figma", "__html__", "setTimeout", c)(figma, "", () => { throw new Error("no usar setTimeout: se congela en segundo plano"); });
  figma.commitUndo(); mundo.dile({ tipo: "hola" }); return mundo;
}
