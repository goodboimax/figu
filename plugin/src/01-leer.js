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
