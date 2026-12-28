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
