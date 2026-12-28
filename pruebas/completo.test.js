// Todo junto: el comando figu, el puente y el plugin (con Figma simulado), en una casa y un puerto aparte.
import test, { before, after } from "node:test"; import assert from "node:assert/strict"; import { spawn } from "node:child_process"; import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync, statSync } from "node:fs"; import { tmpdir } from "node:os"; import { join, dirname } from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http"; import net from "node:net"; import { randomBytes, createHmac } from "node:crypto";
import { simula, solido } from "./figma-simulado.js";
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), ".."), VER = JSON.parse(readFileSync(join(RAIZ, "package.json"), "utf8")).version, CASA = mkdtempSync(join(tmpdir(), "figu-")), PUERTO = 20000 + (process.pid % 20000), env = { ...process.env, FIGU_CASA: CASA, FIGU_PUERTO: String(PUERTO) };
const figu = (args, entra) => new Promise((ok) => { const p = spawn(process.execPath, [join(RAIZ, "bin/figu.js"), ...args], { env, cwd: CASA }); let s = "", e = ""; p.stdout.on("data", (d) => (s += d)); p.stderr.on("data", (d) => (e += d)); p.on("close", (c) => { let j = null; try { j = JSON.parse(s); } catch {} ok({ c, s, e, j }); }); p.stdin.end(entra || ""); });
const clave = () => readFileSync(join(CASA, ".figma-mcp-universal/clave"), "utf8").trim();

// Cliente WebSocket mínimo sobre node:net para funcionar sin flags en Node 20, 22 y 26.
function conectaWS(port, path = "/plugin") {
  const s = net.connect({ host: "127.0.0.1", port });
  const ws = { readyState: 0, onopen: null, onmessage: null, onclose: null,
    send(txt) {
      if (ws.readyState !== 1) return;
      const d = Buffer.from(txt, "utf8"), mask = randomBytes(4), n = d.length;
      const head = n < 126 ? Buffer.from([0x81, 0x80 | n]) : n < 65536 ? Buffer.from([0x81, 0x80 | 126, n >> 8, n & 255]) : (() => { const b = Buffer.alloc(10); b[0] = 0x81; b[1] = 0x80 | 127; b.writeBigUInt64BE(BigInt(n), 2); return b; })();
      const m = Buffer.from(d); for (let i = 0; i < n; i++) m[i] ^= mask[i & 3];
      s.write(Buffer.concat([head, mask, m]));
    },
    sendFragmented(txt, chunkSize = 1024) {
      if (ws.readyState !== 1) return;
      const d = Buffer.from(txt, "utf8");
      for (let off = 0; off < d.length; off += chunkSize) {
        const sub = d.subarray(off, off + chunkSize), first = off === 0, last = off + chunkSize >= d.length;
        const op = (last ? 0x80 : 0) | (first ? 1 : 0), mask = randomBytes(4), n = sub.length;
        const head = n < 126 ? Buffer.from([op, 0x80 | n]) : Buffer.from([op, 0x80 | 126, n >> 8, n & 255]);
        const m = Buffer.from(sub); for (let i = 0; i < n; i++) m[i] ^= mask[i & 3];
        s.write(Buffer.concat([head, mask, m]));
      }
    },
    close() { if (ws.readyState >= 2) return; ws.readyState = 2; s.end(Buffer.from([0x88, 0x80, 0, 0, 0, 0])); setTimeout(() => s.destroy(), 50).unref(); },
  };
  let buf = Buffer.alloc(0), up = false, cerrado = false, code = 1006;
  const fin = () => { if (cerrado) return; cerrado = true; ws.readyState = 3; s.destroy(); if (ws.onclose) ws.onclose({ code }); };
  s.on("connect", () => { s.write(`GET ${path} HTTP/1.1\r\nHost: localhost:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${randomBytes(16).toString("base64")}\r\nSec-WebSocket-Version: 13\r\n\r\n`); });
  s.on("data", (d) => {
    buf = Buffer.concat([buf, d]);
    if (!up) {
      const i = buf.indexOf("\r\n\r\n"); if (i < 0) return;
      if (!/^HTTP\/1\.1 101 /.test(buf.subarray(0, i).toString("latin1"))) return fin();
      up = true; ws.readyState = 1; buf = buf.subarray(i + 4);
      if (ws.onopen) ws.onopen();
    }
    while (buf.length >= 2) {
      const op = buf[0] & 15; let n = buf[1] & 127, o = 2;
      if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); o = 4; }
      else if (n === 127) { if (buf.length < 10) return; n = Number(buf.readBigUInt64BE(2)); o = 10; }
      if (buf.length < o + n) return;
      const body = buf.subarray(o, o + n); buf = buf.subarray(o + n);
      if (op === 8) { code = body.length >= 2 ? body.readUInt16BE(0) : 1000; return fin(); }
      if (op === 9) { const mask = randomBytes(4), m = Buffer.from(body); for (let i = 0; i < m.length; i++) m[i] ^= mask[i & 3]; s.write(Buffer.concat([Buffer.from([0x8a, 0x80 | m.length]), mask, m])); continue; }
      if (op === 1 && ws.onmessage) ws.onmessage({ data: body.toString("utf8") });
    }
  });
  s.on("close", fin); s.on("error", fin);
  return ws;
}

