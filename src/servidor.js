// Puente local: recibe órdenes por HTTP (figu o MCP) y se las pasa al plugin por WebSocket. Solo escucha en este computador.
import http from "node:http"; import { timingSafeEqual, randomUUID, randomBytes, createHmac } from "node:crypto"; import { appendFileSync, statSync, renameSync } from "node:fs"; import { join } from "node:path";
import { acepta } from "./ws.js"; import { clave, PUERTO, DATOS, huella, VERSION, VERSION_PLUGIN } from "./comun.js";
const HUELLA = huella(), CLAVE = clave(), LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]), GUARDA = 200;
const LECTURA = new Set(["leer", "resumen", "tokens", "foto", "revisar", "ver"]);
const plugins = new Map(); // sesión -> conexión
const ordenes = new Map(); // id -> { estado, r, oyentes }
const desconectados = new Map(); // sesión -> timer de suelta
const servidores = [];
const REG = join(DATOS, "registro.txt");
function anota(t) { try { try { if (statSync(REG).size > 1e6) renameSync(REG, REG + ".1"); } catch {} appendFileSync(REG, new Date().toISOString() + " " + t + "\n", { mode: 0o600 }); } catch {} } // acción y resultado, nunca contenido
const hmac = (t) => createHmac("sha256", CLAVE).update(t).digest("hex");
const igualSeguro = (a, b) => { if (!b || typeof a !== "string") return false; const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const misma = (a) => igualSeguro(a, CLAVE);
const anfitrion = (h) => { const m = /^(\[[^\]]+\]|[^:]+)(?::(\d+))?$/.exec(String(h || "").toLowerCase()); return !!m && LOCAL.has(m[1]); };
const DE_FIGMA = /(?:^|\s)(?:Figma|figma-linux)\/\d/; // una página web no puede falsificar su User-Agent (idea de figwright, MIT)
const falla = (codigo, texto, extra) => ({ ok: false, error: { codigo, texto, ...extra } });

