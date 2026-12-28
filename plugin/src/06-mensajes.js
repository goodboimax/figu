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