let mundos = [];
async function abre(nombre = "Archivo de prueba", mia = clave()) { // hace de ventana del plugin
  const m = simula(); m.figma.root.name = nombre; m.marco = m.pon("FRAME", "Pantalla", { w: 300, h: 600, fills: solido("#FFFFFF") }); m.texto = m.pon("TEXT", "Título", { characters: "Hola", x: 5, fills: solido("#000000") }, m.marco); m.figma.commitUndo();
  const ws = conectaWS(PUERTO, "/plugin"); m.ws = ws; m.recibidas = 0; let listo, nonce = "";
  const p = new Promise((ok, ko) => { listo = ok; ws.onclose = (e) => { m.cerro = e.code; ko(new Error("cerró " + e.code)); }; }); p.catch(() => {});
  ws.onopen = () => { nonce = randomBytes(16).toString("hex"); ws.send(JSON.stringify({ tipo: "saludo", nonce })); };
  ws.onmessage = (e) => {
    const o = JSON.parse(e.data);
    if (o.tipo === "reto") {
      const selloEsp = createHmac("sha256", mia).update("srv:" + nonce + ":" + o.reto).digest("hex");
      const prueba = o.sello === selloEsp ? createHmac("sha256", mia).update("cli:" + nonce + ":" + o.reto).digest("hex") : "mala";
      return ws.send(JSON.stringify({ tipo: "hola", prueba, sesion: nombre, version: VER, archivo: nombre, pagina: "Página 1" }));
    }
    if (o.tipo === "bienvenido") return listo(m);
    m.recibidas++; m.dile(o);
  };
  m.alMandar = (x) => { if (["fin", "lista", "avance", "decision"].includes(x.tipo) && ws.readyState === 1) ws.send(JSON.stringify(x)); }; await p; mundos.push(m); return m;
}
const cierra = async (m) => { m.ws.close(); mundos = mundos.filter((x) => x !== m); for (let i = 0; i < 50; i++) { const e = await figu(["estado"]); if (e.j && e.j.conectados.length === mundos.length) return; await new Promise((ok) => setTimeout(ok, 20)); } };
const sube = (h, ruta = "/plugin") => new Promise((ok) => { const q = http.request({ host: "127.0.0.1", port: PUERTO, path: ruta, headers: { connection: "Upgrade", upgrade: "websocket", "sec-websocket-version": "13", "sec-websocket-key": "AAAAAAAAAAAAAAAAAAAAAA==", ...h } }, (r) => ok(r.statusCode)); q.on("upgrade", (r, s) => { s.destroy(); ok(101); }); q.on("error", () => ok("error")); q.end(); });
const pide = (h, ruta = "/estado", method = "GET") => new Promise((ok) => { const q = http.request({ host: "127.0.0.1", port: PUERTO, path: ruta, method, headers: h }, (r) => { r.resume(); ok(r.statusCode); }); q.on("error", () => ok("error")); q.end(); });
before(async () => { const r = await figu(["instalar"]); assert.equal(r.c, 0, r.e); });
after(async () => {
  for (const m of mundos) m.ws.close();
  await pide({ authorization: "Bearer " + clave() }, "/cierra", "POST");
  for (let i = 0; i < 30; i++) { if ((await pide({}, "/salud")) === "error") break; await new Promise((ok) => setTimeout(ok, 50)); }
  rmSync(CASA, { recursive: true, force: true });
});

