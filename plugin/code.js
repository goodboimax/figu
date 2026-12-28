// Archivo generado por scripts/arma-plugin.js desde plugin/src/*.js — edita los módulos en plugin/src/ y corre `npm run build:plugin`.

// === 00-base.js ===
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

// === 01-leer.js ===
// ---------- leer ----------
const red = (v) => Math.round(v * 100) / 100;
const hex = (c) => "#" + [c.r, c.g, c.b].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
const corta = (s, n) => (s.length > n ? s.slice(0, n) + "…" : s);
let nombreVar = new Map(), varPorNombre = new Map();
async function cargaVariables() {
  const l = await figma.variables.getLocalVariablesAsync();
  nombreVar = new Map(); varPorNombre = new Map();
  for (const v of l) { nombreVar.set(v.id, v); if (!varPorNombre.has(v.name)) varPorNombre.set(v.name, v); }
}

function color(lista) {
  if (lista === figma.mixed) return "mezcla";
  if (!Array.isArray(lista)) return undefined;
  const l = lista.filter((p) => p.visible !== false);
  if (!l.length) return null;
  return l.map((p) => {
    const a = p.opacity === undefined ? 1 : p.opacity, fin = a < 1 ? "/" + Math.round(a * 100) : "";
    if (p.type !== "SOLID") return p.type.toLowerCase() + (p.imageHash ? ":" + String(p.imageHash).slice(0, 8) : "") + fin;
    const v = p.boundVariables && p.boundVariables.color, real = v && nombreVar.get(v.id);
    return (v ? "var:" + (real ? real.name : v.id) : hex(p.color)) + fin;
  }).join(" + ");
}
const sinMezcla = (v) => (v === figma.mixed ? "mezcla" : typeof v === "number" ? red(v) : v);

// Cada campo sabe leerse, escribirse y decir a qué capas aplica.
const CAMPOS = {
  nombre: { lee: (n) => n.name, pone: (n, v) => { n.name = String(v); } },
  fuente: { sirve: (n) => n.type === "TEXT", lee: (n) => (n.fontName === figma.mixed ? "mezcla" : n.fontName.family + "/" + n.fontName.style), pone: async (n, v) => { const p = String(v).split("/"), f = { family: p[0], style: p[1] || "Regular" }; await Promise.all([letras(n), cargaLetra(f)]); n.fontName = f; } },
  letra: { sirve: (n) => n.type === "TEXT", lee: (n) => sinMezcla(n.fontSize), pone: async (n, v) => { await letras(n); n.fontSize = v; } },
  texto: { sirve: (n) => n.type === "TEXT", lee: (n) => n.characters, pone: async (n, v) => { await letras(n); n.characters = String(v); } },
  x: { lee: (n) => red(n.x), pone: (n, v) => { n.x = v; } },
  y: { lee: (n) => red(n.y), pone: (n, v) => { n.y = v; } },
  ancho: { sirve: (n) => "resize" in n, lee: (n) => red(n.width), pone: (n, v) => { n.resize(v, n.height); } },
  alto: { sirve: (n) => "resize" in n, lee: (n) => red(n.height), pone: (n, v) => { n.resize(n.width, v); } },
  visible: { sirve: (n) => "visible" in n, lee: (n) => n.visible, pone: (n, v) => { n.visible = !!v; } },
  bloqueado: { sirve: (n) => "locked" in n, lee: (n) => n.locked, pone: (n, v) => { n.locked = !!v; } },
  opacidad: { sirve: (n) => "opacity" in n, lee: (n) => red(n.opacity), pone: (n, v) => { n.opacity = v; } },
  relleno: { sirve: (n) => "fills" in n, lee: (n) => color(n.fills), pone: (n, v) => { n.fills = pinturas(v); } },
  borde: { sirve: (n) => "strokes" in n, lee: (n) => color(n.strokes), pone: (n, v) => { n.strokes = pinturas(v); } },
  grosor: { sirve: (n) => "strokeWeight" in n, lee: (n) => sinMezcla(n.strokeWeight), pone: (n, v) => { n.strokeWeight = v; } },
  radio: { sirve: (n) => "cornerRadius" in n, lee: (n) => sinMezcla(n.cornerRadius), pone: (n, v) => { n.cornerRadius = v; } },
  separacion: { sirve: (n) => "itemSpacing" in n && n.layoutMode !== "NONE", lee: (n) => sinMezcla(n.itemSpacing), pone: (n, v) => { n.itemSpacing = v; } },
  margen: { sirve: (n) => "paddingTop" in n && n.layoutMode !== "NONE", lee: (n) => [n.paddingTop, n.paddingRight, n.paddingBottom, n.paddingLeft].join(" "), pone: (n, v) => { const m = Array.isArray(v) ? v : String(v).trim().split(/\s+/).map(Number), q = m.length === 1 ? [m[0], m[0], m[0], m[0]] : m; [n.paddingTop, n.paddingRight, n.paddingBottom, n.paddingLeft] = q; } },
};
const sirve = (n, campo) => !CAMPOS[campo].sirve || CAMPOS[campo].sirve(n);
const igual = (a, b) => (a === b ? true : a == null || b == null ? false : typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 0.011 : String(a) === String(b));

const cargadas = new Map(); // cada letra se carga una sola vez
function cargaLetra(f) { const k = f.family + "/" + f.style; if (!cargadas.has(k)) cargadas.set(k, figma.loadFontAsync(f).catch((e) => { cargadas.delete(k); throw e; })); return cargadas.get(k); }
async function letras(n) { // para escribir en un texto hay que cargar todas sus letras
  const fs = n.characters.length ? n.getRangeAllFontNames(0, n.characters.length) : [n.fontName];
  if (fs.length === 1) return cargaLetra(fs[0]);
  await Promise.all(fs.map(cargaLetra));
}
function buscaVariable(nombre) {
  const v = varPorNombre.get(nombre) || nombreVar.get(nombre);
  if (v) return v;
  throw new Falla("NO_EXISTE", "No hay una variable llamada “" + nombre + "”.");
}
function pinturas(v) { // "#FF8800", "#FF8800/50", "var:Tinta", "var:Gray/500" o null
  if (v === null || v === "") return [];
  if (typeof v !== "string") throw new Falla("DATO_MALO", "Color inválido: " + v + ". Usa #RRGGBB, #RRGGBB/50 o var:Nombre.");
  if (/^var:/i.test(v)) {
    const resto = v.slice(4);
    if (!resto) throw new Falla("DATO_MALO", "Falta el nombre de la variable en “" + v + "”.");
    let nombre = resto, op = 100;
    if (!varPorNombre.has(resto) && !nombreVar.has(resto)) {
      const m = /^(.+?)\/(\d{1,3})$/.exec(resto);
      if (m) {
        const n = Number(m[2]);
        if (n <= 100) { nombre = m[1]; op = n; }
      }
    }
    return [figma.variables.setBoundVariableForPaint({ type: "SOLID", color: { r: 0, g: 0, b: 0 }, opacity: op / 100 }, "color", buscaVariable(nombre))];
  }
  const m = /^#([0-9a-f]{6})(?:\/(\d{1,3}))?$/i.exec(v);
  if (!m) throw new Falla("DATO_MALO", "Color inválido: " + v + ". Usa #RRGGBB, #RRGGBB/50 o var:Nombre.");
  const op = m[2] !== undefined ? Number(m[2]) : 100;
  if (op > 100) throw new Falla("DATO_MALO", "Transparencia inválida en “" + v + "”: va de 0 a 100.");
  return [{ type: "SOLID", color: { r: parseInt(m[1].slice(0, 2), 16) / 255, g: parseInt(m[1].slice(2, 4), 16) / 255, b: parseInt(m[1].slice(4, 6), 16) / 255 }, opacity: op / 100 }];
}
function ruta(n, cache) {
  const pa = n.parent; if (!pa || pa.type === "PAGE" || pa.type === "DOCUMENT") return "";
  if (cache && cache.has(pa.id)) return cache.get(pa.id);
  const p = []; let q = pa;
  while (q && p.length < 3 && q.type !== "PAGE" && q.type !== "DOCUMENT") { p.unshift(q.name); q = q.parent; }
  const s = p.join(" › "); if (cache) cache.set(pa.id, s); return s;
}

