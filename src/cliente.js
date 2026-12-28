// Habla con el puente y lo enciende si hace falta. Usa node:net en vez de node:http para ahorrar ~37 ms en cada arranque de figu.
import net from "node:net"; import { randomBytes, createHmac, timingSafeEqual } from "node:crypto"; import { join } from "node:path"; import { homedir } from "node:os"; import { clave, PUERTO, huella, RAIZ } from "./comun.js";
const duerme = (ms) => new Promise((ok) => setTimeout(ok, ms));
export const falla = (codigo, texto) => ({ ok: false, error: { codigo, texto } });
const igualHex = (a, b) => { if (typeof a !== "string" || typeof b !== "string") return false; const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
let verificadoAt = 0, verificadoHuella = "";

function pide(ruta, datos, plazo) {
  const cuerpo = datos === undefined ? null : Buffer.from(JSON.stringify(datos), "utf8");
  const metodo = cuerpo === null ? "GET" : "POST";
  const cab = [`${metodo} ${ruta} HTTP/1.1`, `Host: 127.0.0.1:${PUERTO}`, "Connection: close"];
  if (!ruta.startsWith("/salud")) cab.push("Authorization: Bearer " + clave());
  if (cuerpo !== null) cab.push("Content-Type: application/json", "Content-Length: " + cuerpo.length);
  const reqBuf = Buffer.from(cab.join("\r\n") + "\r\n\r\n", "utf8");
  return new Promise((ok, ko) => {
    const s = net.connect({ host: "127.0.0.1", port: PUERTO });
    s.setNoDelay(true);
    let terminado = false, reloj = null;
    const fin = (err, val) => { if (terminado) return; terminado = true; if (reloj) clearTimeout(reloj); err ? ko(err) : ok(val); };
    if (plazo) reloj = setTimeout(() => { s.destroy(); fin(Object.assign(new Error("no contesta"), { code: "ETIMEDOUT" })); }, plazo);
    const partes = [];
    s.on("connect", () => { s.write(reqBuf); if (cuerpo !== null) s.write(cuerpo); });
    s.on("data", (b) => partes.push(b));
    s.on("error", (e) => fin(e));
    s.on("end", () => {
      const todo = Buffer.concat(partes), sep = todo.indexOf("\r\n\r\n");
      if (sep < 0) return fin(Object.assign(new Error("respuesta inválida"), { ajeno: true }));
      const head = todo.subarray(0, sep).toString("latin1");
      if (!/^HTTP\/1\.[01] \d{3}/.test(head)) return fin(Object.assign(new Error("no es HTTP"), { ajeno: true }));
      const mLen = /\r\ncontent-length:\s*(\d+)/i.exec(head);
      let body = todo.subarray(sep + 4);
      if (mLen) { const len = Number(mLen[1]); if (body.length < len) return fin(new Error("respuesta cortada")); body = body.subarray(0, len); }
      try { fin(null, JSON.parse(body.toString("utf8"))); } catch (e) { fin(Object.assign(e, { ajeno: true })); }
    });
    s.on("close", () => { if (!terminado) fin(new Error("conexión cerrada antes de responder")); });
  });
}

export async function salud() {
  try {
    const n = randomBytes(16).toString("hex");
    const j = await pide("/salud?n=" + n, undefined, 1500);
    const esperado = createHmac("sha256", clave()).update("salud:" + n).digest("hex");
    if (j && typeof j === "object" && j.figu === true && igualHex(j.sello, esperado)) return j;
    const j2 = await pide("/salud", undefined, 1000).catch(() => null);
    if (j2 && typeof j2 === "object" && j2.figu === true) return { ajeno: true, viejo: true };
    return { ajeno: true };
  } catch (e) {
    if (e && (e.ajeno || e instanceof SyntaxError || e.code === "ETIMEDOUT")) return { ajeno: true };
    return null;
  }
} // nunca lleva la clave: primero verifica con HMAC que quien contesta conoce la clave local

export async function enciende() {
  const h = huella();
  if (verificadoAt && Date.now() - verificadoAt < 5000 && verificadoHuella === h) return { ok: true };
  let s = await salud();
  if (s && s.ajeno) return falla("PUERTO", s.viejo ? "El puerto " + PUERTO + " responde sin firma (puede ser un puente de una versión anterior de figu u otro programa). Cierra ese proceso o reinicia el computador y vuelve a intentar." : "Otro programa está usando el puerto " + PUERTO + ".");
  if (s && s.huella !== h) { // quedó encendida una versión anterior
    const e = await pide("/estado", undefined, 2000).catch(() => null);
    if (e && e.ordenes && e.ordenes.some((o) => ["enviada", "esperando_a_la_persona", "corriendo", "por_confirmar"].includes(o.estado))) { verificadoAt = Date.now(); verificadoHuella = h; return { ok: true }; }
    await pide("/cierra", {}, 2000).catch(() => {});
    for (let i = 0; i < 20; i++) { const a = await salud(); if (!a) break; if (a.ajeno) return falla("PUERTO", "Otro programa está usando el puerto " + PUERTO + "."); await duerme(100); }
    s = null;
  }
  if (!s) {
    const { spawn } = await import("node:child_process");
    try {
      const p = spawn(process.execPath, [join(RAIZ, "bin", "figu.js"), "servidor"], { detached: true, stdio: "ignore", windowsHide: true, cwd: homedir() });
      p.on("error", () => {}); p.unref();
    } catch { return falla("PUENTE", "No pude encender el puente. Corre “figu doctor”."); }
    for (let i = 0; i < 50; i++) {
      await duerme(100);
      const r = await salud();
      if (r && r.ajeno) return falla("PUERTO", "Otro programa está usando el puerto " + PUERTO + ".");
      if (r && r.figu) { verificadoAt = Date.now(); verificadoHuella = h; return { ok: true, nuevo: true }; }
    }
    return falla("PUENTE", "No pude encender el puente. Corre “figu doctor”.");
  }
  verificadoAt = Date.now(); verificadoHuella = h;
  return { ok: true };
}

const LECTURA = new Set(["leer", "resumen", "tokens", "foto", "revisar", "ver"]);
const nuevoId = () => (Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 6)).padEnd(8, "0").slice(0, 8);