function avisa(o) { for (const f of o.oyentes.splice(0)) f(); }
function delPlugin(p, m) {
  if (!m || typeof m !== "object") return;
  if (m.tipo === "donde") { p.archivo = m.archivo; p.pagina = m.pagina; if (m.version) p.version = m.version; return; }
  const o = ordenes.get(m.id); if (!o) return;
  if (m.tipo === "lista") { if (!o.r) { o.estado = "esperando_a_la_persona"; o.cambios = m.cambios; } }
  if (m.tipo === "avance") { if (!o.r) o.estado = "corriendo"; o.avance = { v: m.v, texto: m.texto }; return; }
  if (m.tipo === "fin") {
    if (!m.r || typeof m.r !== "object") return;
    if (o.r && o.estado !== "perdida") return; // si volvió después de darlo por perdido, vale lo que pasó de verdad
    o.r = m.r; o.estado = m.r.ok ? m.r.estado || "hecho" : "fallo";
    const cod = m.r.ok ? "" : " " + ((m.r.error && m.r.error.codigo) || "FALLO");
    anota(`${o.accion} ${o.estado}${cod} ${Date.now() - o.t} ms`);
    if (LECTURA.has(o.accion) && !o.oyentes.length) setTimeout(() => ordenes.delete(o.id), 60000).unref();
  }
  if (m.tipo === "decision") { o.estado = m.estado; if (o.r) o.r = { ...o.r, estado: m.estado, ...(m.motivo ? { motivo: m.motivo } : {}) }; }
  avisa(o);
}
// Si el plugin se cerró y no vuelve, lo que estaba pendiente se da por perdido, sin repetirlo.
function suelta(sesion) {
  desconectados.delete(sesion);
  if (plugins.has(sesion)) return;
  for (const o of ordenes.values()) {
    if (o.sesion !== sesion) continue;
    if (!o.r) {
      const lee = LECTURA.has(o.accion); o.estado = "perdida";
      o.r = falla("DESCONECTADO", lee ? "Se cerró el plugin antes de responder." : "Se cortó la conexión con el plugin antes de saber el resultado. Mira cómo quedó en Figma antes de repetir.");
      avisa(o);
    } else if (o.estado === "por_confirmar") {
      o.estado = "desconectado"; // la tarjeta ya no existe en Figma: no debe bloquear actualizar el puente
    }
  }
}
function elige(archivo) {
  const l = [...plugins.values()];
  if (!l.length) return falla("SIN_PLUGIN", "El plugin no está abierto. En Figma: Plugins → Development → Figma MCP Universal.");
  if (archivo !== undefined && archivo !== null && archivo !== "") {
    const b = String(archivo).toLowerCase(), n = (p) => String(p.archivo || "").toLowerCase();
    const exactos = l.filter((p) => p.sesion === String(archivo) || n(p) === b), q = exactos.length ? exactos : l.filter((p) => n(p).includes(b));
    if (q.length === 1) return q[0];
    return falla("ARCHIVO", q.length ? "Varios archivos calzan con ese nombre: usa el código de “sesion”." : "Ese archivo no está conectado.", { archivos: l.map((p) => ({ archivo: p.archivo, sesion: p.sesion })) });
  }
  if (l.length > 1) return falla("ARCHIVO", "Hay varios archivos abiertos con el plugin. Di cuál con --archivo.", { archivos: l.map((p) => ({ archivo: p.archivo, sesion: p.sesion })) });
  return l[0];
}
const llegadas = []; let seFue = 0; // cuándo se desconectó el último plugin
function esperaPlugin(ms, cerrado) {
  return new Promise((ok) => {
    if (cerrado && cerrado()) return ok();
    const f = () => { clearTimeout(t); const i = llegadas.indexOf(f); if (i >= 0) llegadas.splice(i, 1); ok(); };
    const t = setTimeout(f, ms);
    llegadas.push(f);
    if (cerrado && cerrado.onClose) cerrado.onClose(f);
  });
}
async function orden({ id: idCliente, accion, datos, archivo, espera, esperaPlugin: ms }, res) {
  const id = typeof idCliente === "string" && /^[a-z0-9_-]{4,32}$/i.test(idCliente) ? idCliente : randomUUID().slice(0, 8);
  if (ordenes.has(id)) return aguarda(ordenes.get(id), espera, res); // idempotente: nunca se duplica una orden ya recibida
  let clienteCerro = false;
  const cerr = () => clienteCerro;
  cerr.onClose = (f) => res.once("close", () => { if (!res.writableEnded) { clienteCerro = true; f(); } });
  if (!plugins.size) { const x = Math.max(ms || 0, Date.now() - seFue < 5000 ? 4000 : 0); if (x) await esperaPlugin(Math.min(x, 15000), cerr); } // Figma recarga el plugin solo cuando cambia: vuelve en un segundo
  if (clienteCerro) return null;
  if (ordenes.has(id)) return aguarda(ordenes.get(id), espera, res);
  const p = elige(archivo); if (p.ok === false) return p;
  const o = { id, accion, archivo: p.archivo, sesion: p.sesion, estado: "enviada", t: Date.now(), oyentes: [] };
  ordenes.set(id, o); for (const [k, v] of ordenes) { if (ordenes.size <= GUARDA) break; if (v.r && v.estado !== "por_confirmar") ordenes.delete(k); }
  p.con.manda({ tipo: "orden", id, accion, datos: datos || {}, vence: Date.now() + 60000 }); // se manda una sola vez: nunca se reintenta
  return aguarda(o, espera, res);
}
function aguarda(o, segundos = 100, res, esperaDecision = false) {
  const seg = typeof segundos === "number" && Number.isFinite(segundos) ? segundos : 100;
  return new Promise((ok) => {
    let hecho = false;
    const quita = () => { const i = o.oyentes.indexOf(mira); if (i >= 0) o.oyentes.splice(i, 1); };
    const responde = (val) => { if (hecho) return; hecho = true; clearTimeout(tope); quita(); ok(val); };
    const da = () => {
      if (!o.r) return false;
      if (esperaDecision && o.estado === "por_confirmar") return false;
      if (res && res.destroyed) return true; // cliente cerró: no borramos la lectura por si hace espera
      responde({ orden: o.id, ...o.r });
      if (LECTURA.has(o.accion)) ordenes.delete(o.id);
      return true;
    };
    if (da()) return;
    const tope = setTimeout(() => responde({ orden: o.id, ...pendiente(o) }), Math.max(0, Math.min(seg, 3600)) * 1000);
    tope.unref();
    const mira = () => { if (!da() && !hecho) o.oyentes.push(mira); };
    o.oyentes.push(mira);
    if (res) res.once("close", () => { if (!res.writableEnded) responde(null); });
  });
}
function pendiente(o) {
  if (o.estado === "esperando_a_la_persona") return { ok: false, pendiente: true, error: { codigo: "PENDIENTE", texto: `Hay ${o.cambios ? o.cambios + " cambios listos" : "un programa listo"} en el plugin. Falta que la persona lo apruebe. No lo mandes de nuevo: usa “figu espera ${o.id}”.` } };
  return { ok: false, pendiente: true, error: { codigo: "SIGUE", texto: `Todavía no termina${o.avance ? " (" + o.avance.texto + ")" : ""}. No lo mandes de nuevo: usa “figu espera ${o.id}”.` } };
}
const ACTIVAS = new Set(["enviada", "esperando_a_la_persona", "corriendo", "por_confirmar"]);
function estado(vp = VERSION_PLUGIN()) {
  const todas = [...ordenes.values()], ult = todas.slice(-8), vistas = new Set(ult);
  const lista = [...todas.filter((o) => ACTIVAS.has(o.estado) && !vistas.has(o)), ...ult];
  return { ok: true, version: VERSION, conectados: [...plugins.values()].map((p) => ({ archivo: p.archivo, pagina: p.pagina, sesion: p.sesion, version: p.version, alDia: p.version === vp })), ordenes: lista.map((o) => ({ orden: o.id, accion: o.accion, estado: o.estado })) };
}