async function nodo(id, cache) {
  if (id === "pagina") return figma.currentPage;
  if (id === "seleccion") { const s = figma.currentPage.selection; if (s.length !== 1) throw new Falla("SELECCION", "Hay " + s.length + " capas seleccionadas; tiene que haber una."); return s[0]; }
  const k = String(id).replace(/-/g, ":");
  if (cache && cache.has(k)) { const c = cache.get(k); if (c && !c.removed) return c; }
  const n = await figma.getNodeByIdAsync(k);
  if (!n || n.removed) throw new Falla("NO_EXISTE", "No existe la capa " + id + ".");
  if (cache) cache.set(k, n);
  return n;
}
async function nodos(ids) {
  if (ids.length === 1 && ids[0] === "seleccion") { const s = figma.currentPage.selection; if (!s.length) throw new Falla("SELECCION", "No hay nada seleccionado en Figma."); return s.slice(); }
  const l = []; for (const id of ids) l.push(await nodo(id)); return l;
}
const BASE = ["texto", "relleno", "borde", "letra", "radio"];
function ficha(n, campos) {
  const r = { id: n.id, tipo: n.type, nombre: corta(n.name, 80) };
  if (n.type === "PAGE") return r;
  if (!campos || campos.includes("caja")) r.caja = [red(n.x), red(n.y), red(n.width), red(n.height)];
  if ("visible" in n && !n.visible) r.oculta = true;
  if ("opacity" in n && n.opacity < 1) r.opacidad = red(n.opacity);
  if ("layoutMode" in n && n.layoutMode !== "NONE") r.auto = n.layoutMode === "HORIZONTAL" ? "fila" : n.layoutMode === "VERTICAL" ? "columna" : n.layoutMode;
  for (const c of campos || BASE) {
    if (c === "caja") continue;
    if (!CAMPOS[c]) throw new Falla("DATO_MALO", "No conozco el campo “" + c + "”. Hay: " + Object.keys(CAMPOS).join(", ") + ".");
    if (!sirve(n, c)) continue;
    const v = CAMPOS[c].lee(n);
    if (v !== undefined && v !== null && !(!campos && ((c === "radio" && !v) || (c === "borde" && !v)))) r[c] = typeof v === "string" ? corta(v, MAX_TEXTO) : v;
  }
  if (r.texto === r.nombre) delete r.nombre; // casi siempre son iguales: no se repite
  return r;
}
function compilaRe(patron, campo) { try { return new RegExp(patron, "i"); } catch (e) { throw new Falla("DATO_MALO", `Expresión regular inválida en “${campo}”: ${e.message}`); } }
async function lee(d) {
  if (!d.campos || d.campos.includes("relleno") || d.campos.includes("borde")) await cargaVariables();
  const raices = await nodos([].concat(d.id || "seleccion")), max = Math.max(1, Math.min(Number(d.max) || MAX_NODOS, 5000));
  const cede = respirador(250, 2000, 4), rutas = new Map();
  let cuenta = 0, cortado = false, paso = 0;
  if (d.tipo || d.nombre || d.texto) { // búsqueda: lista plana
    const tipos = d.tipo && [].concat(d.tipo), rn = d.nombre && compilaRe(d.nombre, "nombre"), rt = d.texto && compilaRe(d.texto, "texto"), lista = [];
    await conSalto(!!d.ocultas, async () => {
      for (const raiz of raices) {
        if (raiz.type === "PAGE") await raiz.loadAsync();
        const todos = !("children" in raiz) ? [raiz] : [raiz].concat(tipos ? raiz.findAllWithCriteria({ types: tipos }) : rt ? raiz.findAllWithCriteria({ types: ["TEXT"] }) : raiz.findAll(() => true));
        for (const n of todos) {
          if ((++paso & 63) === 0) await cede();
          if ((tipos && !tipos.includes(n.type)) || (rn && !rn.test(n.name)) || (rt && !(n.type === "TEXT" && rt.test(n.characters)))) continue;
          if (++cuenta > max) { cortado = true; continue; }
          const f = ficha(n, d.campos); if (tipos && tipos.length === 1) delete f.tipo; f.ruta = ruta(n, rutas); lista.push(f);
        }
      }
    });
    return { total: cuenta, cortado: cortado || undefined, capas: lista };
  }
  const hondo = d.hondo === undefined ? 1 : Number(d.hondo);
  if (!Number.isFinite(hondo) || hondo < 0) throw new Falla("DATO_MALO", "“hondo” tiene que ser un número mayor o igual a 0.");
  const baja = async (n, h) => {
    if ((++paso & 63) === 0) await cede();
    cuenta++;
    const f = ficha(n, d.campos);
    if ("children" in n && n.children.length) {
      if (h <= 0 || cuenta >= max) { f.hijos = n.children.length; if (cuenta >= max) cortado = true; }
      else { f.hijos = []; for (const c of n.children) { if (cuenta >= max) { cortado = true; break; } f.hijos.push(await baja(c, h - 1)); } }
    }
    return f;
  };
  const capas = []; for (const r of raices) { if (r.type === "PAGE") await r.loadAsync(); capas.push(await baja(r, hondo)); }
  return { total: cuenta, cortado: cortado || undefined, capas };
}
async function resumen() { // lo que ya existe en todo el archivo, para reutilizarlo en vez de inventar
  await cargaVariables();
  const p = figma.currentPage, cols = await figma.variables.getLocalVariableCollectionsAsync(), rutas = new Map();
  const valor = (v) => (v && typeof v === "object" ? (v.type === "VARIABLE_ALIAS" ? "var:" + ((nombreVar.get(v.id) || {}).name || v.id) : hex(v) + (v.a !== undefined && v.a < 1 ? "/" + Math.round(v.a * 100) : "")) : v);
  const [pint, let_, efe] = await Promise.all([figma.getLocalPaintStylesAsync(), figma.getLocalTextStylesAsync(), figma.getLocalEffectStylesAsync()]);
  const comp = [];
  await conSalto(false, async () => {
    for (const pg of figma.root.children) {
      if (pg !== p && typeof pg.loadAsync === "function") await pg.loadAsync();
      for (const n of pg.findAllWithCriteria({ types: ["COMPONENT"] })) comp.push({ n, pg });
    }
  });
  return {
    archivo: figma.root.name, pagina: p.name, paginas: figma.root.children.map((x) => ({ id: x.id, nombre: x.name })),
    seleccion: p.selection.slice(0, 20).map((n) => ({ id: n.id, tipo: n.type, nombre: n.name })),
    marcos: p.children.slice(0, MAX_LISTA).map((n) => ({ id: n.id, tipo: n.type, nombre: corta(n.name, 60), caja: [red(n.x), red(n.y), red(n.width), red(n.height)] })), marcosTotal: p.children.length,
    componentes: comp.slice(0, MAX_LISTA).map(({ n, pg }) => ({ id: n.id, nombre: corta(n.name, 60), ruta: ruta(n, rutas), ...(pg !== p ? { pagina: pg.name } : {}) })), componentesTotal: comp.length,
    variables: cols.map((c) => ({ coleccion: c.name, modos: c.modes.map((m) => m.name), total: c.variableIds.length, variables: c.variableIds.map((id) => nombreVar.get(id)).filter(Boolean).slice(0, 80).map((v) => ({ nombre: v.name, tipo: v.resolvedType, valores: c.modes.map((m) => valor(v.valuesByMode[m.modeId])) })) })),
    estilos: { color: pint.slice(0, MAX_LISTA).map((s) => s.name + " " + color(s.paints)), texto: let_.slice(0, MAX_LISTA).map((s) => s.name + " " + s.fontName.family + "/" + s.fontName.style + " " + s.fontSize), efecto: efe.slice(0, MAX_LISTA).map((s) => s.name) },
  };
}
async function tokens(d = {}) { // exporta todas las variables locales sin límite de 80 ni plan Enterprise
  await cargaVariables();
  const formato = String(d.formato || "json").toLowerCase();
  if (!["json", "css"].includes(formato)) throw new Falla("DATO_MALO", "Formato desconocido: " + d.formato + ". Usa json o css.");
  const cols = await figma.variables.getLocalVariableCollectionsAsync();
  const slug = (s) => String(s).trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "var";
  const fmtVal = (v, tipo) => {
    if (v && typeof v === "object") {
      if (v.type === "VARIABLE_ALIAS") { const ref = nombreVar.get(v.id); return formato === "css" ? `var(--${slug(ref ? ref.name : v.id)})` : "var:" + (ref ? ref.name : v.id); }
      const c = hex(v);
      if (v.a !== undefined && v.a < 1) return formato === "css" ? `rgba(${Math.round(v.r * 255)}, ${Math.round(v.g * 255)}, ${Math.round(v.b * 255)}, ${red(v.a)})` : c + "/" + Math.round(v.a * 100);
      return c;
    }
    if (formato === "css" && tipo === "FLOAT" && typeof v === "number") return v + "px";
    return v;
  };
  const colecciones = cols.map((c) => ({
    coleccion: c.name,
    modos: c.modes.map((m) => m.name),
    variables: c.variableIds.map((id) => nombreVar.get(id)).filter(Boolean).map((v) => ({
      nombre: v.name,
      css: "--" + slug(v.name),
      tipo: v.resolvedType,
      valores: Object.fromEntries(c.modes.map((m) => [m.name, fmtVal(v.valuesByMode[m.modeId], v.resolvedType)])),
    })),
  }));
  if (formato === "json") return { archivo: figma.root.name, formato: "json", colecciones };
  const bloques = [];
  for (const col of colecciones) {
    col.modos.forEach((modo, i) => {
      const sel = i === 0 ? ":root" : `[data-mode="${slug(modo)}"]`;
      const lineas = col.variables.map((v) => `  ${v.css}: ${v.valores[modo]};`);
      if (lineas.length) bloques.push(`/* ${col.coleccion} · ${modo} */\n${sel} {\n${lineas.join("\n")}\n}`);
    });
  }
  return { archivo: figma.root.name, formato: "css", css: bloques.join("\n\n") };
}
async function foto(d) {
  const l = await nodos([].concat(d.id || "seleccion")), formato = String(d.formato || "png").toUpperCase(), fotos = [];
  if (!["PNG", "JPG", "SVG", "PDF"].includes(formato)) throw new Falla("DATO_MALO", "Formato desconocido: " + d.formato + ".");
  const escalaBase = d.escala === undefined ? 1 : Number(d.escala);
  if (!Number.isFinite(escalaBase) || escalaBase <= 0) throw new Falla("DATO_MALO", "“escala” tiene que ser mayor que cero.");
  for (const n of l) {
    if (!("exportAsync" in n)) throw new Falla("DATO_MALO", "No se puede fotografiar " + n.name + ".");
    let escala = escalaBase; const lado = Math.max(n.width || 0, n.height || 0) * escala, tope = 8000;
    const nota = lado > tope && (formato === "PNG" || formato === "JPG") ? "La achiqué: el lado mayor pasaba de " + tope + " px." : undefined;
    if (nota) escala *= tope / lado;
    const b = await n.exportAsync(formato === "PNG" || formato === "JPG" ? { format: formato, constraint: { type: "SCALE", value: escala } } : { format: formato });
    fotos.push({ id: n.id, nombre: n.name, formato: formato.toLowerCase(), base64: figma.base64Encode(b), nota });
    await respira();
  }
  return { fotos };
}

