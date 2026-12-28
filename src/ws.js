// Servidor WebSocket mínimo (RFC 6455), sin dependencias.
// Basado en figma/lib/server.js de Mokido, (c) 2026 Roman Kolganov, licencia MIT. Ver CREDITOS.md.
import { createHash } from "node:crypto";
const TOPE = 128 * 1024 * 1024, MAX_PARTES = 1024;
function marco(op, datos) {
  const n = datos.length; let c;
  if (n < 126) c = Buffer.from([0x80 | op, n]);
  else if (n < 65536) { c = Buffer.alloc(4); c[0] = 0x80 | op; c[1] = 126; c.writeUInt16BE(n, 2); }
  else { c = Buffer.alloc(10); c[0] = 0x80 | op; c[1] = 127; c.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([c, datos]);
}
export function acepta(req, socket, resto, { alMensaje, alCerrar }) {
  const llave = req.headers["sec-websocket-key"];
  if (!llave) return socket.destroy();
  socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + createHash("sha1").update(llave + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n");
  socket.setNoDelay(true); socket.setTimeout(0);
  let trozos = resto && resto.length ? [resto] : [], junto = trozos.reduce((s, b) => s + b.length, 0), partes = [], bytesPartes = 0, cerrado = false, bloqueado = false, visto = Date.now();
  const cierra = () => { if (cerrado) return; cerrado = true; bloqueado = true; clearInterval(latido); socket.destroy(); alCerrar(); };
  const con = {
    manda: (m) => { if (!cerrado && !bloqueado && socket.writable) socket.write(marco(1, Buffer.from(JSON.stringify(m)))); },
    echa: (codigo) => {
      if (bloqueado) return;
      bloqueado = true; socket.pause(); // deja de leer frames entrantes de inmediato
      if (!cerrado && socket.writable) { const b = Buffer.alloc(2); b.writeUInt16BE(codigo); socket.end(marco(8, b)); }
      setTimeout(cierra, 500).unref();
    },
  };
  const latido = setInterval(() => { if (Date.now() - visto > 95000) return cierra(); if (!bloqueado && socket.writable) socket.write(marco(9, Buffer.alloc(0))); }, 30000); latido.unref();
  function falta() {
    if (junto < 2) return Infinity;
    if (trozos.length > 1 && trozos[0].length < 10) trozos = [Buffer.concat(trozos)];
    const b = trozos[0], mask = (b[1] & 128) ? 4 : 0, n = b[1] & 127;
    if (n < 126) return 2 + mask + n;
    if (n === 126) return b.length < 4 ? Infinity : 4 + mask + b.readUInt16BE(2);
    return b.length < 10 ? Infinity : 10 + mask + Number(b.readBigUInt64BE(2));
  }
  function lee() {
    while (!bloqueado) {
      if (junto < 2) return;
      if (trozos.length > 1) trozos = [Buffer.concat(trozos)];
      const b = trozos[0], op = b[0] & 15, fin = !!(b[0] & 128); let n = b[1] & 127, o = 2;
      if (n === 126) { if (b.length < 4) return; n = b.readUInt16BE(2); o = 4; } else if (n === 127) { if (b.length < 10) return; n = Number(b.readBigUInt64BE(2)); o = 10; }
      if (!(b[1] & 128) || n > TOPE || (op >= 8 && (!fin || n > 125))) return cierra(); // todo lo que manda un navegador viene enmascarado; control <=125 y sin fragmentar
      if (b.length < o + 4 + n) return;
      const m = b.subarray(o, o + 4), d = Buffer.from(b.subarray(o + 4, o + 4 + n)); for (let i = 0; i < n; i++) d[i] ^= m[i & 3];
      const queda = b.length > o + 4 + n ? Buffer.from(b.subarray(o + 4 + n)) : null;
      trozos = queda ? [queda] : []; junto = queda ? queda.length : 0;
      if (op === 8) { if (socket.writable) socket.end(marco(8, d.length >= 2 ? d.subarray(0, 2) : Buffer.alloc(0))); return cierra(); }
      if (op === 9) { if (socket.writable) socket.write(marco(10, d)); continue; }
      if (op === 10) continue;
      if (op !== 0) { partes = []; bytesPartes = 0; }
      partes.push(d); bytesPartes += d.length;
      if (bytesPartes > TOPE || partes.length > MAX_PARTES) return cierra();
      if (fin) {
        let msj; try { msj = JSON.parse(Buffer.concat(partes).toString("utf8")); } catch { return cierra(); }
        partes = []; bytesPartes = 0;
        try { alMensaje(msj); } catch { return cierra(); }
      }
    }
  }
  socket.on("data", (d) => {
    if (bloqueado) return;
    visto = Date.now(); trozos.push(d); junto += d.length;
    if (junto > TOPE + 64) return cierra();
    const need = falta();
    if (need > TOPE + 64) return cierra();
    if (junto >= need) lee();
  });
  socket.on("close", cierra); socket.on("end", cierra); socket.on("error", cierra);
  if (junto) setImmediate(lee); // después de devolver la conexión
  return con;
}