test("instalar: plugin con clave, skill para las tres IA, permisos", () => {
  const ui = readFileSync(join(CASA, "FigmaMCPUniversal/ui.html"), "utf8"); assert.ok(ui.includes(clave()) && !ui.includes("__CLAVE__")); for (const d of [".agents", ".claude"]) assert.ok(existsSync(join(CASA, d, "skills/figma-universal/SKILL.md")));
  if (process.platform !== "win32") for (const f of ["FigmaMCPUniversal/ui.html", ".figma-mcp-universal/clave"]) assert.equal(statSync(join(CASA, f)).mode & 0o77, 0);
  const s = readFileSync(join(RAIZ, "skill/figma-universal/SKILL.md"), "utf8"), d = /^description: (.+?)\r?$/m.exec(s)[1]; assert.match(s, /^---\r?\nname: figma-universal\r?\n/); assert.ok(d.length <= 1024); assert.ok(s.split(/\r?\n/).length < 500);
  assert.equal(readFileSync(join(RAIZ, "plugin/ui.html"), "utf8").match(/PUERTO = (\d+)/)[1], JSON.parse(readFileSync(join(RAIZ, "plugin/manifest.json"), "utf8")).networkAccess.devAllowedDomains[0].match(/\d+$/)[0]);
});
test("el plugin instalado lleva el sello de su código, y se nota si el abierto es viejo", async () => { const v = new RegExp(`const VERSION = "(${VER.replace(/\./g, "\\.")}-[0-9a-f]{7})"`).exec(readFileSync(join(CASA, "FigmaMCPUniversal/code.js"), "utf8")); assert.ok(v); await figu(["estado"]); const m = await abre(); assert.equal((await figu(["estado"])).j.conectados[0].alDia, false); await cierra(m); });
test("sin plugin abierto lo dice y sale con 4", async () => { await figu(["estado"]); const r = await figu(["resumen"]); assert.equal(r.c, 4); assert.equal(r.j.error.codigo, "SIN_PLUGIN"); });
test("leer, foto y cambio aprobado, de punta a punta", async () => {
  const m = await abre(); let r = await figu(["leer", m.marco.id]); assert.equal(r.c, 0); assert.equal(r.j.resultado.capas[0].hijos[0].texto, "Hola");
  r = await figu(["foto", m.marco.id, "--dir", "f"]); assert.equal(readFileSync(r.j.resultado.fotos[0].guardada, "utf8"), "PNG Pantalla 1"); assert.equal(r.j.resultado.fotos[0].base64, undefined);
  const p = figu(["cambios", "-", "--titulo", "Saludo"], JSON.stringify([{ id: m.texto.id, texto: "ñandú 🦆" }])); const t = await new Promise((ok) => { const i = setInterval(() => { const x = m.panel() && m.panel().tarjetas.find((y) => y.estado === "lista"); if (x) { clearInterval(i); ok(x); } }, 10); }); assert.equal(t.titulo, "Saludo"); assert.equal(m.texto.characters, "Hola");
  m.dile({ tipo: "aplica", id: t.id }); r = await p; assert.equal(r.c, 0); assert.equal(r.j.comprobado, true); assert.equal(m.texto.characters, "ñandú 🦆"); await cierra(m);
});
test("pendiente: sale con 3, no se repite, y se retoma con espera", async () => {
  const m = await abre(); let r = await figu(["cambios", "-", "--espera", "0.3"], JSON.stringify([{ id: m.texto.id, x: 44 }])); assert.equal(r.c, 3); assert.equal(r.j.error.codigo, "PENDIENTE"); const id = r.j.orden, n = m.recibidas;
  const p = figu(["espera", id]); await new Promise((ok) => setTimeout(ok, 300)); m.dile({ tipo: "aplica", id }); r = await p; assert.equal(r.c, 0); assert.equal(m.texto.x, 44); assert.equal(m.recibidas, n, "se mandó una sola vez"); await cierra(m);
});
test("programa desde un archivo, con título en el comentario", async () => {
  const m = await abre(); writeFileSync(join(CASA, "r.js"), "// titulo: Contar capas\nreturn figma.currentPage.findAll().length * datos.por"); const p = figu(["codigo", "r.js", "--datos", '{"por":10}']); const t = await new Promise((ok) => { const i = setInterval(() => { const x = m.panel().tarjetas.find((y) => y.estado === "lista"); if (x) { clearInterval(i); ok(x); } }, 10); }); assert.equal(t.titulo, "Contar capas"); m.dile({ tipo: "aplica", id: t.id }); const r = await p; assert.equal(r.j.resultado, 20); assert.equal(r.j.estado, "hecho", "no cambió nada: no hay qué confirmar"); await cierra(m);
});
test("varios archivos abiertos: hay que decir cuál", async () => { const a = await abre("Uno"), b = await abre("Dos"); let r = await figu(["resumen"]); assert.equal(r.j.error.codigo, "ARCHIVO"); r = await figu(["resumen", "--archivo", "dos"]); assert.equal(r.j.resultado.archivo, "Dos"); await cierra(a); await cierra(b); });
test("mensajes grandes y realmente fragmentados en WebSocket", async () => {
  const m = await abre(); m.texto._.characters = "ñ".repeat(300000);
  const origAlMandar = m.alMandar;
  m.alMandar = (x) => { if (["fin", "lista", "avance", "decision"].includes(x.tipo) && m.ws.readyState === 1) m.ws.sendFragmented(JSON.stringify(x), 16384); };
  const r = await figu(["codigo", "-", "--espera", "0.2"], "return 'x'"); assert.equal(r.c, 3);
  m.dile({ tipo: "directo", v: true });
  const q = await figu(["codigo", "-"], "return (await ayuda.nodo('" + m.texto.id + "')).characters");
  assert.equal(q.j.resultado.length, 300000);
  m.alMandar = origAlMandar; await cierra(m);
});
test("seguridad: páginas web, claves malas y otros nombres de equipo quedan fuera", async () => {
  const figma = "Mozilla/5.0 Chrome/124.0 figma-linux/0.11.5 Electron/30";
  assert.equal(await sube({ origin: "https://malo.cl", "user-agent": figma }), 403); assert.equal(await sube({ origin: "null", "user-agent": "Mozilla/5.0 Chrome/159.0" }), 403, "un iframe cualquiera"); assert.equal(await sube({ origin: "null", "user-agent": figma }), 101); assert.equal(await sube({ origin: "null", "user-agent": "Mozilla/5.0 Chrome/140 Figma/126.1.2 Electron/39" }), 101); assert.equal(await sube({ host: "malo.cl:" + PUERTO }), 403, "DNS rebinding"); assert.equal(await sube({}, "/otra"), 403);
  assert.equal(await pide({}), 401); assert.equal(await pide({ authorization: "Bearer " + "0".repeat(48) }), 401); assert.equal(await pide({ authorization: clave() }), 401, "exige prefijo Bearer"); assert.equal(await pide({ authorization: "Bearer " + clave(), origin: "null" }), 403); assert.equal(await pide({ authorization: "Bearer " + clave(), "sec-fetch-site": "cross-site" }), 403); assert.equal(await pide({ authorization: "Bearer " + clave(), host: "malo.cl" }), 403); assert.equal(await pide({ authorization: "Bearer " + clave() }), 200);
  await assert.rejects(abre("Intruso", "mala"), /4001/); const reg = readFileSync(join(CASA, ".figma-mcp-universal/registro.txt"), "utf8"); assert.ok(!reg.includes(clave())); assert.ok(!reg.includes("ñandú"), "el registro no guarda contenido");
});
test("MCP: herramientas, imagen, pendiente, null seguro y cierre sin cortar respuestas", async () => {
  const m = await abre(), p = spawn(process.execPath, [join(RAIZ, "bin/figu.js"), "mcp"], { env }), llega = new Map(); let s = ""; p.stdout.on("data", (d) => { s += d; let i; while ((i = s.indexOf("\n")) >= 0) { const x = JSON.parse(s.slice(0, i)); s = s.slice(i + 1); if (llega.has(x.id)) llega.get(x.id)(x); } });
  let n = 0; const di = (method, params) => new Promise((ok) => { const id = ++n; llega.set(id, ok); p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n"); }), usa = async (name, a) => (await di("tools/call", { name, arguments: a })).result;
  assert.equal((await di("initialize", { protocolVersion: "2025-06-18" })).result.serverInfo.name, "figma-mcp-universal"); assert.equal((await di("tools/list")).result.tools.length, 11);
  const f = await usa("figma_foto", { id: m.marco.id }); assert.equal(f.content[1].type, "image");
  const c = await usa("figma_cambios", { titulo: "x", cambios: [{ id: m.texto.id, x: 1 }], espera: 0.2 }); assert.equal(c.isError, false); assert.match(c.content[0].text, /PENDIENTE/);
  assert.equal((await usa("figma_leer", { id: "8:8" })).isError, true); assert.equal((await di("no/existe")).error.code, -32601);
  // null y JSON roto no botan el servidor MCP
  p.stdin.write("null\n{mal\n");
  assert.equal((await di("ping")).result !== undefined, true);
  p.stdin.end(); await new Promise((ok) => p.on("close", ok));
  // Respuesta en vuelo al cerrar stdin al tiro (pipe)
  const piped = await figu(["mcp"], JSON.stringify({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "figma_estado", arguments: {} } }) + "\n");
  assert.equal(piped.c, 0); assert.equal(JSON.parse(piped.s.trim()).id, 9);
  await cierra(m);
});
test("mal escrito sale con 2 (incluye números inválidos, JSON null y constructor)", async () => {
  assert.equal((await figu(["inventado"])).c, 2); assert.equal((await figu(["constructor"])).c, 2); assert.equal((await figu(["toString"])).c, 2);
  assert.equal((await figu(["cambios", "no-existe.json"])).c, 2); assert.equal((await figu(["cambios", "-"], "{mal")).c, 2);
  assert.equal((await figu(["cambios", "-"], "null")).c, 2); assert.equal((await figu(["leer", "pagina", "--hondo", "abc"])).c, 2); assert.equal((await figu(["leer", "pagina", "--espera", "abc"])).c, 2); assert.equal((await figu(["foto", "seleccion", "--escala", "-2"])).c, 2);
});
test("una escritura nunca se reenvía dos veces si la conexión se corta después de recibir", async () => {
  const pCorto = PUERTO + 113; let recibidosOrden = 0;
  const { huella } = await import("../src/comun.js");
  const srv = http.createServer((q, r) => {
    const mSalud = /^\/salud\?n=([a-z0-9_-]+)$/i.exec(q.url);
    if (mSalud) {
      const sello = createHmac("sha256", clave()).update("salud:" + mSalud[1]).digest("hex");
      const b = JSON.stringify({ figu: true, huella: huella(), pid: process.pid, sello });
      r.writeHead(200, { "content-type": "application/json", "content-length": Buffer.byteLength(b) }); return r.end(b);
    }
    if (q.url === "/orden") { recibidosOrden++; q.resume(); q.on("end", () => q.socket.destroy()); return; }
    if (q.url === "/espera") { const b = JSON.stringify({ ok: true, estado: "hecho" }); r.writeHead(200, { "content-type": "application/json", "content-length": Buffer.byteLength(b) }); return r.end(b); }
    r.writeHead(404); r.end();
  });
  await new Promise((ok) => srv.listen(pCorto, "127.0.0.1", ok));
  try {
    const p = spawn(process.execPath, [join(RAIZ, "bin/figu.js"), "cambios", "-"], { env: { ...env, FIGU_PUERTO: String(pCorto) }, cwd: CASA });
    p.stdin.end(JSON.stringify([{ id: "1:1", x: 1 }]));
    await new Promise((ok) => p.on("close", ok));
    assert.equal(recibidosOrden, 1, "POST /orden llegó " + recibidosOrden + " veces");
  } finally { srv.close(); }
});
test("un servidor ajeno o puente viejo sin firma en /salud nunca recibe la clave", async () => {
  const ajenoPuerto = PUERTO + 111; let vioClave = false;
  const srv = http.createServer((q, r) => {
    if (q.headers.authorization) vioClave = true;
    if (q.url === "/salud") {
      const b = JSON.stringify({ figu: true, huella: "vieja", pid: 99999 });
      r.writeHead(200, { "content-type": "application/json", "content-length": Buffer.byteLength(b) });
      return r.end(b);
    }
    const b = JSON.stringify({ ok: false, error: { codigo: "CLAVE", texto: "Clave incorrecta." } });
    r.writeHead(401, { "content-type": "application/json", "content-length": Buffer.byteLength(b) });
    r.end(b);
  });
  await new Promise((ok) => srv.listen(ajenoPuerto, "127.0.0.1", ok));
  try {
    const p = spawn(process.execPath, [join(RAIZ, "bin/figu.js"), "estado"], { env: { ...env, FIGU_PUERTO: String(ajenoPuerto) }, cwd: CASA });
    let s = ""; p.stdout.on("data", (d) => (s += d)); const c = await new Promise((ok) => p.on("close", ok));
    assert.equal(c, 1); const j = JSON.parse(s); assert.equal(j.error.codigo, "PUERTO"); assert.match(j.error.texto, /versión anterior|sin firma/i); assert.equal(vioClave, false, "un impostor o puente viejo nunca debe recibir Authorization");
  } finally { srv.close(); }
});
test("M3: una orden por_confirmar huérfana pasa a desconectado cuando cae el plugin", async () => {
  const casa3 = mkdtempSync(join(tmpdir(), "figu-m3-")), p3 = PUERTO + 114;
  const env3 = { ...process.env, FIGU_CASA: casa3, FIGU_PUERTO: String(p3), FIGU_SUELTA_MS: "150" };
  const run3 = (args, ent) => new Promise((ok) => { const p = spawn(process.execPath, [join(RAIZ, "bin/figu.js"), ...args], { env: env3, cwd: casa3 }); let s = ""; p.stdout.on("data", (d) => (s += d)); if (ent !== undefined) p.stdin.end(ent); p.on("close", (c) => ok({ c, s, j: (() => { try { return JSON.parse(s); } catch { return null; } })() })); });
  await run3(["instalar"]); await run3(["estado"]);
  const k3 = readFileSync(join(casa3, ".figma-mcp-universal/clave"), "utf8").trim();
  const m = simula();
  const ws = conectaWS(p3);
  const nonce = "m3nonce123456789";
  await new Promise((ok) => {
    ws.onopen = () => ws.send(JSON.stringify({ tipo: "saludo", nonce }));
    ws.onmessage = ({ data }) => {
      const msg = JSON.parse(data);
      if (msg.tipo === "reto") return ws.send(JSON.stringify({ tipo: "hola", prueba: createHmac("sha256", k3).update("cli:" + nonce + ":" + msg.reto).digest("hex"), sesion: "s-m3", archivo: "M3", pagina: "P1", version: VER }));
      if (msg.tipo === "bienvenido") return ok();
      if (msg.tipo === "orden") m.dile(msg);
    };
  });
  m.alMandar = (x) => { if (["fin", "decision", "lista"].includes(x.tipo) && ws.readyState === 1) ws.send(JSON.stringify(x)); };
  const pOrd = run3(["codigo", "-", "--espera", "5"], "figma.createFrame(); return 1");
  const t = await listo(m); m.dile({ tipo: "aplica", id: t.id });
  const rOrd = await pOrd; assert.equal(rOrd.j.estado, "por_confirmar");
  ws.close();
  await new Promise((ok) => setTimeout(ok, 350));
  const est = await run3(["estado"]);
  const ord = est.j.ordenes.find((o) => o.orden === rOrd.j.orden);
  assert.equal(ord.estado, "desconectado", "la orden huérfana debe pasar a desconectado tras soltar el plugin");
  await new Promise((ok) => { const q = http.request({ host: "127.0.0.1", port: p3, path: "/cierra", method: "POST", headers: { authorization: "Bearer " + k3 } }, (res) => { res.resume(); res.on("end", ok); }); q.on("error", ok); q.end(); });
  rmSync(casa3, { recursive: true, force: true });
});
test("POST /orden con el mismo id es idempotente y nunca llega dos veces al plugin", async () => {
  const m = await abre(); let recibidas = 0;
  const postOrden = (id) => new Promise((ok) => {
    const body = JSON.stringify({ id, accion: "cambios", datos: { cambios: [{ id: m.texto.id, x: 55 }] }, espera: 0.2 });
    const q = http.request({ host: "127.0.0.1", port: PUERTO, path: "/orden", method: "POST", headers: { authorization: "Bearer " + clave(), "content-type": "application/json", "content-length": Buffer.byteLength(body) } }, (res) => { let s = ""; res.on("data", (d) => (s += d)); res.on("end", () => ok(JSON.parse(s))); });
    q.end(body);
  });
  const [r1, r2, r3] = await Promise.all([postOrden("dup12345"), postOrden("dup12345"), postOrden("dup12345")]);
  assert.equal(r1.orden, "dup12345"); assert.equal(r2.orden, "dup12345"); assert.equal(r3.orden, "dup12345");
  recibidas = m.panel().tarjetas.filter((t) => t.id === "dup12345").length;
  assert.equal(recibidas, 1, "debe crear exactamente 1 tarjeta para 3 envíos con el mismo id");
  await cierra(m);
});
test("un archivo de clave vacío se regenera y no deja pasar sin auth", async () => {
  const casa2 = mkdtempSync(join(tmpdir(), "figu-k-")), p2 = PUERTO + 112;
  writeFileSync(join(casa2, "dummy"), "");
  const env2 = { ...process.env, FIGU_CASA: casa2, FIGU_PUERTO: String(p2) };
  const run2 = (args) => new Promise((ok) => { const p = spawn(process.execPath, [join(RAIZ, "bin/figu.js"), ...args], { env: env2, cwd: casa2 }); let s = ""; p.stdout.on("data", (d) => (s += d)); p.on("close", (c) => ok({ c, s })); });
  await run2(["instalar"]);
  writeFileSync(join(casa2, ".figma-mcp-universal/clave"), "");
  const r = await run2(["estado"]); assert.equal(r.c, 0);
  const k = readFileSync(join(casa2, ".figma-mcp-universal/clave"), "utf8").trim(); assert.ok(k.length >= 32);
  await new Promise((ok) => { const q = http.request({ host: "127.0.0.1", port: p2, path: "/cierra", method: "POST", headers: { authorization: "Bearer " + k } }, (res) => { res.resume(); res.on("end", ok); }); q.on("error", ok); q.end(); });
  for (let i = 0; i < 20; i++) { const st = await new Promise((ok) => { const q = http.request({ host: "127.0.0.1", port: p2, path: "/salud" }, (res) => { res.resume(); ok(res.statusCode); }); q.on("error", () => ok(0)); q.end(); }); if (!st) break; await new Promise((ok) => setTimeout(ok, 50)); }
  rmSync(casa2, { recursive: true, force: true });
});

const listo = (m, f = (t) => t.estado === "lista") => new Promise((ok) => { const i = setInterval(() => { const x = m.panel() && m.panel().tarjetas.find(f); if (x) { clearInterval(i); ok(x); } }, 10); });
test("3. Si ya la aprobaron, no dice que falta aprobar; y si vuelve tarde, vale lo que pasó", async () => {
  const m = await abre(); let r = await figu(["codigo", "-", "--espera", "0.2"], "await new Promise((ok) => (globalThis.__suelta = ok)); return 5"); assert.equal(r.j.error.codigo, "PENDIENTE"); const id = r.j.orden; m.dile({ tipo: "aplica", id }); await listo(m, (t) => t.estado === "corriendo"); r = await figu(["espera", id, "--espera", "0.2"]); assert.equal(r.c, 3); assert.equal(r.j.error.codigo, "SIGUE"); globalThis.__suelta(); r = await figu(["espera", id]); assert.equal(r.j.resultado, 5); await cierra(m);
});
test("11. --archivo prefiere el nombre exacto, y acepta la sesión", async () => { const a = await abre("App"), b = await abre("App v2"); assert.equal((await figu(["resumen", "--archivo", "app"])).j.resultado.archivo, "App"); assert.equal((await figu(["resumen", "--archivo", "App v2"])).j.resultado.archivo, "App v2"); await cierra(a); await cierra(b); });
test("12. Mensajes malos no botan el puente (incluye fin con r:null)", async () => {
  const crudo = (t, corta) => new Promise((ok) => { const s = net.connect(PUERTO, "127.0.0.1", () => { s.write(t); setTimeout(() => { corta ? s.resetAndDestroy() : s.destroy(); ok(); }, 80); }); s.on("error", () => ok()); }), cab = "GET /plugin HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\n", llave = "Sec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==\r\n", nulo = Buffer.concat([Buffer.from([0x81, 0x84, 0, 0, 0, 0]), Buffer.from("null")]);
  await crudo(cab + "\r\n"); await crudo(cab + "Origin: https://x.cl\r\n" + llave + "\r\n", true); await crudo(Buffer.concat([Buffer.from(cab + llave + "\r\n"), nulo])); await crudo(cab + llave + "\r\n", true); await crudo(Buffer.concat([Buffer.from(cab + llave + "\r\n"), Buffer.from([0x81, 5, 1, 2, 3])]));
  const m = await abre(); m.ws.send(JSON.stringify({ tipo: "fin", id: "abc", r: null })); await new Promise((ok) => setTimeout(ok, 50)); await cierra(m);
  assert.equal(await pide({ authorization: "Bearer " + clave() }), 200); assert.match(readFileSync(join(CASA, ".figma-mcp-universal/registro.txt"), "utf8"), /servidor listo/); assert.equal(readFileSync(join(CASA, ".figma-mcp-universal/registro.txt"), "utf8").match(/servidor listo/g).length, 1, "no se reinició");
});
test("14. Un JSON con marca BOM, como los que guarda PowerShell", async () => { writeFileSync(join(CASA, "bom.json"), "\uFEFF" + '[{"id":"9:9","x":1}]'); const m = await abre(), r = await figu(["cambios", "bom.json"]); assert.equal(r.j.error.codigo, "NO_EXISTE"); await cierra(m); });
test("esperar a la persona más de 5 segundos no corta el comando", async () => { const m = await abre(), p = figu(["cambios", "-", "--espera", "20"], JSON.stringify([{ id: m.texto.id, x: 71 }])); const t = await listo(m); await new Promise((ok) => setTimeout(ok, 6500)); m.dile({ tipo: "aplica", id: t.id }); const r = await p; assert.equal(r.c, 0, r.s); assert.equal(m.texto.x, 71); await cierra(m); });
test("el plugin que se recarga vuelve y la orden lo espera", async () => { const m = await abre(); await cierra(m); const p = figu(["resumen"]); await new Promise((ok) => setTimeout(ok, 700)); const n = await abre("Volvió"), r = await p; assert.equal(r.c, 0, r.s); assert.equal(r.j.resultado.archivo, "Volvió"); await cierra(n); });
test("figu tokens --formato css y espera --decision con motivo de descarte", async () => {
  const m = await abre(); m.variable("Primario", "#2563EB");
  const tk = await figu(["tokens", "--formato", "css"]);
  assert.equal(tk.c, 0, tk.s); assert.match(tk.j.resultado.css, /--primario:\s*#2563EB;/);
  const p = figu(["codigo", "-", "--espera", "10"], "figma.createFrame(); return 1");
  const t = await listo(m); m.dile({ tipo: "aplica", id: t.id });
  const r = await p; assert.equal(r.j.estado, "por_confirmar");
  const esp = figu(["espera", r.j.orden, "--decision", "--espera", "5"]);
  await new Promise((ok) => setTimeout(ok, 150));
  m.dile({ tipo: "descarta", id: r.j.orden, motivo: "no calza con la marca" });
  const rDec = await esp;
  assert.equal(rDec.j.estado, "descartado"); assert.equal(rDec.j.motivo, "no calza con la marca");
  await cierra(m);
});