// === 02-cambios.js ===
// ---------- cambios declarados: se sabe el antes y el después ----------
const CREA = ["marco", "texto", "rectangulo", "elipse", "svg", "copia", "instancia", "componente", "seccion"];
const ORDEN = { crear: 1, como: 1, dentroDe: 1, indice: 1, svg: 1, de: 1, borrar: 1, id: 1 };
const necesitaVars = (lista) => Array.isArray(lista) && lista.some((c) => c && (c.borrar || "relleno" in c || "borde" in c));
async function planea(lista, cache = new Map()) {
  if (!Array.isArray(lista) || !lista.length) throw new Falla("DATO_MALO", "“cambios” tiene que ser una lista con al menos un cambio.");
  const lineas = [], refs = new Map(), cede = respirador(250, 2000, 4), rutas = new Map();
  const existe = async (id) => { if (String(id)[0] === "$") { if (!refs.has(id)) throw new Falla("DATO_MALO", "Usas " + id + " antes de crearlo."); return null; } return nodo(id, cache); };
  for (let i = 0; i < lista.length; i++) {
    const c = lista[i]; if ((i & 31) === 0) await cede();
    if (!c || typeof c !== "object") throw new Falla("DATO_MALO", "Cambio " + (i + 1) + ": falta un objeto.");
    if (c.indice !== undefined && !(typeof c.indice === "number" && Number.isInteger(c.indice) && c.indice >= 0)) throw new Falla("DATO_MALO", "Cambio " + (i + 1) + ": “indice” tiene que ser un entero >= 0.");
    if (c.como !== undefined) {
      if (typeof c.como !== "string" || !c.como.startsWith("$") || c.como.length < 2) throw new Falla("DATO_MALO", "Cambio " + (i + 1) + ": “como” debe empezar con $ (ej: $caja).");
      if (refs.has(c.como)) throw new Falla("DATO_MALO", "Cambio " + (i + 1) + ": ya usaste el nombre " + c.como + ".");
    }
    const campos = Object.keys(c).filter((k) => !ORDEN[k]);
    for (const k of campos) if (!CAMPOS[k]) throw new Falla("DATO_MALO", "Cambio " + (i + 1) + ": no conozco el campo “" + k + "”. Hay: " + Object.keys(CAMPOS).join(", ") + ".");
    for (const k of campos) valida(k, c[k], i);
    if (c.crear) {
      if (!CREA.includes(c.crear)) throw new Falla("DATO_MALO", "Cambio " + (i + 1) + ": no sé crear “" + c.crear + "”. Sé: " + CREA.join(", ") + ".");
      if (c.crear === "svg" && !/<svg[\s>]/.test(c.svg || "")) throw new Falla("DATO_MALO", "Cambio " + (i + 1) + ": falta el dibujo en “svg”.");
      if (["copia", "instancia", "componente"].includes(c.crear)) {
        const o = await existe(c.de);
        if (c.crear === "instancia") {
          if (o && o.type !== "COMPONENT") throw new Falla("DATO_MALO", o.name + " no es un componente.");
          if (!o && refs.get(c.de) !== "componente") throw new Falla("DATO_MALO", c.de + " no es un componente.");
        }
      }
      const p = c.dentroDe ? await existe(c.dentroDe) : null;
      if (p && !("appendChild" in p)) throw new Falla("DATO_MALO", p.name + " no puede tener capas adentro.");
      if (c.como) refs.set(c.como, c.crear);
      const detalles = campos.filter((k) => k !== "nombre").map((k) => k + " " + String(c[k]));
      if (c.svg) detalles.push("svg " + c.svg);
      lineas.push({ i, que: "crea", id: c.como || "", nombre: c.nombre || c.texto || c.crear, ruta: p ? p.name : c.dentroDe || figma.currentPage.name, campo: c.crear, antes: null, despues: c.crear, nota: detalles.join(", ") || undefined });
      continue;
    }
    if (c.id === undefined) throw new Falla("DATO_MALO", "Cambio " + (i + 1) + ": falta “id” o “crear”.");
    const n = await existe(c.id), quien = { i, id: String(c.id), nombre: n ? corta(n.name, 60) : c.id, ruta: n ? ruta(n, rutas) : "" };
    if (n && (n.type === "PAGE" || n.type === "DOCUMENT")) throw new Falla("DATO_MALO", "No se cambia una página entera de esta forma.");
    if (c.borrar) {
      if (!n) throw new Falla("DATO_MALO", "Cambio " + (i + 1) + ": no tiene sentido borrar " + c.id + " en el mismo lote donde se crea.");
      lineas.push(Object.assign({}, quien, { que: "borra", campo: "capa", antes: n.type + ("children" in n ? " con " + n.children.length + " capas" : ""), despues: null, id: n.id, h: contenido(n) }));
      continue;
    }
    for (const k of campos) {
      if (n && !sirve(n, k)) throw new Falla("DATO_MALO", "Cambio " + (i + 1) + ": “" + n.name + "” (" + n.type + ") no tiene “" + k + "”.");
      const nota = n && k === "texto" && n.fontName === figma.mixed ? "Tiene letras mezcladas: queda todo con la primera." : undefined;
      const antes = n ? CAMPOS[k].lee(n) : null; if (n && igual(antes === undefined ? null : antes, mismoFormato({ campo: k, despues: Array.isArray(c[k]) ? c[k].join(" ") : c[k] }))) continue; // ya está así
      lineas.push(Object.assign({}, quien, { id: n ? n.id : c.id, que: "cambia", campo: k, antes: antes === undefined ? null : antes, despues: Array.isArray(c[k]) ? c[k].join(" ") : c[k], nota }));
    }
    if (c.dentroDe || c.indice !== undefined) {
      if (!n && !c.dentroDe) throw new Falla("DATO_MALO", "Cambio " + (i + 1) + ": falta “dentroDe” para ubicar " + c.id + ".");
      const p = c.dentroDe ? await existe(c.dentroDe) : n.parent;
      if (p && !("appendChild" in p)) throw new Falla("DATO_MALO", p.name + " no puede tener capas adentro.");
      lineas.push(Object.assign({}, quien, { que: "mueve", campo: "padre", antes: n ? lugar(n) : null, despues: (p ? p.name : c.dentroDe) + (c.indice !== undefined ? " #" + c.indice : "") }));
    }
  }
  if (!lineas.length) throw new Falla("NADA", "Ya está todo así: no hay nada que cambiar.");
  return lineas;
}
const NUMERO = ["x", "y", "ancho", "alto", "opacidad", "grosor", "radio", "letra", "separacion"], SI_NO = ["visible", "bloqueado"];
function valida(k, v, i) {
  const mal = (t) => { throw new Falla("DATO_MALO", "Cambio " + (i + 1) + ": “" + k + "” " + t); };
  if (NUMERO.includes(k) && !(typeof v === "number" && Number.isFinite(v))) mal("tiene que ser un número.");
  if (["ancho", "alto", "letra"].includes(k) && v < 0.01) mal("tiene que ser mayor que cero.");
  if (["grosor", "radio"].includes(k) && v < 0) mal("no puede ser negativo.");
  if (k === "opacidad" && (v < 0 || v > 1)) mal("va de 0 a 1.");
  if (SI_NO.includes(k) && typeof v !== "boolean") mal("tiene que ser true o false.");
  if (k === "margen") {
    const s = Array.isArray(v) ? v : String(v).trim();
    if (!Array.isArray(s) && !s) mal("lleva 1 número, o 4: arriba, derecha, abajo, izquierda.");
    const m = Array.isArray(s) ? s : s.split(/\s+/).map(Number);
    if (![1, 4].includes(m.length) || !m.every((x) => typeof x === "number" && Number.isFinite(x) && x >= 0)) mal("lleva 1 número, o 4: arriba, derecha, abajo, izquierda.");
  }
  if (["relleno", "borde"].includes(k)) pinturas(v);
}
// Lo que hay dentro de algo que se va a borrar: si cambia entremedio, hay que mirar de nuevo.
function contenido(n) { let h = 5381; const suma = (t) => { for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; }; for (const x of [n].concat("findAll" in n ? n.findAll(() => true) : [])) suma([x.id, x.name, x.type === "TEXT" ? x.characters : "", "fills" in x ? color(x.fills) : "", "strokes" in x ? color(x.strokes) : "", red(x.x), red(x.y), red(x.width), red(x.height), x.visible].join("|")); return h; }
const lugar = (n) => n.parent.name + " #" + n.parent.children.indexOf(n);
const huella = (l) => JSON.stringify(l.map((x) => [x.i, x.que, x.id, x.campo, x.antes, x.h]));