async function http_(req, res) {
  const da = (c, x) => { if (res.writableEnded || res.destroyed) return; const s = JSON.stringify(x); res.writeHead(c, { "content-type": "application/json", "content-length": Buffer.byteLength(s) }); res.end(s); };
  const sfs = req.headers["sec-fetch-site"];
  if (!anfitrion(req.headers.host) || req.headers.origin !== undefined || (sfs && sfs !== "none")) return da(403, falla("PROHIBIDO", "Solo programas de este computador."));
  if (req.method === "GET" && /^\/salud(?:\?n=([a-z0-9_-]{8,128}))?$/i.test(req.url)) {
    const n = /^\/salud\?n=([a-z0-9_-]{8,128})$/i.exec(req.url);
    return da(200, { figu: true, huella: HUELLA, pid: process.pid, ...(n ? { sello: hmac("salud:" + n[1]) } : {}) });
  }
  const auth = String(req.headers.authorization || "");
  if (!auth.startsWith("Bearer ") || !misma(auth.slice(7))) return da(401, falla("CLAVE", "Clave incorrecta."));
  if (req.method === "GET" && req.url === "/estado") return da(200, estado());
  if (req.method === "POST" && req.url === "/cierra") { da(200, { ok: true }); for (const s of servidores) try { s.close(); } catch {} return setTimeout(() => process.exit(0), 50); }
  if (req.method !== "POST" || !["/orden", "/espera"].includes(req.url)) return da(404, falla("DATO_MALO", "Ruta desconocida."));
  const partes = []; let n = 0;
  for await (const b of req) { n += b.length; if (n > 32e6) { da(413, falla("DATO_MALO", "Es demasiado grande.")); req.resume(); return; } partes.push(b); }
  let d; try { d = JSON.parse(Buffer.concat(partes).toString("utf8")); } catch { return da(400, falla("DATO_MALO", "No es JSON.")); }
  if (!d || typeof d !== "object" || Array.isArray(d)) return da(400, falla("DATO_MALO", "Falta un objeto JSON."));
  if (req.url === "/espera") {
    const o = ordenes.get(d.orden);
    const r = o ? await aguarda(o, d.espera, res, !!d.decision) : falla("NO_EXISTE", "No conozco la orden " + d.orden + ". Si el puente se reinició, su tarjeta puede seguir en Figma: míralo antes de repetir.");
    return r && da(200, r);
  }
  const r = await orden(d, res);
  if (r) da(200, r);
}
function sube(req, socket, resto) {
  socket.on("error", () => {}); // un corte brusco no puede botar el puente
  const o = req.headers.origin, bien = req.url === "/plugin" && !!req.headers["sec-websocket-key"] && anfitrion(req.headers.host) && (o === undefined || (["null", "https://www.figma.com"].includes(o) && DE_FIGMA.test(req.headers["user-agent"] || "")));
  if (!bien) { anota(`conexión rechazada: origen ${String(o).slice(0, 80)}, ${String(req.headers["user-agent"]).slice(0, 200)}`); socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n"); return; }
  let p = null, con = null, reto = null, nonceCli = null; const plazo = setTimeout(() => { if (!p && con) con.echa(4000); }, 5000);
  con = acepta(req, socket, resto, {
    alMensaje(m) {
      if (p) return delPlugin(p, m);
      if (!m || typeof m !== "object") { anota("clave incorrecta"); return con.echa(4001); }
      if (m.tipo === "saludo" && typeof m.nonce === "string" && m.nonce.length >= 8 && m.nonce.length <= 128 && !reto) {
        nonceCli = m.nonce; reto = randomBytes(16).toString("hex");
        return con.manda({ tipo: "reto", reto, sello: hmac("srv:" + nonceCli + ":" + reto) });
      }
      const okHmac = reto && typeof m.prueba === "string" && igualSeguro(m.prueba, hmac("cli:" + nonceCli + ":" + reto));
      if (m.tipo !== "hola" || !okHmac) { anota("clave incorrecta"); return con.echa(4001); }
      clearTimeout(plazo);
      const sid = String(m.sesion || randomUUID().slice(0, 8));
      const tDesc = desconectados.get(sid); if (tDesc) { clearTimeout(tDesc); desconectados.delete(sid); }
      const vieja = plugins.get(sid); if (vieja) vieja.con.echa(4000);
      p = { con, sesion: sid, archivo: m.archivo, pagina: m.pagina, version: m.version }; plugins.set(sid, p); con.manda({ tipo: "bienvenido" }); anota("plugin conectado"); for (const f of llegadas.splice(0)) f();
    },
    alCerrar() {
      clearTimeout(plazo);
      if (p && plugins.get(p.sesion) === p) {
        plugins.delete(p.sesion); seFue = Date.now(); anota("plugin desconectado");
        const prev = desconectados.get(p.sesion); if (prev) clearTimeout(prev);
        const t = setTimeout(() => suelta(p.sesion), Number(process.env.FIGU_SUELTA_MS) || 20000); t.unref(); desconectados.set(p.sesion, t);
      }
    },
  });
}
export async function sirve() {
  const abre = (host) => new Promise((ok, ko) => {
    const s = http.createServer((q, r) => http_(q, r).catch((e) => { anota("error " + e.message); try { if (!r.writableEnded) { r.writeHead(500); r.end(); } } catch {} }));
    s.requestTimeout = 0; s.headersTimeout = 10000; s.on("upgrade", sube);
    const onErr = (e) => ko(e);
    s.once("error", onErr);
    s.listen(PUERTO, host, () => { s.off("error", onErr); s.on("error", (e) => anota("server error " + e.message)); servidores.push(s); ok(s); });
  });
  const s4 = await abre("127.0.0.1");
  try { await abre("::1"); } catch (e) {
    if (!["EADDRNOTAVAIL", "EAFNOSUPPORT", "ENOENT"].includes(e.code)) { s4.close(); throw e; } // si ::1 está ocupado, podría interceptar ws://localhost
  }
  anota("servidor listo " + VERSION);
}
