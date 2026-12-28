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