async function ejecutaCambios(t) {
  const refs = {}, cache = t.cache || new Map(), cede = respirador(300, 2500, 5);
  const da = async (id) => (String(id)[0] === "$" ? refs[id] : nodo(id, cache));
  t.creadas = []; t.escrito = []; t.toco = false;
  for (let i = 0; i < t.lista.length; i++) {
    const c = t.lista[i]; if ((i & 15) === 0) await cede();
    let n;
    if (c.crear) {
      t.toco = true;
      if (c.crear === "marco") n = figma.createFrame(); else if (c.crear === "rectangulo") n = figma.createRectangle(); else if (c.crear === "elipse") n = figma.createEllipse(); else if (c.crear === "seccion") n = figma.createSection();
      else if (c.crear === "texto") { await cargaLetra({ family: "Inter", style: "Regular" }); n = figma.createText(); }
      else if (c.crear === "svg") n = figma.createNodeFromSvg(c.svg);
      else if (c.crear === "copia") n = (await da(c.de)).clone();
      else if (c.crear === "instancia") n = (await da(c.de)).createInstance();
      else n = figma.createComponentFromNode(await da(c.de));
      t.creadas.push(n.id); if (c.como) refs[c.como] = n;
    } else n = await da(c.id);
    if (c.borrar) { t.toco = true; const id = n.id; n.remove(); t.escrito.push({ id, campo: "capa" }); continue; }
    if (c.dentroDe) { const p = await da(c.dentroDe); t.toco = true; p.appendChild(n); t.escrito.push({ id: n.id, campo: "padre", despues: p.id }); }
    if (c.indice !== undefined) { t.toco = true; const idx = Math.min(c.indice, n.parent.children.length); n.parent.insertChild(idx, n); t.escrito.push({ id: n.id, campo: "indice", despues: Math.min(idx, n.parent.children.length - 1) }); }
    for (const k of Object.keys(CAMPOS)) if (k in c) { if (!sirve(n, k)) throw new Falla("DATO_MALO", n.name + " no tiene “" + k + "”."); t.toco = true; await CAMPOS[k].pone(n, c[k]); t.escrito.push({ id: n.id, campo: k, despues: Array.isArray(c[k]) ? c[k].join(" ") : c[k] }); }
    enfocaVivo([n]);
  }
  const creados = {}; for (const k in refs) creados[k] = refs[k].id;
  return creados;
}
async function comprueba(t) { // vuelve a leer lo escrito, también en lo recién creado: “listo” solo si de verdad quedó
  const mal = [], vistos = new Map(), finales = new Map(), borradas = new Set(t.escrito.filter((x) => x.campo === "capa").map((x) => x.id));
  for (const l of t.escrito) finales.set(l.id + "|" + l.campo, l); // si un campo se cambió dos veces, vale la última
  for (const l of finales.values()) {
    if (!vistos.has(l.id)) vistos.set(l.id, await figma.getNodeByIdAsync(l.id));
    const n = vistos.get(l.id), hay = n && !n.removed;
    if (l.campo === "capa") { if (hay) mal.push({ id: l.id, campo: "capa", pedido: "borrada", quedo: "sigue ahí" }); continue; }
    if (!hay) { if (!borradas.has(l.id)) mal.push({ id: l.id, campo: l.campo, pedido: l.despues, quedo: "no existe" }); continue; }
    if (l.campo === "padre") { if (n.parent.id !== l.despues) mal.push({ id: l.id, campo: "padre", pedido: l.despues, quedo: n.parent.id }); continue; }
    if (l.campo === "indice") { const q = n.parent.children.indexOf(n); if (q !== l.despues) mal.push({ id: l.id, campo: "indice", pedido: l.despues, quedo: q }); continue; }
    const v = CAMPOS[l.campo].lee(n); if (!igual(v === undefined ? null : v, mismoFormato(l))) mal.push({ id: l.id, nombre: corta(n.name, 40), campo: l.campo, pedido: l.despues, quedo: v });
  }
  return mal;
}
function mismoFormato(l) { // lo pedido, escrito como lo lee Figma
  if (l.campo === "relleno" || l.campo === "borde") return color(pinturas(l.despues));
  if (l.campo === "texto" || l.campo === "nombre") return String(l.despues);
  if (l.campo === "margen") { const m = String(l.despues).trim().split(/\s+/); return m.length === 1 ? [m[0], m[0], m[0], m[0]].join(" ") : m.join(" "); }
  if (l.despues === null || l.despues === "") return null;
  if (l.campo === "fuente" && !String(l.despues).includes("/")) return l.despues + "/Regular";
  return l.despues;
}
async function volvioTodo(t) { // ¿está como antes de tocarlo?
  const vivas = async (ids) => { let c = 0; for (let i = 0; i < ids.length; i += 64) c += (await Promise.all(ids.slice(i, i + 64).map((id) => figma.getNodeByIdAsync(id)))).filter((n) => n && !n.removed).length; return c; };
  if (await vivas(t.creadas || [])) return false;
  if ((await vivas(t.borradas || [])) < (t.borradas || []).length) return false;
  const vistos = new Map();
  for (const l of t.lineas || []) {
    if (l.que === "crea" || !l.id || l.id[0] === "$") continue;
    if (!vistos.has(l.id)) vistos.set(l.id, await figma.getNodeByIdAsync(l.id));
    const n = vistos.get(l.id); if (!n || n.removed) return false;
    if (l.que === "mueve" && lugar(n) !== l.antes) return false;
    if (l.que === "borra" && contenido(n) !== l.h) return false;
    if (l.que === "cambia") { const v = CAMPOS[l.campo].lee(n); if (!igual(v === undefined ? null : v, l.antes)) return false; }
  }
  return true;
}

