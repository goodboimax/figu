import test from "node:test"; import assert from "node:assert/strict"; import { simula, solido } from "./figma-simulado.js";
const base = (o) => { const m = simula(o); m.v = m.variable("Tinta", "#111111"); m.marco = m.pon("FRAME", "Pantalla", { w: 400, h: 800, fills: solido("#FFFFFF") }); m.texto = m.pon("TEXT", "Título", { w: 200, h: 30, x: 20, y: 40, characters: "Hola", fills: solido("#111111"), fontSize: 20 }, m.marco); m.boton = m.pon("FRAME", "Botón pagar", { w: 120, h: 40, x: 20, y: 100, fills: solido("#FF0000") }, m.marco); m.figma.commitUndo(); return m; };

test("leer: ficha, profundidad, búsqueda y corte", async () => {
  const m = base(); let r = (await m.orden("leer", { id: m.marco.id })).resultado;
  assert.equal(r.capas[0].hijos.length, 2); assert.equal(r.capas[0].hijos[0].texto, "Hola"); assert.equal(r.capas[0].relleno, "#FFFFFF"); assert.deepEqual(r.capas[0].hijos[0].caja, [20, 40, 200, 30]);
  r = (await m.orden("leer", { id: "pagina", texto: "^hol" })).resultado; assert.equal(r.total, 1); assert.equal(r.capas[0].ruta, "Pantalla");
  r = (await m.orden("leer", { id: "pagina", hondo: 5, max: 2 })).resultado; assert.equal(r.cortado, true);
  assert.equal((await m.orden("leer", { id: "9:9" })).error.codigo, "NO_EXISTE"); assert.equal((await m.orden("leer", {})).error.codigo, "SELECCION");
});
test("resumen y foto", async () => {
  const m = base(), r = (await m.orden("resumen")).resultado; assert.equal(r.variables[0].variables[0].nombre, "Tinta"); assert.equal(r.variables[0].variables[0].valores[0], "#111111");
  const f = (await m.orden("foto", { id: [m.marco.id], escala: 100 })).resultado.fotos[0]; assert.match(Buffer.from(f.base64, "base64").toString(), /^PNG Pantalla 10$/); assert.ok(f.nota);
});
test("nada se escribe sin que la persona apriete, y la tarjeta muestra antes y después", async () => {
  const m = base(), antes = m.foto(), id = await m.orden("cambios", { titulo: "Prueba", cambios: [{ id: m.texto.id, texto: "Chao", relleno: "var:Tinta" }, { id: m.boton.id, borrar: true }] });
  assert.equal(m.foto(), antes); const t = m.panel().tarjetas[0]; assert.equal(t.estado, "lista"); assert.deepEqual(t.lineas.map((l) => [l.que, l.campo, l.antes, l.despues]), [["borra", "capa", "FRAME con 0 capas", null], ["cambia", "texto", "Hola", "Chao"], ["cambia", "relleno", "#111111", "var:Tinta"]]);
  await m.aprieta(id, "aplica", "hecho"); assert.equal(m.texto.characters, "Chao"); assert.equal(m.boton.removed, true); const r = m.fin(id).r; assert.equal(r.comprobado, true); assert.equal(r.cambios, 3);
  await m.aprieta(id, "deshace", "deshecho"); assert.equal(m.foto(), antes, "un solo deshacer lo devuelve todo");
});
test("rechazar no cambia nada y avisa", async () => { const m = base(), antes = m.foto(), id = await m.orden("cambios", { cambios: [{ id: m.texto.id, x: 5 }] }); await m.aprieta(id, "rechaza", "rechazado"); assert.equal(m.foto(), antes); assert.equal(m.fin(id).r.error.codigo, "RECHAZADO"); });
test("si alguien edita antes de aplicar, no se pisa: pide revisar de nuevo", async () => {
  const m = base(), id = await m.orden("cambios", { cambios: [{ id: m.texto.id, x: 99 }] }); m.texto.x = 33;
  m.dile({ tipo: "aplica", id }); const t = await m.hasta(() => m.panel().tarjetas.find((x) => x.nota), "nota"); assert.equal(t.estado, "lista"); assert.equal(t.lineas[0].antes, 33); assert.equal(m.texto.x, 33); assert.equal(m.fin(id), undefined);
  await m.aprieta(id, "aplica", "hecho"); assert.equal(m.texto.x, 99);
});
test("si falla a la mitad, vuelve atrás y lo dice", async () => {
  const m = base(), antes = m.foto(), id = await m.orden("cambios", { cambios: [{ id: m.texto.id, x: 99 }, { crear: "marco", como: "$a", dentroDe: m.marco.id }, { id: m.boton.id, opacidad: 0.5 }] }); m.rompe((n, k) => k === "opacity");
  await m.aprieta(id, "aplica", "fallo"); m.rompe(null); assert.equal(m.foto(), antes); const e = m.fin(id).r.error; assert.equal(e.revertido, true);
});
test("crear, meter adentro, svg, componente e instancia", async () => {
  const m = base(), id = await m.orden("cambios", { cambios: [{ crear: "marco", como: "$c", dentroDe: m.marco.id, nombre: "Aviso", x: 1, y: 2, ancho: 300, alto: 60, relleno: "#FFF4C2/50", radio: 12 }, { crear: "texto", dentroDe: "$c", texto: "Falta poco", letra: 16, fuente: "Inter/Bold" }, { crear: "svg", dentroDe: "$c", svg: '<svg width="10" height="12"></svg>', x: 4 }, { crear: "componente", de: m.boton.id, como: "$k" }, { crear: "instancia", de: "$k", dentroDe: "$c" }] });
  await m.aprieta(id, "aplica", "hecho"); const c = m.marco.children.find((n) => n.name === "Aviso"); assert.deepEqual(c.children.map((n) => n.type), ["TEXT", "FRAME", "INSTANCE"]); assert.equal(c.fills[0].opacity, 0.5); assert.equal(c.children[0].fontSize, 16); assert.equal(c.children[0].fontName.style, "Bold"); assert.equal(m.fin(id).r.creados.$c, c.id);
});
test("datos malos se rechazan antes de molestar a la persona", async () => {
  const m = base(), n = () => m.panel().tarjetas.length, malo = async (c) => (await m.orden("cambios", { cambios: c })).error.codigo;
  assert.equal(await malo([{ id: m.texto.id, colorcito: 1 }]), "DATO_MALO"); assert.equal(await malo([{ id: m.boton.id, texto: "x" }]), "DATO_MALO"); assert.equal(await malo([{ id: m.texto.id, relleno: "rojo" }]), "DATO_MALO"); assert.equal(await malo([{ id: m.texto.id, relleno: "var:NoHay" }]), "NO_EXISTE"); assert.equal(await malo([{ id: "$x", x: 1 }]), "DATO_MALO"); assert.equal(await malo([]), "DATO_MALO"); assert.equal(await malo([{ id: "7:7", x: 1 }]), "NO_EXISTE"); assert.equal(n(), 0);
});
test("dice la verdad cuando algo no quedó como se pidió", async () => { const m = base(); const o = m.texto.resize; m.texto.resize = (w, h) => o(w / 2, h); const id = await m.orden("cambios", { cambios: [{ id: m.texto.id, ancho: 90 }] }); await m.aprieta(id, "aplica", "hecho"); const r = m.fin(id).r; assert.equal(r.comprobado, false); assert.deepEqual(r.distintos, [{ id: m.texto.id, nombre: "Título", campo: "ancho", pedido: 90, quedo: 45 }]); });
test("cambio masivo de texto, color y nombre", async () => {
  const m = base(); let id = await m.orden("masivo", { que: "color", de: "#ff0000", a: "var:Tinta" }); assert.equal(m.panel().tarjetas[0].total, 1); await m.aprieta(id, "aplica", "hecho"); assert.equal(m.boton.fills[0].boundVariables.color.id, m.v.id);
  id = await m.orden("masivo", { que: "nombre", de: "^Bot(.)n", a: "Bt$1n", regex: true }); await m.aprieta(id, "aplica", "hecho"); assert.equal(m.boton.name, "Btón pagar"); assert.equal((await m.orden("masivo", { que: "texto", de: "zzz", a: "y" })).error.codigo, "NADA");
});
for (const sinAsyncFunction of [false, true]) test("programa: aprobar, revisar y conservar o descartar" + (sinAsyncFunction ? " (sin AsyncFunction)" : ""), async () => {
  const m = base({ sinAsyncFunction }), antes = m.foto(), codigo = "const n = await ayuda.nodo(datos.id); n.x = 77; const f = figma.createFrame(); console.log('hola', {a:1}); return { n, lista: [1, undefined] };";
  let id = await m.orden("codigo", { titulo: "Mover", codigo, datos: { id: m.texto.id } }); assert.equal(m.foto(), antes); assert.match(m.ventana.find((x) => x.tipo === "codigo").codigo, /createFrame/);
  await m.aprieta(id, "aplica", "por_confirmar"); let r = m.fin(id).r; assert.deepEqual(r.detectado, { creadas: 1, borradas: 0, cambiadas: 1 }); assert.deepEqual(r.registro, ['hola {"a":1}']); assert.equal(r.resultado.n.nombre, "Título"); assert.equal(m.texto.x, 77);
  await m.aprieta(id, "descarta", "descartado"); assert.equal(m.foto(), antes);
  id = await m.orden("codigo", { titulo: "Mover", codigo, datos: { id: m.texto.id } }); await m.aprieta(id, "aplica", "por_confirmar"); await m.aprieta(id, "conserva", "hecho"); assert.equal(m.texto.x, 77); await m.aprieta(id, "deshace", "deshecho"); assert.equal(m.foto(), antes);
});
test("programa que falla: deshace lo que alcanzó; si no compila, ni aparece", async () => {
  const m = base(), antes = m.foto(), id = await m.orden("codigo", { codigo: "figma.createFrame(); (await ayuda.nodo('" + m.texto.id + "')).x = 3; ayuda.pide(false, 'No es la pantalla')" }); await m.aprieta(id, "aplica", "fallo"); assert.equal(m.foto(), antes); const e = m.fin(id).r.error; assert.equal(e.codigo, "NO_CALZA"); assert.equal(e.revertido, true);
  assert.equal((await m.orden("codigo", { codigo: "const = 3" })).error.codigo, "CODIGO_MALO"); assert.equal(m.panel().tarjetas.length, 1);
});
test("un programa pendiente frena al siguiente, y las lecturas siguen", async () => {
  const m = base(), a = await m.orden("codigo", { codigo: "figma.createFrame()" }); await m.aprieta(a, "aplica", "por_confirmar"); const b = await m.orden("cambios", { cambios: [{ id: m.texto.id, x: 9 }] }); m.dile({ tipo: "aplica", id: b }); await m.hasta(() => m.panel().tarjetas.find((x) => x.id === b && x.nota), "nota"); assert.equal(m.texto.x, 20); assert.ok((await m.orden("leer", { id: m.marco.id })).ok); await m.aprieta(a, "conserva", "hecho"); await m.aprieta(b, "aplica", "hecho"); assert.equal(m.texto.x, 9);
});
test("modo directo: solo lo enciende la persona, y aplica sin preguntar", async () => {
  const m = base(); m.dile({ tipo: "orden", id: "z", accion: "directo", datos: { v: true } }); await m.hasta(() => m.fin("z"), "z"); assert.equal(m.fin("z").r.ok, false); assert.equal(m.panel().directo, false);
  m.dile({ tipo: "directo", v: true }); m.dile({ tipo: "orden", id: "d", accion: "cambios", datos: { cambios: [{ id: m.texto.id, x: 1 }] } }); await m.hasta(() => m.fin("d"), "d"); assert.equal(m.fin("d").r.estado, "hecho"); assert.equal(m.texto.x, 1);
});
test("una orden vencida no se ejecuta", async () => { const m = base(); m.dile({ tipo: "directo", v: true }); m.dile({ tipo: "orden", id: "v", accion: "cambios", vence: Date.now() - 1, datos: { cambios: [{ id: m.texto.id, x: 1 }] } }); await m.hasta(() => m.fin("v"), "v"); assert.equal(m.fin("v").r.error.codigo, "VENCIDA"); assert.equal(m.texto.x, 20); });
test("revisor: contraste, transparencia, imagen, táctil, cortado, color y nombre", async () => {
  const m = base(), r0 = (await m.orden("revisar", { id: m.marco.id })).resultado; assert.equal(r0.total.falla, 0); assert.ok(r0.aviso.some((x) => x.regla === "tactil" && /120×40/.test(x.detalle))); assert.ok(r0.aviso.some((x) => x.regla === "color" && /#FF0000/.test(x.detalle)));
  m.pon("TEXT", "Gris", { w: 100, h: 20, x: 20, y: 200, characters: "bajo", fills: solido("#999999"), fontSize: 14 }, m.marco); m.pon("TEXT", "Casi", { w: 100, h: 20, x: 20, y: 230, characters: "borde", fills: solido("#767676"), fontSize: 14 }, m.marco); m.pon("TEXT", "Grande", { w: 100, h: 30, x: 20, y: 260, characters: "ok", fills: solido("#949494"), fontSize: 24 }, m.marco);
  m.pon("RECTANGLE", "Velo", { w: 400, h: 50, x: 0, y: 300, fills: solido("#000000", 0.5) }, m.marco); m.pon("TEXT", "Sobre velo", { w: 100, h: 20, x: 20, y: 310, characters: "x", fills: solido("#FFFFFF"), fontSize: 14 }, m.marco);
  m.pon("RECTANGLE", "Foto", { w: 400, h: 50, x: 0, y: 400, fills: [{ type: "IMAGE", visible: true }] }, m.marco); m.pon("TEXT", "Sobre foto", { w: 100, h: 20, x: 20, y: 410, characters: "x", fills: solido("#FFFFFF"), fontSize: 14 }, m.marco);
  m.pon("TEXT", "Fuera", { w: 100, h: 20, x: 350, y: 500, characters: "se sale", fills: solido("#111111"), fontSize: 14 }, m.marco); m.pon("FRAME", "Frame 12", { w: 50, h: 50, x: 0, y: 600 }, m.marco);
  m.pon("FRAME", "btn a", { w: 20, h: 20, x: 200, y: 700 }, m.marco); m.pon("FRAME", "btn b", { w: 20, h: 20, x: 221, y: 700 }, m.marco);
  const r = (await m.orden("revisar", { id: m.marco.id })).resultado, de = (n, g) => r[n].filter((x) => x.regla === g).map((x) => x.nombre);
  assert.deepEqual(de("falla", "contraste"), ["Gris", "Sobre velo"]); assert.deepEqual(de("revisar", "contraste"), ["Sobre foto"]); assert.deepEqual(de("falla", "cortado"), ["Fuera"]); assert.deepEqual(de("falla", "tactil"), ["btn a", "btn b"]); assert.deepEqual(de("aviso", "nombre"), ["Frame 12"]);
  assert.equal((await m.orden("revisar", { id: m.marco.id, sin: ["contraste"] })).resultado.revisar.length, 0);
});

// ---------- una prueba por cada falla que encontró la revisión del 28-12-2026 ----------
const programa = async (m, codigo, datos) => { const id = await m.orden("codigo", { codigo, datos }); await m.aprieta(id, "aplica"); await m.hasta(() => m.fin(id), "fin"); return id; };
const de = (m, id) => m.panel().tarjetas.find((t) => t.id === id);
test("1. Descartar y Deshacer nunca se llevan lo que la persona editó después", async () => {
  const m = base(); let id = await programa(m, "(await ayuda.nodo(datos)).x = 50", m.texto.id); assert.equal(de(m, id).estado, "por_confirmar"); m.boton.y = 555; await m.quieto(); assert.equal(de(m, id).trabada, true); assert.ok(de(m, id).nota);
  for (let i = 0; i < 3; i++) { m.dile({ tipo: "descarta", id }); await new Promise((ok) => setTimeout(ok, 300)); } assert.equal(m.boton.y, 555); assert.equal(de(m, id).estado, "por_confirmar"); await m.aprieta(id, "conserva", "hecho"); assert.equal(m.texto.x, 50); assert.equal(de(m, id).puedeDeshacer, undefined);
  id = await m.orden("cambios", { cambios: [{ id: m.texto.id, x: 7 }] }); await m.aprieta(id, "aplica", "hecho"); assert.equal(de(m, id).puedeDeshacer, true); m.boton.y = 600; await m.quieto(); assert.equal(de(m, id).puedeDeshacer, undefined); m.dile({ tipo: "deshace", id }); await new Promise((ok) => setTimeout(ok, 300)); assert.equal(m.boton.y, 600); assert.equal(m.texto.x, 7);
});
test("2. Si no alcanzó a cambiar nada, no deshace el último paso de la persona", async () => {
  const m = base(); m.boton.y = 300; m.figma.commitUndo(); m.boton.y = 400; await m.quieto(); const id = await m.orden("cambios", { cambios: [{ id: m.texto.id, fuente: "NoExiste" }] }); await m.aprieta(id, "aplica", "fallo"); assert.equal(m.fin(id).r.error.revertido, true); assert.equal(m.boton.y, 400);
  await programa(m, "throw new Error('nada')"); assert.equal(m.boton.y, 400); const r = await m.orden("cambios", { cambios: [{ id: m.texto.id, x: 20, texto: "Hola" }] }); assert.equal(r.error.codigo, "NADA");
});
test("4. Relee también lo creado: en auto layout avisa que x no quedó", async () => {
  const m = base(); m.marco._.layoutMode = "VERTICAL"; const id = await m.orden("cambios", { cambios: [{ crear: "marco", dentroDe: m.marco.id, x: 16, ancho: 50 }] }); assert.match(de(m, id).lineas[0].nota, /x 16, ancho 50/); await m.aprieta(id, "aplica", "hecho"); const r = m.fin(id).r; assert.equal(r.comprobado, false); assert.deepEqual(r.distintos.map((x) => [x.campo, x.pedido, x.quedo]), [["x", 16, 0]]);
});
test("5. Lo que no se puede contar se dice, y se puede descartar", async () => {
  const m = base(), id = await programa(m, "figma.variables.createVariable; return 1"); assert.equal(de(m, id).estado, "por_confirmar"); assert.match(m.fin(id).r.nota, /variables/); await m.aprieta(id, "descarta", "descartado");
  const b = await programa(m, "return 2"); assert.equal(m.fin(b).r.estado, "hecho"); assert.match(m.fin(b).r.nota, /No detecté/); const c = await programa(m, "\n\nthrow new Error('x')"); assert.equal(m.fin(c).r.error.revertido, undefined); assert.equal(m.fin(c).r.error.donde, "línea 3");
});
test("5b. Un programa no maneja el deshacer ni la ventana", async () => {
  const m = base(), antes = m.foto(), id = await programa(m, "const n = await ayuda.nodo(datos); n.x = 1; figma.commitUndo(); n.y = 1; return typeof figma.ui", m.texto.id); assert.equal(m.fin(id).r.resultado, "undefined"); await m.aprieta(id, "descarta", "descartado"); assert.equal(m.foto(), antes);
});
test("6. Falla a medias: cuenta el intento que falló, y si Figma no deshace, lo dice", async () => {
  let m = base(); m.marco._.layoutMode = "VERTICAL"; assert.equal((await m.orden("cambios", { cambios: [{ id: m.marco.id, margen: "10 20" }] })).error.codigo, "DATO_MALO"); for (const c of [{ x: "5" }, { opacidad: 5 }, { visible: "no" }, { ancho: 0 }]) assert.equal((await m.orden("cambios", { cambios: [{ id: m.texto.id, ...c }] })).error.codigo, "DATO_MALO");
  const antes = m.foto(); let id = await m.orden("cambios", { cambios: [{ id: m.marco.id, margen: 10 }] }); m.rompe((n, k) => k === "paddingBottom"); await m.aprieta(id, "aplica", "fallo"); m.rompe(null); assert.equal(m.foto(), antes); assert.equal(m.fin(id).r.error.revertido, true);
  m = base({ sinDeshacer: true }); id = await m.orden("cambios", { cambios: [{ crear: "marco" }, { id: m.texto.id, opacidad: 0.5 }] }); m.rompe((n, k) => k === "opacity"); await m.aprieta(id, "aplica", "fallo"); assert.equal(m.fin(id).r.error.revertido, false); assert.match(de(m, id).nota, /a medias/);
  m.rompe(null); id = await programa(m, "figma.createFrame()"); m.dile({ tipo: "descarta", id }); await m.hasta(() => de(m, id).nota && /No volvió/.test(de(m, id).nota), "aviso"); assert.equal(de(m, id).estado, "por_confirmar");
});
test("7. Si cambia lo de adentro, hay que volver a mirar antes de borrar", async () => { const m = base(), id = await m.orden("cambios", { cambios: [{ id: m.marco.id, borrar: true }] }); m.texto._.characters = "Importante"; m.dile({ tipo: "aplica", id }); await m.hasta(() => de(m, id).nota, "nota"); assert.equal(m.marco.removed, false); });
test("8. Un programa no enciende el modo directo", async () => { const m = base(); await programa(m, "try { globalThis.__f.ui.onmessage({ tipo: 'directo', v: true }) } catch (e) {} return figma.ui === undefined"); assert.equal(m.panel().directo, false); });
test("9. Un programa colgado no frena las lecturas, y se puede soltar", async () => {
  const m = base(), id = await m.orden("codigo", { codigo: "await new Promise(() => {})" }); m.dile({ tipo: "aplica", id }); await m.hasta(() => de(m, id).estado === "corriendo", "corriendo"); assert.ok((await m.orden("leer", { id: m.marco.id })).ok); m.dile({ tipo: "suelta", id }); const real = Date.now; Date.now = () => real() + 0; const t0 = real(); Date.now = () => t0 + (real() - t0) * 40; try { await m.hasta(() => m.fin(id), "fin"); } finally { Date.now = real; } assert.equal(m.fin(id).r.error.codigo, "SOLTADO"); assert.equal(m.fin(id).r.error.revertido, false);
  const a = await programa(m, "figma.createFrame()"); m.dile({ tipo: "directo", v: true }); m.dile({ tipo: "orden", id: "q", accion: "cambios", datos: { cambios: [{ id: m.texto.id, x: 3 }] } }); await m.hasta(() => m.fin("q"), "q"); assert.equal(m.fin("q").r.error.codigo, "OCUPADO"); await m.aprieta(a, "conserva", "hecho");
});
test("13. El revisor no inventa fallas", async () => {
  const m = base(); m.pon("TEXT", "Otro", { w: 200, h: 60, x: 20, y: 200, characters: "abajo", fills: solido("#111111") }, m.marco); m.pon("TEXT", "Encima", { w: 50, h: 20, x: 30, y: 210, characters: "arriba", fills: solido("#111111") }, m.marco); m.pon("TEXT", "Invisible", { w: 50, h: 20, x: 30, y: 300, characters: "nada", opacity: 0, fills: solido("#FFFFFF") }, m.marco);
  const s = m.pon("FRAME", "Lista que se desliza", { w: 300, h: 100, x: 0, y: 400, overflowDirection: "VERTICAL", fills: solido("#FFFFFF") }, m.marco); m.pon("TEXT", "Más abajo", { w: 100, h: 20, x: 10, y: 150, characters: "sigue", fills: solido("#111111") }, s);
  const r = (await m.orden("revisar", { id: m.marco.id })).resultado; assert.equal(r.total.falla, 0, JSON.stringify(r.falla)); assert.ok(r.revisar.some((x) => x.nombre === "Encima"));
});

test("Cancelar detiene el programa en su próximo respiro y deshace todo lo que hizo", async () => {
  const m = base(), antes = m.foto(), id = await m.orden("codigo", { codigo: "for (let i = 0; i < 100000; i++) { figma.createFrame(); const f = Date.now() + 40; while (Date.now() < f); await ayuda.respira(); }" }); m.dile({ tipo: "aplica", id }); await m.hasta(() => m.pagina.children.length > 20, "avance"); m.dile({ tipo: "suelta", id }); await m.hasta(() => m.fin(id), "fin");
  const r = m.fin(id).r; assert.equal(r.error.codigo, "CANCELADO"); assert.equal(r.error.revertido, true); assert.equal(m.foto(), antes); const n = m.pagina.children.length; await m.quieto(); assert.equal(m.pagina.children.length, n, "no sigue escribiendo");
});
test("si deshacer falla, igual se siguen notando las ediciones de la persona", async () => {
  const m = base(), id = await programa(m, "figma.createFrame()"), t = m.figma.triggerUndo; m.figma.triggerUndo = () => { throw new Error("no se pudo"); }; m.dile({ tipo: "descarta", id }); await m.hasta(() => /no se pudo/.test(de(m, id).nota || ""), "nota"); m.figma.triggerUndo = t; m.boton.y = 777; await m.quieto(); assert.equal(de(m, id).trabada, true);
});
test("respuestas cortas: sin repetir el nombre ni mandar lo que no se pidió", async () => {
  const m = base(); m.texto._.name = "Hola"; let c = (await m.orden("leer", { id: "pagina", tipo: ["TEXT"], campos: ["texto"] })).resultado.capas[0]; assert.deepEqual(Object.keys(c).sort(), ["id", "ruta", "texto"]); c = (await m.orden("leer", { id: "pagina", tipo: ["TEXT"], campos: ["texto", "caja"] })).resultado.capas[0]; assert.ok(c.caja); c = (await m.orden("leer", { id: m.texto.id })).resultado.capas[0]; assert.ok(c.caja && c.tipo);
});

test("las pausas se espacian cuando salen caras, y siguen dejando cancelar", async () => {
  const m = base(); let pausas = 0; const manda = m.figma.ui.postMessage; let lento = false; m.figma.ui.postMessage = (x) => { if (x.tipo === "cede" && lento) { pausas++; const f = Date.now() + 100; while (Date.now() < f); } return manda(x); };
  const id = await m.orden("codigo", { codigo: "const t = Date.now(); let n = 0; while (Date.now() - t < 2000) { n++; const f = Date.now() + 5; while (Date.now() < f); await ayuda.respira(); } return n" }); lento = true; m.dile({ tipo: "aplica", id }); await m.hasta(() => m.fin(id), "fin"); lento = false;
  assert.ok(pausas > 1 && pausas < 20, "pausas: " + pausas); assert.equal(m.fin(id).r.ok, true);
});

test("variables con /número (var:Gray/500) funcionan y transparencia >100 se rechaza", async () => {
  const m = base(); const g500 = m.variable("Gray/500", "#888888");
  const id = await m.orden("cambios", { cambios: [{ id: m.boton.id, relleno: "var:Gray/500" }] });
  await m.aprieta(id, "aplica", "hecho"); assert.equal(m.boton.fills[0].boundVariables.color.id, g500.id); assert.equal(m.fin(id).r.comprobado, true);
  assert.equal((await m.orden("cambios", { cambios: [{ id: m.boton.id, relleno: "#FF0000/200" }] })).error.codigo, "DATO_MALO");
});

test("bordes de planea, margen, ayuda.pinturas y vencimiento en cola", async () => {
  const m = base(); m.marco._.layoutMode = "VERTICAL";
  assert.equal((await m.orden("cambios", { cambios: [{ crear: "marco", como: "$a" }, { id: "$a", borrar: true }] })).error.codigo, "DATO_MALO");
  assert.equal((await m.orden("cambios", { cambios: [{ id: m.marco.id, margen: "" }] })).error.codigo, "DATO_MALO");
  let id = await m.orden("cambios", { cambios: [{ id: m.marco.id, margen: "10  20 30 40" }] });
  await m.aprieta(id, "aplica", "hecho"); assert.equal(m.fin(id).r.comprobado, true);
  // ayuda.pinturas funciona incluso sin haber corrido leer/resumen antes
  const p = await programa(m, "const n = await ayuda.nodo(datos); n.fills = ayuda.pinturas('var:Tinta'); return ayuda.color(n.fills)", m.boton.id);
  assert.equal(m.fin(p).r.resultado, "var:Tinta"); await m.aprieta(p, "conserva", "hecho");
  // masivo sobre un nodo hoja (TEXT) no crashea
  id = await m.orden("masivo", { que: "texto", de: "Hola", a: "Wena", en: m.texto.id });
  await m.aprieta(id, "aplica", "hecho"); assert.equal(m.texto.characters, "Wena");
});

test("tocar estilos o variables vía proxy marca escondido y pide confirmar", async () => {
  const m = base();
  const id = await programa(m, "await figma.getLocalTextStylesAsync(); return 1");
  assert.equal(de(m, id).estado, "por_confirmar");
  await m.aprieta(id, "descarta", "descartado");
});

test("conSalto concurrente restaura skipInvisibleInstanceChildren a false (incluye --ocultas y programas)", async () => {
  const m = base();
  assert.equal(m.figma.skipInvisibleInstanceChildren, false);
  const [a, b, c] = await Promise.all([
    m.orden("leer", { id: "pagina", tipo: ["TEXT"] }),
    m.orden("leer", { id: "pagina", tipo: ["TEXT"], ocultas: true }),
    m.orden("resumen"),
  ]);
  assert.equal(a.ok, true); assert.equal(b.ok, true); assert.equal(c.ok, true);
  assert.equal(m.figma.skipInvisibleInstanceChildren, false);
  // Cruzar una lectura normal con un programa también restaura false
  const pLectura = m.orden("leer", { id: "pagina", tipo: ["TEXT"] });
  const pid = await programa(m, "return figma.skipInvisibleInstanceChildren");
  const rLectura = await pLectura;
  assert.equal(rLectura.ok, true);
  assert.equal(m.fin(pid).r.resultado, false, "un programa nunca corre con skipInvisibleInstanceChildren en true");
  assert.equal(m.figma.skipInvisibleInstanceChildren, false);
  await m.aprieta(pid, "descarta", "descartado").catch(() => {});
});

test("un cambio que falla sin escribir nada nunca deshace la última edición humana", async () => {
  const m = base();
  m.texto.y = 777; // edición previa de la persona
  const id = await m.orden("cambios", { cambios: [{ id: m.boton.id, opacidad: 0.5 }] });
  m.rompe((n, k) => k === "opacity");
  await m.aprieta(id, "aplica", "fallo");
  m.rompe(null);
  assert.equal(m.texto.y, 777, "no debe deshacer ediciones previas de la persona si no escribió nada");
});

test("programa que accede a otra página no vigilada pide confirmar, y si falla tras stylechange deshace", async () => {
  const m = base();
  const otra = new m.N("PAGE", "Otra"); otra.id = "0:2"; m.todos.set("0:2", otra); m.figma.root.children.push(otra);
  const lejano = m.pon("FRAME", "Lejano", { w: 50, h: 50 }, otra);
  const id = await programa(m, `const n = await figma.getNodeByIdAsync("${lejano.id}"); n.x = 12; return n.id`);
  assert.equal(de(m, id).estado, "por_confirmar", "tocar nodo de otra página no vigilada debe pedir confirmar");
  await m.aprieta(id, "descarta", "descartado");
  // Programa que emite stylechange y luego falla debe intentar deshacer (revertido !== undefined)
  const pFail = await m.orden("codigo", { codigo: "await ayuda.respira(); throw new Error('boom')" });
  m.dile({ tipo: "aplica", id: pFail });
  await m.hasta(() => de(m, pFail) && de(m, pFail).estado === "corriendo", "corriendo fail");
  m.emite("stylechange", { styleChanges: [{ type: "STYLE_PROPERTY_CHANGE", origin: "LOCAL" }] });
  await m.hasta(() => m.fin(pFail), "fin pFail");
  assert.equal(m.fin(pFail).r.error.revertido, true, "si cambió estilos antes de fallar debe deshacer");
});

test("panel pone borrados primero, entrega >200 cambios y no trunca texto ni svg al crear", async () => {
  const m = base(); const lista = [];
  for (let i = 0; i < 210; i++) { const f = m.pon("FRAME", "F" + i, { w: 10, h: 10 }, m.marco); lista.push({ id: f.id, x: i + 1 }); }
  lista.push({ id: m.boton.id, borrar: true });
  const textoLargo = "Este texto tiene exactamente sesenta y siete caracteres para probar";
  const svgStr = '<svg width="12" height="12"><rect width="12" height="12"/></svg>';
  lista.push({ crear: "texto", dentroDe: m.marco.id, texto: textoLargo });
  lista.push({ crear: "svg", dentroDe: m.marco.id, svg: svgStr });
  m.figma.commitUndo();
  const id = await m.orden("cambios", { cambios: lista });
  const t = de(m, id);
  assert.equal(t.lineas.length, 213); assert.equal(t.borrados, 1); assert.equal(t.lineas[0].que, "borra");
  const lineaTexto = t.lineas.find((l) => l.que === "crea" && l.campo === "texto");
  const lineaSvg = t.lineas.find((l) => l.que === "crea" && l.campo === "svg");
  assert.ok(lineaTexto.nota.includes(textoLargo), "el texto creado debe aparecer completo");
  assert.ok(lineaSvg.nota.includes(svgStr), "el svg creado debe aparecer en la tarjeta");
});

test("stylechange manual bloquea Descartar y en programa marca escondido (por_confirmar)", async () => {
  const m = base();
  const id = await programa(m, "figma.createFrame()");
  assert.equal(de(m, id).estado, "por_confirmar");
  m.emite("stylechange", { styleChanges: [{ type: "STYLE_PROPERTY_CHANGE", origin: "LOCAL" }] });
  assert.equal(de(m, id).trabada, true);
  await m.aprieta(id, "conserva", "hecho");
  // Programa que cambia un estilo (emite stylechange mientras corre) debe pedir Conservar/Descartar
  const p2 = await m.orden("codigo", { codigo: "await ayuda.respira(); return 1" });
  m.dile({ tipo: "aplica", id: p2 });
  await m.hasta(() => de(m, p2) && de(m, p2).estado === "corriendo", "corriendo");
  m.emite("stylechange", { styleChanges: [{ type: "STYLE_PROPERTY_CHANGE", origin: "LOCAL" }] });
  await m.hasta(() => m.fin(p2), "fin p2");
  assert.equal(de(m, p2).estado, "por_confirmar", "un cambio de estilo en programa debe ofrecer Conservar/Descartar");
  await m.aprieta(p2, "descarta", "descartado");
});

test("spotlight en vivo y capturas visuales Antes/Después + tour de capas tocadas", async () => {
  const m = base();
  let enfocados = [];
  m.figma.viewport.scrollAndZoomIntoView = (l) => enfocados.push(l.map((n) => n.id));
  m.dile({ tipo: "seguir", v: true });
  assert.equal(m.panel().seguir, true);
  const id = await m.orden("cambios", { cambios: [{ id: m.texto.id, texto: "Visual!" }] });
  await m.aprieta(id, "aplica", "hecho");
  const vis = m.ventana.find((x) => x.tipo === "visual" && x.id === id);
  assert.ok(vis && vis.antes && vis.despues, "debe emitir captura visual antes y después");
  assert.match(vis.antes.src, /^data:image\/png;base64,/);
  assert.match(vis.despues.src, /^data:image\/png;base64,/);
  assert.ok(de(m, id).tocadas.some((x) => x.id === m.texto.id), "debe listar capas tocadas para el tour");
  assert.ok(enfocados.length >= 1, "con seguir activo debe enfocar en vivo");
  // Mensaje enfoca desde la UI centra la capa sin pisar la selección del usuario
  m.figma.currentPage.selection = [m.marco];
  enfocados = [];
  m.dile({ tipo: "enfoca", id: m.boton.id });
  await m.quieto();
  assert.deepEqual(enfocados.at(-1), [m.boton.id]);
  assert.deepEqual(m.figma.currentPage.selection, [m.marco], "enfoca no debe cambiar la selección");
});

test("exportAsync lento nunca pisa ediciones humanas ni las borra al descartar", async () => {
  const m = base();
  // Caso 1: edición humana ocurre mientras se toma la foto "antes" -> huella() lo detecta y no pisa
  const origExp = m.marco.exportAsync;
  m.marco.exportAsync = async (o) => { m.texto.x = 777; return origExp.call(m.marco, o); };
  const id1 = await m.orden("cambios", { cambios: [{ id: m.texto.id, x: 99 }] });
  m.dile({ tipo: "aplica", id: id1 });
  await m.hasta(() => de(m, id1) && de(m, id1).nota && de(m, id1).estado === "lista" && de(m, id1), "nota cambio");
  assert.equal(m.texto.x, 777, "no debe pisar edición hecha durante exportAsync antes");
  m.marco.exportAsync = origExp;
  // Caso 2: edición humana ocurre durante foto "después" de un programa -> traba Descartar
  const id2 = await m.orden("codigo", { codigo: `const n = await ayuda.nodo("${m.texto.id}"); n.x = 88;` });
  m.marco.exportAsync = async (o) => { const res = await origExp.call(m.marco, o); m.boton.x = 555; await new Promise((ok) => setTimeout(ok, 25)); return res; };
  await m.aprieta(id2, "aplica", "por_confirmar");
  assert.equal(de(m, id2).trabada, true, "edición humana durante foto después debe bloquear Descartar");
});

test("resumen incluye componentes de otras páginas y tokens exporta JSON/CSS", async () => {
  const m = base();
  const otra = new m.N("PAGE", "Sistema"); otra.id = "0:2"; m.todos.set("0:2", otra); m.figma.root.children.push(otra);
  m.pon("COMPONENT", "Botón Primario", { w: 120, h: 40 }, otra);
  const res = (await m.orden("resumen")).resultado;
  assert.equal(res.componentesTotal, 1);
  assert.equal(res.componentes[0].pagina, "Sistema");
  const tkCss = (await m.orden("tokens", { formato: "css" })).resultado;
  assert.match(tkCss.css, /--tinta:\s*#111111;/);
  const tkJson = (await m.orden("tokens", { formato: "json" })).resultado;
  assert.equal(tkJson.colecciones[0].variables[0].css, "--tinta");
});
