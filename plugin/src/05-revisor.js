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