// === 03-programas.js ===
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

// === 04-tarjetas.js ===
// ---------- tarjetas ----------
const VISTA = ["id", "tipo", "titulo", "detalle", "estado", "nota", "pistas", "resumen", "puedeDeshacer", "trabada", "tocadas"];
function panel() {
  while (tarjetas.length > MAX_TARJETAS) { const i = tarjetas.findIndex((t) => !["lista", "corriendo", "por_confirmar"].includes(t.estado)); if (i < 0) break; tarjetas.splice(i, 1); }
  manda({ tipo: "panel", directo, seguir, ocupado, archivo: figma.root.name, pagina: figma.currentPage.name, version: VERSION, tarjetas: tarjetas.map((t) => { const v = {}; for (const k of VISTA) if (t[k] !== undefined) v[k] = t[k]; if (t.lineas) { v.total = t.lineas.length; if (t.estado === "lista") { const borra = t.lineas.filter((l) => l.que === "borra"); v.borrados = borra.length; v.lineas = borra.length ? [...borra, ...t.lineas.filter((l) => l.que !== "borra")] : t.lineas; } } else if (!["lista", "corriendo"].includes(t.estado)) t.fn = t.datos = t.cache = undefined; return v; }).reverse() });
}
const fin = (t, r) => { if (t.respondida) return; t.respondida = true; manda({ tipo: "fin", id: t.id, r }); };
const error = (e, t) => ({ ok: false, error: { codigo: e.codigo || "FALLO", texto: e.message || String(e), donde: t && t.fn && !e.codigo ? donde(e, t.fn.desfase) : undefined, extra: e.extra } });
function donde(e, desfase) { const m = /<(?:input|anonymous)>:(\d+)/.exec(String(e.stack || "")), n = m && Number(m[1]) - desfase; return n > 0 ? "línea " + n : undefined; }