async function llama(ruta, datos, { reintenta = true } = {}) {
  try { return await pide(ruta, datos); }
  catch (e) {
    if (!verificadoAt) throw e;
    verificadoAt = 0; // el puente pudo haberse reiniciado mientras la sesión MCP estaba abierta
    if (!reintenta) {
      // Solo reintentamos si la conexión ni siquiera pudo abrirse (ECONNREFUSED: el puente estaba caído).
      // Si se cortó después de conectar, el puente pudo ya haber enviado la orden a Figma: nunca se duplica.
      if (e && e.code === "ECONNREFUSED") {
        const ok = await enciende(); if (!ok.ok) return ok;
        return pide(ruta, datos);
      }
      if (datos && datos.id) {
        const s = await salud();
        if (s && s.figu) return pide("/espera", { orden: datos.id, espera: datos.espera });
        return falla("DESCONECTADO", `Se cortó la conexión con el puente tras enviar la orden ${datos.id}. Revisa Figma antes de repetirla.`);
      }
      throw e;
    }
    const ok = await enciende(); if (!ok.ok) return ok;
    return pide(ruta, datos);
  }
}
export async function estado() { const e = await enciende(); return e.ok ? llama("/estado") : e; }
export async function orden(accion, datos, { archivo, espera } = {}) {
  const e = await enciende(); if (!e.ok) return e;
  // Si el puente recién partió, el plugin se está reconectando: el puente lo espera un momento antes de mandar la orden, que va una sola vez.
  const id = nuevoId(), lee = LECTURA.has(accion);
  return llama("/orden", { id, accion, datos, archivo, espera, esperaPlugin: e.nuevo ? 12000 : 0 }, { reintenta: lee });
}
export const espera = async (id, segundos, decision = false) => { const e = await enciende(); return e.ok ? llama("/espera", { orden: id, espera: segundos, ...(decision ? { decision: true } : {}) }) : e; };