const MEDIAS = " Pudo quedar algo a medias: míralo y usa Ctrl+Z.";
async function aplica(t) { // la persona apretó Aplicar o Ejecutar
  if (t.estado !== "lista" || ocupado) return;
  if (porConfirmar) {
    t.nota = "Primero decide si conservas o descartas la anterior.";
    if (directo) { t.estado = "fallo"; fin(t, error(new Falla("OCUPADO", "Hay un programa esperando que la persona elija Conservar o Descartar."))); }
    return panel();
  }
  ocupado = t.titulo; t.estado = "corriendo"; t.nota = undefined; ultima(null); manda({ tipo: "avance", id: t.id, v: 0, texto: "" }); panel(); await respira();
  try { await conSalto(true, () => (t.tipo === "cambios" ? aplicaCambios(t) : ejecutaPrograma(t))); }
  catch (e) { t.estado = "fallo"; t.nota = e.message + MEDIAS; fin(t, error(e)); }
  finally { observa = null; ocupado = null; t.cache = undefined; panel(); }
}
async function aplicaCambios(t) {
  // Captura "antes" ANTES de comprobar la huella: si la persona edita durante exportAsync, huella() lo detecta y nunca pisa su trabajo.
  const objAntes = [];
  for (const c of t.lista) {
    const ref = c.id || c.dentroDe;
    if (ref && String(ref)[0] !== "$") { const n = await figma.getNodeByIdAsync(String(ref)); if (n) objAntes.push(n); }
  }
  const marcoAntes = marcoPrincipal(objAntes);
  const imgAntes = await capturaVisual(marcoAntes);
  if (!t.recienPlaneado) {
    if (necesitaVars(t.lista)) await cargaVariables();
    const cache = new Map(); let ahora;
    try { ahora = await planea(t.lista, cache); } catch (e) { t.estado = "fallo"; t.nota = e.message; return fin(t, error(e)); } // por ejemplo, alguien borró la capa
    if (huella(ahora) !== huella(t.lineas)) { // si alguien tocó el archivo, no se pisa su trabajo
      t.lineas = ahora; t.estado = "lista"; t.nota = "El archivo cambió desde que se preparó. Revisa los valores nuevos y aprieta otra vez.";
      if (directo) { t.estado = "fallo"; fin(t, error(new Falla("CAMBIO_EL_ARCHIVO", t.nota))); } else manda({ tipo: "lista", id: t.id, cambios: t.lineas.length });
      return;
    }
    t.cache = cache;
  }
  t.recienPlaneado = false;
  empieza(); let creados;
  try { creados = await ejecutaCambios(t); }
  catch (e) {
    const tocoAlgo = t.toco || (t.escrito && t.escrito.length) || (t.creadas && t.creadas.length) || (observa && (observa.creadas.size || observa.borradas.size || observa.cambiadas.size));
    const volvio = !tocoAlgo || (await volvioTodo(t)) || (await deshaz(t)); // si no alcanzó a cambiar nada, no se deshace: se llevaría lo último de la persona
    figma.commitUndo(); observa = null; t.estado = "fallo"; t.nota = e.message + (volvio ? " No quedó ningún cambio." : MEDIAS);
    const r = error(e); r.error.revertido = volvio; return fin(t, r);
  }
  await asienta(); figma.commitUndo();
  // Soltar observa y activar el candado ANTES de exportar la foto "después" para que cualquier edición humana durante exportAsync bloquee Deshacer.
  observa = null;
  const mal = await comprueba(t);
  t.estado = "hecho"; t.nota = mal.length ? mal.length + (mal.length === 1 ? " cosa no quedó" : " cosas no quedaron") + " como se pidió." : undefined; ultima(t);
  const idsToc = [...new Set([...(t.escrito || []).map((x) => x.id), ...(t.creadas || [])])];
  t.tocadas = await listaTocadas(idsToc);
  const nodosToc = (await Promise.all(t.tocadas.slice(0, 12).map((x) => figma.getNodeByIdAsync(x.id)))).filter(Boolean);
  const marcoDesp = (marcoAntes && !marcoAntes.removed) ? marcoAntes : marcoPrincipal(nodosToc);
  const imgDesp = await capturaVisual(marcoDesp);
  const parAntes = imgAntes && imgDesp && marcoAntes && marcoDesp && marcoAntes.id === marcoDesp.id ? imgAntes : null;
  if (parAntes || imgDesp) manda({ tipo: "visual", id: t.id, antes: parAntes, despues: imgDesp, esNuevo: !parAntes && !!marcoDesp && (t.creadas || []).includes(marcoDesp.id) });
  if (seguir && nodosToc.length) enfocaVivo(nodosToc, true);
  fin(t, { ok: true, estado: "hecho", cambios: t.lineas.length, creados, comprobado: !mal.length, distintos: mal.length ? mal.slice(0, 50) : undefined });
}
// De un programa se sabe qué capas creó y borró, pero no cómo eran las que cambió.
function recuerda(t) { t.creadas = [...observa.creadas]; t.borradas = [...observa.borradas].filter((x) => !observa.creadas.has(x)); }
const SIN_VER = (t) => (t.tipo === "codigo" && ((t.resumen && t.resumen.cambiadas) || t.escondido) ? "Dale una mirada: lo que solo cambió no lo puedo comprobar." : undefined);
async function ejecutaPrograma(t) {
  const marcoAntes = marcoPrincipal(figma.currentPage.selection || []);
  const imgAntes = await capturaVisual(marcoAntes);
  const registro = [], t0 = Date.now(); let r, soltado; empieza();
  let termina; const suelta = new Promise((_, ko) => { termina = ko; });
  t.suelta = async () => { // primero se le pide que pare; si en 10 segundos no hace caso, se suelta sin deshacer, porque podría seguir escribiendo
    if (t.cancelado) return; t.cancelado = true; t.nota = "Cancelando…"; panel(); const t1 = Date.now(); while (Date.now() - t1 < 10000 && t.estado === "corriendo" && !t.paro) await respira(100);
    if (!t.paro) { soltado = true; termina(new Falla("SOLTADO", "La persona lo canceló, pero el programa no se detuvo y puede seguir corriendo")); }
  };
  try {
    const pCorre = corre(t, registro).finally(() => { t.paro = true; });
    pCorre.catch(() => {}); // evita rechazo no capturado si suelta gana la carrera
    r = await Promise.race([pCorre, suelta]);
    if (t.cancelado) throw new Falla("CANCELADO", "La persona lo canceló");
    await asienta();
    if (t.cancelado) throw new Falla("CANCELADO", "La persona lo canceló");
  } catch (e) {
    await asienta(); if (observa && observa.estilos) t.escondido = true;
    const c = cuantos(), vio = c.creadas + c.borradas + c.cambiadas; let nota = " No detecté cambios en esta página.", volvio;
    if (soltado) { volvio = false; nota = MEDIAS; }
    else if (vio || t.escondido) { recuerda(t); volvio = await deshaz(t); nota = volvio ? " Deshice lo que alcanzó a hacer." : MEDIAS; }
    figma.commitUndo(); t.estado = "fallo"; t.nota = e.message + "." + nota; const x = error(e, t); x.error.revertido = volvio; x.detectado = c; x.registro = registro; return fin(t, x);
  }
  if (observa && observa.estilos) t.escondido = true;
  const c = cuantos(), nada = !(c.creadas + c.borradas + c.cambiadas) && !t.escondido; t.resumen = c; recuerda(t);
  const idsToc = !nada ? [...observa.creadas, ...observa.cambiadas] : [];
  const creadasSet = new Set(observa.creadas);
  if (nada) t.nota = "No detecté cambios en esta página."; else if (t.escondido) t.nota = "Además puede haber cambiado variables, estilos u otras páginas, y eso no lo puedo contar.";
  // Cerrar observa y activar el candado ANTES de exportar la foto "después" para no tragarse ediciones humanas durante exportAsync.
  if (directo || nada) { figma.commitUndo(); t.estado = "hecho"; if (!nada) ultima(t); } else { t.estado = "por_confirmar"; porConfirmar = t; }
  observa = null;
  if (!nada) {
    t.tocadas = await listaTocadas(idsToc);
    const nodosToc = (await Promise.all(t.tocadas.slice(0, 12).map((x) => figma.getNodeByIdAsync(x.id)))).filter(Boolean);
    const marcoDesp = marcoPrincipal(nodosToc);
    const imgDesp = await capturaVisual(marcoDesp);
    // Solo mostrar slider Antes/Después si la foto "antes" corresponde al MISMO marco que el programa tocó de verdad.
    const parAntes = imgAntes && imgDesp && marcoAntes && marcoDesp && marcoAntes.id === marcoDesp.id ? imgAntes : null;
    if (parAntes || imgDesp) manda({ tipo: "visual", id: t.id, antes: parAntes, despues: imgDesp, esNuevo: !parAntes && !!marcoDesp && creadasSet.has(marcoDesp.id) });
    if (seguir && nodosToc.length) enfocaVivo(nodosToc, true);
  }
  fin(t, { ok: true, estado: t.estado, resultado: r, detectado: c, nota: t.nota, registro: registro.length ? registro : undefined, ms: Date.now() - t0 });
}
function ultima(t) { for (const x of tarjetas) x.puedeDeshacer = undefined; if (t) t.puedeDeshacer = true; }
async function decide(t, conserva, motivo) {
  if (porConfirmar !== t || ocupado) return;
  ocupado = t.titulo; panel();
  try {
    await conSalto(true, async () => {
      await asienta(); if (!conserva && t.trabada) return; // alcanzó a llegar una edición de la persona
      let bien = true; if (conserva) figma.commitUndo(); else bien = await deshaz(t);
      t.estado = conserva ? "hecho" : bien ? "descartado" : "por_confirmar"; t.nota = !bien ? "No volvió todo a como estaba. Míralo y usa Ctrl+Z, o consérvalo." : conserva ? undefined : SIN_VER(t);
      if (bien) { porConfirmar = null; if (conserva && !t.trabada) ultima(t); t.trabada = undefined; } else t.trabada = true;
      const m = typeof motivo === "string" && motivo.trim() ? motivo.trim().slice(0, 400) : undefined;
      manda({ tipo: "decision", id: t.id, estado: t.estado, ...(m ? { motivo: m } : {}) });
    });
  } finally { ocupado = null; panel(); }
}
async function deshaceUltima(t) {
  if (ocupado || porConfirmar) return;
  ocupado = t.titulo; panel();
  try {
    await conSalto(true, async () => {
      await asienta(); if (!t.puedeDeshacer) return;
      const bien = await deshaz(t); ultima(null); t.estado = bien ? "deshecho" : "hecho"; t.nota = bien ? SIN_VER(t) : "No volvió todo a como estaba. Míralo y usa Ctrl+Z.";
      manda({ tipo: "decision", id: t.id, estado: t.estado });
    });
  } finally { ocupado = null; panel(); }
}
function rechaza(t, motivo) {
  if (t.estado !== "lista") return;
  t.estado = "rechazado";
  const m = typeof motivo === "string" && motivo.trim() ? motivo.trim().slice(0, 400) : undefined;
  fin(t, { ok: false, error: { codigo: "RECHAZADO", texto: m ? "La persona rechazó este cambio: “" + m + "”." : "La persona no quiso aplicar este cambio. Pregúntale qué prefiere antes de insistir.", ...(m ? { motivo: m } : {}) } });
  panel();
}

async function prepara(o) {
  const d = o.datos, t = { id: o.id, titulo: corta(String(d.titulo || (o.accion === "codigo" ? "Programa sin título" : "Cambios")), 90), detalle: d.detalle && corta(String(d.detalle), 400), estado: "lista" };
  if (o.accion === "codigo") { if (typeof d.codigo !== "string" || !d.codigo.trim()) throw new Falla("DATO_MALO", "Falta el programa."); t.tipo = "codigo"; t.fn = compila(d.codigo); t.datos = d.datos; t.pistas = pistas(d.codigo); t.escondido = ESCONDIDO.test(d.codigo); manda({ tipo: "codigo", id: t.id, codigo: d.codigo }); }
  else {
    const cache = new Map();
    if (o.accion === "masivo" ? d.que === "color" : necesitaVars(d.cambios)) await cargaVariables();
    t.tipo = "cambios";
    t.lista = o.accion === "masivo" ? await masivo(d, cache) : d.cambios;
    t.lineas = await conSalto(true, () => planea(t.lista, cache));
    t.cache = cache; t.recienPlaneado = true;
    if (o.accion === "masivo" && !d.titulo) t.titulo = "Cambiar " + d.que + " “" + corta(String(d.de), 30) + "” por “" + corta(String(d.a), 30) + "”";
  }
  tarjetas.push(t); panel();
  if (directo) await aplica(t);
  else { t.recienPlaneado = false; t.cache = undefined; manda({ tipo: "lista", id: t.id, cambios: t.lineas && t.lineas.length }); figma.notify("Hay cambios listos para revisar: " + t.titulo); }
}
async function masivo(d, cache) {
  if (!["texto", "color", "nombre"].includes(d.que)) throw new Falla("DATO_MALO", "Se puede cambiar texto, color o nombre.");
  if (!d.de || d.a === undefined) throw new Falla("DATO_MALO", "Falta qué buscar o por qué cambiarlo.");
  const raiz = await nodo(d.en || "pagina", cache), l = [], cede = respirador(250, 2000, 4);
  if (raiz.type === "PAGE") await raiz.loadAsync();
  const re = d.regex ? compilaRe(d.de, "de") : null;
  const cambia = (s) => (re ? s.replace(new RegExp(re.source, "g"), d.a) : s.split(d.de).join(d.a));
  const buscaDe = String(d.de).toUpperCase();
  await conSalto(!!d.ocultas, async () => {
    const todos = !("children" in raiz) ? [raiz] : (raiz.type === "PAGE" ? [] : [raiz]).concat(d.que === "texto" ? raiz.findAllWithCriteria({ types: ["TEXT"] }) : raiz.findAll(() => true));
    for (let i = 0; i < todos.length; i++) {
      const n = todos[i]; if ((i & 63) === 0) await cede();
      if (d.que === "nombre") { const v = cambia(n.name); if (v !== n.name) { l.push({ id: n.id, nombre: v }); cache.set(n.id, n); } }
      if (d.que === "texto" && n.type === "TEXT") { const v = cambia(n.characters); if (v !== n.characters) { l.push({ id: n.id, texto: v }); cache.set(n.id, n); } }
      if (d.que === "color") for (const k of ["relleno", "borde"]) if (sirve(n, k)) { const v = CAMPOS[k].lee(n); if (v && v.toUpperCase() === buscaDe) { l.push({ id: n.id, [k]: d.a }); cache.set(n.id, n); } }
    }
  });
  if (!l.length) throw new Falla("NADA", "No encontré nada que calce con “" + d.de + "”.");
  return l;
}

// === 05-revisor.js ===
// ---------- revisor de diseño ----------
// Solo avisa. Contraste según WCAG 2.2 AA (1.4.3) y zonas táctiles (2.5.8). Lo que no se puede medir va a “revisar”, nunca a “falla”.
const lum = (c) => { const f = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
const contraste = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const mezcla = (arriba, a, abajo) => ({ r: arriba.r * a + abajo.r * (1 - a), g: arriba.g * a + abajo.g * (1 - a), b: arriba.b * a + abajo.b * (1 - a) });
const cubreB = (b, caja) => !!b && b.x <= caja.x + 0.5 && b.y <= caja.y + 0.5 && b.x + b.width >= caja.x + caja.width - 0.5 && b.y + b.height >= caja.y + caja.height - 0.5;
const tocaB = (b, caja) => !!b && b.x < caja.x + caja.width && caja.x < b.x + b.width && b.y < caja.y + caja.height && caja.y < b.y + b.height;
const FORMA_NO_RECT = new Set(["VECTOR", "ELLIPSE", "STAR", "POLYGON", "BOOLEAN_OPERATION", "LINE"]);
function capasDebajo(n, caja, cajaDe) { // de arriba hacia abajo: rellenos que quedan detrás del texto
  const pila = []; let q = n, duda = null;
  const suma = (x, op) => {
    const fills = "fills" in x ? x.fills : null; if (!Array.isArray(fills) || !fills.length) return;
    if ("blendMode" in x && x.blendMode !== "NORMAL" && x.blendMode !== "PASS_THROUGH") duda = duda || "usa un modo de fusión";
    for (let i = fills.length - 1; i >= 0; i--) {
      const p = fills[i];
      if (p.visible !== false) { if (p.type !== "SOLID") { duda = duda || (p.type === "IMAGE" ? "hay una imagen detrás" : "hay un degradado detrás"); return; } pila.push({ color: p.color, a: (p.opacity === undefined ? 1 : p.opacity) * op }); }
    }
  };
  const entra = (x, op) => { // hermanos dibujados antes, con lo que tengan adentro
    if (x.visible === false) return;
    const b = cajaDe(x); if (!tocaB(b, caja)) return;
    if (x.type === "TEXT") { if (x.characters.trim()) duda = duda || "hay otro texto detrás"; return; }
    const o = op * ("opacity" in x ? x.opacity : 1);
    if ("children" in x) { const ch = x.children; for (let i = ch.length - 1; i >= 0 && !tapado(pila) && !duda; i--) entra(ch[i], o); }
    if (tapado(pila) || duda) return;
    if (cubreB(b, caja)) { if (!FORMA_NO_RECT.has(x.type)) suma(x, o); else duda = duda || "hay un dibujo detrás"; }
    else if ("fills" in x && Array.isArray(x.fills) && x.fills.some((p) => p.visible !== false) && x.type !== "TEXT") duda = duda || "queda a medias sobre otra capa";
  };
  // Opacidad acumulada de cada ancestro para no tratar un contenedor translúcido como fondo sólido opaco.
  const ancestros = [];
  for (let p = q.parent; p && p.type !== "PAGE" && p.type !== "DOCUMENT"; p = p.parent) ancestros.push(p);
  const opAnc = new Array(ancestros.length);
  let opAcum = 1;
  for (let i = ancestros.length - 1; i >= 0; i--) { opAcum *= "opacity" in ancestros[i] ? ancestros[i].opacity : 1; opAnc[i] = opAcum; }
  for (let a = 0; a < ancestros.length; a++) {
    const p = ancestros[a], ch = p.children, i = ch.indexOf(q), opP = opAnc[a];
    for (let k = i - 1; k >= 0 && !tapado(pila) && !duda; k--) entra(ch[k], opP);
    if (tapado(pila) || duda) break;
    if (p.type !== "GROUP") suma(p, opP);
    if (tapado(pila) || duda) break;
    q = p;
  }
  return { pila, duda };
}
const tapado = (pila) => pila.length > 0 && pila[pila.length - 1].a >= 0.999;
function fondo(pila) { let c = null; for (let i = pila.length - 1; i >= 0; i--) { const p = pila[i]; c = c ? mezcla(p.color, p.a, c) : p.a >= 0.999 ? p.color : null; } return c; }
const POR_DEFECTO = /^(Frame|Group|Rectangle|Ellipse|Vector|Line|Polygon|Star|Component|Section|Marco|Grupo|Rectángulo|Elipse|Línea|Sección|Componente) \d+$/;
const APRETABLE = /bot[oó]n|button|\bbtn\b|cerrar|volver|close|\bback\b|pestaña|\btab\b|casilla|checkbox|switch/i;
async function revisa(d) {
  await cargaVariables();
  const raiz = await nodo(d.id || "pagina"), sin = new Set([].concat(d.sin || [])), r = { falla: [], revisar: [], aviso: [] }, total = { falla: 0, revisar: 0, aviso: 0 }, max = Number(d.max) || 60;
  if (raiz.type === "PAGE") await raiz.loadAsync();
  const rutas = new Map(), cajas = new Map(), cede = respirador(250, 2000, 4);
  const cajaDe = (n) => { let b = cajas.get(n.id); if (b === undefined) { b = n.absoluteBoundingBox || null; cajas.set(n.id, b); } return b; };
  const nota = (nivel, regla, n, detalle) => { if (sin.has(regla)) return; total[nivel]++; if (r[nivel].length < max) r[nivel].push({ regla, id: n.id, nombre: corta(n.name, 60), ruta: ruta(n, rutas), detalle }); };
  const usaVariables = nombreVar.size > 0 || (await figma.getLocalPaintStylesAsync()).length > 0, sueltos = new Map(), tactiles = [];
  let paso = 0;
  const visita = async (n, enInstancia, opaco) => {
    if (n.visible === false) return;
    if ((++paso & 63) === 0) await cede();
    const op = opaco * ("opacity" in n ? n.opacity : 1);
    if (op < 0.01) return; // invisible
    if (n.type === "TEXT" && n.characters.trim()) {
      const caja = cajaDe(n);
      if (caja) {
        const { pila, duda } = capasDebajo(n, caja, cajaDe), bg = fondo(pila), vistos = new Set();
        for (const s of n.getStyledTextSegments(["fontSize", "fontWeight", "fills"])) {
          const p = (s.fills || []).filter((x) => x.visible !== false), clave = s.fontSize + "|" + s.fontWeight + "|" + color(p); if (vistos.has(clave) || !s.characters.trim()) continue; vistos.add(clave);
          const grande = s.fontSize >= 24 || (s.fontSize >= 18.66 && s.fontWeight >= 700), pide = grande ? 3 : 4.5;
          if (!p.length) { nota("revisar", "contraste", n, "El texto no tiene color."); continue; }
          if (p.length > 1 || p[0].type !== "SOLID" || duda || !bg) { nota("revisar", "contraste", n, "No lo puedo medir: " + (duda || (!bg ? "no encontré un fondo sólido" : "el texto no es de un solo color")) + "."); continue; }
          const c = contraste(mezcla(p[0].color, (p[0].opacity === undefined ? 1 : p[0].opacity) * op, bg), bg);
          if (c < pide) nota("falla", "contraste", n, "Contraste " + (Math.floor(c * 100) / 100) + ":1, necesita " + pide + ":1 (" + hex(p[0].color) + " sobre " + hex(bg) + ", " + s.fontSize + " px).");
        }
        const real = n.absoluteRenderBounds;
        if (real) {
          let q = n.parent; while (q && !("clipsContent" in q && q.clipsContent)) q = q.type === "PAGE" ? null : q.parent; if (q && q.overflowDirection && q.overflowDirection !== "NONE") q = null; // se desliza
          const m = q && cajaDe(q), fuera = (b) => real.x < b.x - 1 || real.y < b.y - 1 || real.x + real.width > b.x + b.width + 1 || real.y + real.height > b.y + b.height + 1;
          if (m && fuera(m)) nota("falla", "cortado", n, "El texto se sale de “" + corta(q.name, 40) + "” y se corta."); else if (n.textAutoResize === "NONE" && fuera(caja)) nota("aviso", "cortado", n, "El texto se sale de su caja.");
        }
      }
    }
    if (["FRAME", "INSTANCE", "COMPONENT"].includes(n.type) && (APRETABLE.test(n.name) || ("reactions" in n && n.reactions.length))) {
      const caja = cajaDe(n); if (caja) tactiles.push({ n, b: caja });
    }
    if (usaVariables && !enInstancia) for (const k of ["fills", "strokes"]) { const l = n[k]; if (!Array.isArray(l) || !l.length || (k === "fills" && n.fillStyleId) || (k === "strokes" && n.strokeStyleId)) continue; for (const p of l) if (p.type === "SOLID" && p.visible !== false && (p.opacity === undefined || p.opacity > 0.01) && !(p.boundVariables && p.boundVariables.color)) { const h = hex(p.color), x = sueltos.get(h) || { n, veces: 0 }; x.veces++; sueltos.set(h, x); } }
    if (!enInstancia && POR_DEFECTO.test(n.name) && n.type !== "TEXT" && Math.max(n.width, n.height) >= 24) nota("aviso", "nombre", n, "Tiene el nombre por defecto.");
    if ("children" in n) for (const h of n.children) await visita(h, enInstancia || n.type === "INSTANCE", op);
  };
  await conSalto(false, async () => {
    for (const n of raiz.type === "PAGE" ? raiz.children : [raiz]) await visita(n, false, 1);
  });
  for (const { n, b } of tactiles) {
    const w = Math.round(b.width * 10) / 10, h = Math.round(b.height * 10) / 10;
    if (Math.min(w, h) >= 44) continue;
    if (Math.min(w, h) >= 24) { nota("aviso", "tactil", n, w + "×" + h + " px. Para el dedo se recomiendan 44×44 o más."); continue; }
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2, choca = tactiles.some(({ n: o, b: q }) => { if (o === n || esAncestro(o, n) || esAncestro(n, o)) return false; const dx = Math.max(q.x - cx, 0, cx - q.x - q.width), dy = Math.max(q.y - cy, 0, cy - q.y - q.height); return dx * dx + dy * dy < 144; });
    nota(choca ? "falla" : "aviso", "tactil", n, w + "×" + h + " px" + (choca ? ", bajo los 24×24 mínimos y pegado a otro botón." : ". Es chico: se recomiendan 44×44 o más."));
  }
  for (const [h, x] of [...sueltos].sort((a, b) => b[1].veces - a[1].veces)) nota("aviso", "color", x.n, h + " no usa variable ni estilo en " + x.veces + (x.veces === 1 ? " capa." : " capas. Esta es la primera."));
  return { revisado: raiz.name, total, falla: r.falla, revisar: r.revisar, aviso: r.aviso };
}
const esAncestro = (a, n) => { let q = n.parent; while (q) { if (q === a) return true; q = q.parent; } return false; };

// === 06-mensajes.js ===
// ---------- mensajes ----------
const LECTURA = { leer: lee, resumen, tokens, foto, revisar: (d) => revisa(d), ver: async (d) => { const l = await nodos([].concat(d.id)); figma.currentPage.selection = l; figma.viewport.scrollAndZoomIntoView(l); return { seleccion: l.map((n) => n.id) }; } };
let turno = Promise.resolve();
async function atiende(o) {
  try {
    if (LECTURA[o.accion]) manda({ tipo: "fin", id: o.id, r: { ok: true, resultado: await LECTURA[o.accion](o.datos || {}) } });
    else if (["cambios", "codigo", "masivo"].includes(o.accion)) await prepara(o);
    else throw new Falla("DATO_MALO", "No conozco la acción “" + o.accion + "”.");
  } catch (e) { manda({ tipo: "fin", id: o.id, r: error(e) }); }
}
figma.showUI(__html__, { width: 360, height: 520, themeColors: true });
figma.skipInvisibleInstanceChildren = false;
figma.on("currentpagechange", () => { vigila(); panel(); });
try { figma.on("stylechange", alCambiarEstilo); } catch (_) {}
vigila();
figma.ui.onmessage = (m) => {
  if (m.tipo === "cedido") { const f = cedidos.get(m.n); cedidos.delete(m.n); if (f) f(); return; }
  if (m.tipo === "hola") return panel();
  if (m.tipo === "directo") { if (!ocupado) directo = !!m.v; return panel(); }
  if (m.tipo === "seguir") { seguir = !!m.v; return panel(); }
  if (m.tipo === "mini") { try { figma.ui.resize(360, m.v ? 52 : 520); } catch (_) {} return; }
  if (m.tipo === "enfoca") {
    const listaIds = Array.isArray(m.ids) ? m.ids : m.id ? [m.id] : [];
    Promise.all(listaIds.map((id) => figma.getNodeByIdAsync(String(id)))).then((ns) => {
      const vivos = ns.filter((n) => n && !n.removed && n.type !== "PAGE" && n.type !== "DOCUMENT" && paginaDe(n) === figma.currentPage);
      if (!vivos.length) return;
      try { figma.viewport.scrollAndZoomIntoView(vivos); } catch (_) {}
    }).catch(() => {});
    return;
  }
  if (m.tipo === "orden") {
    if (m.vence && Date.now() > m.vence) return manda({ tipo: "fin", id: m.id, r: { ok: false, error: { codigo: "VENCIDA", texto: "La orden llegó tarde y no se ejecutó." } } });
    if (LECTURA[m.accion]) atiende(m); else turno = turno.then(() => atiende(m));
    return;
  } // leer no hace fila detrás de un programa largo; vence se revisa al llegar, no tras esperar en turno
  const t = tarjetas.find((x) => x.id === m.id); if (!t) return;
  if (m.tipo === "suelta") { if (t.suelta && t.estado === "corriendo") t.suelta(); return; }
  if (ocupado) return;
  turno = turno.then(() => ({ aplica: () => aplica(t), rechaza: () => rechaza(t, m.motivo), conserva: () => decide(t, true), descarta: () => decide(t, false, m.motivo), deshace: () => deshaceUltima(t) }[m.tipo] || (() => {}))()).catch((e) => { ocupado = null; t.nota = e.message; panel(); });
};
