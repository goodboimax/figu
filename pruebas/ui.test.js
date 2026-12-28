// Pruebas reales de plugin/ui.html (botones, handshake HMAC mutuo, bloqueo antes de bienvenido, expansión >200 cambios y pendientes).
import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs"; import { createHmac } from "node:crypto"; import { join, dirname } from "node:path"; import { fileURLToPath } from "node:url"; import vm from "node:vm";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const HTML = readFileSync(join(RAIZ, "plugin/ui.html"), "utf8");
const SCRIPT = /<script>([\s\S]*?)<\/script>/.exec(HTML)[1];

function creaDOM() {
  class El {
    constructor(tag, id = "") { this.tagName = tag.toUpperCase(); this.id = id; this.className = ""; this.textContent = ""; this.hidden = false; this.disabled = false; this.checked = false; this.open = false; this.title = ""; this.dataset = {}; this.style = {}; this.children = []; this.parentNode = null; }
    append(...xs) { for (const x of xs) { if (typeof x === "string") this.textContent += x; else if (x) { x.parentNode = this; this.children.push(x); } } }
    replaceChildren(...xs) { this.children = []; this.textContent = ""; this.append(...xs); }
    findAll(fn, acc = []) { for (const c of this.children) { if (fn(c)) acc.push(c); c.findAll(fn, acc); } return acc; }
    querySelector(sel) {
      if (sel.startsWith("#")) return this.findAll((n) => n.id === sel.slice(1))[0] || null;
      if (sel === ".barra i") return this.findAll((n) => n.className === "barra")[0]?.children[0] || null;
      if (sel === ".av") return this.findAll((n) => n.className.split(" ").includes("av"))[0] || null;
      return null;
    }
  }
  const root = new El("body");
  for (const [tag, id] of [["header", "cab"], ["span", "txt"], ["button", "otra"], ["input", "directo"], ["input", "seguir"], ["button", "mini"], ["div", "avisoDirecto"], ["button", "apagaDirecto"], ["div", "lista"], ["div", "vacio"], ["p", "ayuda"]]) root.append(new El(tag, id));
  const document = {
    hidden: false,
    createElement: (t) => new El(t),
    querySelector: (s) => root.querySelector(s),
    querySelectorAll: (s) => (s === "#lista section.t" ? root.querySelector("#lista").children : []),
  };
  return { root, document };
}

function montaUI(clave = "a".repeat(48)) {
  const { root, document } = creaDOM();
  const haciaPlugin = [], sockets = [];
  class FakeWS {
    constructor(url) { this.url = url; this.readyState = 0; this.sent = []; this.closed = false; sockets.push(this); }
    send(s) { this.sent.push(JSON.parse(s)); }
    close(code = 1000) { if (this.closed) return; this.closed = true; this.readyState = 3; if (this.onclose) this.onclose({ code }); }
    abre() { this.readyState = 1; if (this.onopen) this.onopen(); }
    recibe(m) { if (this.onmessage) this.onmessage({ data: JSON.stringify(m) }); }
  }
  const ctx = vm.createContext({
    document, crypto: globalThis.crypto, TextEncoder, Uint8Array, Uint32Array, DataView, Array, Set, Map, Math, Date, JSON, Number, String, Error,
    setTimeout: (f, ms) => { const t = setTimeout(f, ms); t.unref(); return t; }, clearTimeout, addEventListener: () => {},
    WebSocket: FakeWS,
    parent: { postMessage: (m) => haciaPlugin.push(structuredClone(m.pluginMessage)) },
  });
  vm.runInContext(SCRIPT.replace("__CLAVE__", () => clave), ctx);
  const enviaDePlugin = (m) => ctx.onmessage({ data: { pluginMessage: m } });
  return { root, document, haciaPlugin, sockets, enviaDePlugin, ctx, clave };
}

test("ui.html: HMAC-SHA256 en JS puro coincide byte a byte con node:crypto", () => {
  const { ctx } = montaUI("clave-secreta-123");
  const esperado = createHmac("sha256", "clave-secreta-123").update("srv:abc123:reto456").digest("hex");
  assert.equal(ctx.hmacSha256("clave-secreta-123", "srv:abc123:reto456"), esperado);
});

test("ui.html: nunca envía CLAVE en claro, rechaza puente falso y no obedece órdenes antes de bienvenido", () => {
  const clave = "f".repeat(48), ui = montaUI(clave);
  ui.enviaDePlugin({ tipo: "panel", directo: false, ocupado: null, archivo: "UI", pagina: "P1", version: "0.1.0", tarjetas: [] });
  assert.equal(ui.sockets.length, 1);
  const ws = ui.sockets[0]; ws.abre();
  // Primer mensaje es saludo con nonce, jamás la clave
  assert.equal(ws.sent.length, 1); assert.equal(ws.sent[0].tipo, "saludo"); assert.equal(ws.sent[0].clave, undefined);
  assert.ok(!JSON.stringify(ws.sent).includes(clave));
  // Orden antes de bienvenido se ignora por completo
  const antes = ui.haciaPlugin.length;
  ws.recibe({ tipo: "orden", id: "evil", accion: "leer", datos: {} });
  assert.equal(ui.haciaPlugin.length, antes, "no debe pasar órdenes antes de bienvenido");
  // Reto con sello falso cierra la conexión sin mandar prueba y conserva el aviso tras onclose
  ws.recibe({ tipo: "reto", reto: "11223344", sello: "0".repeat(64) });
  assert.equal(ws.closed, true); assert.equal(ws.sent.length, 1);
  assert.match(ui.root.querySelector("#txt").textContent, /clave no coincide|otro programa/i);
});

test("ui.html: rechaza bienvenido sin reto verificado (impostor no puede leer el diseño)", () => {
  const ui = montaUI("d".repeat(48));
  ui.enviaDePlugin({ tipo: "panel", directo: false, ocupado: null, archivo: "UI", pagina: "P1", version: "0.1.0", tarjetas: [] });
  const ws = ui.sockets[0]; ws.abre();
  const antes = ui.haciaPlugin.length;
  // Un servidor impostor salta el reto y manda bienvenido directo + una orden leer
  ws.recibe({ tipo: "bienvenido" });
  ws.recibe({ tipo: "orden", id: "robo", accion: "leer", datos: { id: "pagina" } });
  assert.equal(ws.closed, true, "debe cerrar al recibir bienvenido sin reto");
  assert.equal(ui.haciaPlugin.length, antes, "nunca debe pasar la orden al plugin");
  assert.match(ui.root.querySelector("#txt").textContent, /Otro programa/);
});

test("ui.html: handshake HMAC mutuo completo y cola de pendientes", () => {
  const clave = "c".repeat(48), ui = montaUI(clave);
  ui.enviaDePlugin({ tipo: "panel", directo: false, ocupado: null, archivo: "UI", pagina: "P1", version: "0.1.0", tarjetas: [] });
  ui.enviaDePlugin({ tipo: "lista", id: "o1", cambios: 2 }); // llega antes de bienvenido -> pendientes
  const ws = ui.sockets[0]; ws.abre();
  const nonce = ws.sent[0].nonce, reto = "deadbeef";
  const sello = createHmac("sha256", clave).update("srv:" + nonce + ":" + reto).digest("hex");
  ws.recibe({ tipo: "reto", reto, sello });
  assert.equal(ws.sent.length, 2); assert.equal(ws.sent[1].tipo, "hola");
  const pruebaEsp = createHmac("sha256", clave).update("cli:" + nonce + ":" + reto).digest("hex");
  assert.equal(ws.sent[1].prueba, pruebaEsp);
  ws.recibe({ tipo: "bienvenido" });
  assert.ok(ws.sent.some((m) => m.tipo === "lista" && m.id === "o1"), "pendientes se vacía al conectar");
  ws.recibe({ tipo: "orden", id: "o2", accion: "resumen", datos: {} });
  assert.ok(ui.haciaPlugin.some((m) => m.tipo === "orden" && m.id === "o2"));
});

test("ui.html: botón No rechaza y botón Aplicar aplica (nunca al revés)", () => {
  const ui = montaUI();
  ui.enviaDePlugin({ tipo: "panel", directo: false, ocupado: null, archivo: "UI", pagina: "P1", version: "0.1.0", tarjetas: [{ id: "t1", tipo: "cambios", titulo: "Cambiar texto", estado: "lista", total: 1, lineas: [{ que: "cambia", nombre: "Título", campo: "texto", antes: "A", despues: "B" }] }] });
  const botones = ui.root.querySelector("#lista").findAll((n) => n.tagName === "BUTTON");
  const btnAplica = botones.find((b) => b.textContent === "Aplicar");
  const btnNo = botones.find((b) => b.textContent === "No");
  assert.ok(btnAplica && btnNo);
  btnNo.onclick();
  assert.deepEqual(ui.haciaPlugin.at(-1), { tipo: "rechaza", id: "t1" });
  btnAplica.onclick();
  assert.deepEqual(ui.haciaPlugin.at(-1), { tipo: "aplica", id: "t1" });
});

test("ui.html: tarjetas con >200 cambios permiten expandir desde Para nerds y ver todos", () => {
  const ui = montaUI();
  const lineas = Array.from({ length: 250 }, (_, i) => ({ que: i === 0 ? "borra" : "cambia", nombre: "N" + i, campo: "texto", antes: "a", despues: "b" }));
  ui.enviaDePlugin({ tipo: "panel", directo: false, ocupado: null, archivo: "UI", pagina: "P1", version: "0.1.0", tarjetas: [{ id: "t2", tipo: "cambios", titulo: "Muchos", estado: "lista", total: 250, borrados: 1, lineas }] });
  // Por defecto la lista técnica está oculta tras "Para nerds"
  assert.equal(ui.root.querySelector("#lista").findAll((n) => n.tagName === "UL").length, 0);
  const btnNerds = ui.root.querySelector("#lista").findAll((n) => n.tagName === "BUTTON").find((b) => /Para nerds/.test(b.textContent));
  assert.ok(btnNerds); btnNerds.onclick();
  const ul1 = ui.root.querySelector("#lista").findAll((n) => n.tagName === "UL")[0];
  assert.equal(ul1.children.length, 201); // 200 visibles + botón "Ver los 50 cambios restantes"
  const verMas = ul1.children[200].findAll((n) => n.tagName === "BUTTON")[0];
  assert.match(verMas.textContent, /50/);
  verMas.onclick();
  const ul2 = ui.root.querySelector("#lista").findAll((n) => n.tagName === "UL")[0];
  assert.equal(ul2.children.length, 250);
});

test("ui.html: slider Antes/Después, tour Spotlight, Para nerds y motivo en No/Descartar", () => {
  const clave = "e".repeat(48), ui = montaUI(clave);
  ui.enviaDePlugin({
    tipo: "panel", directo: false, seguir: true, ocupado: null, archivo: "UI", pagina: "P1", version: "0.1.0",
    tarjetas: [
      { id: "v1", tipo: "codigo", titulo: "Arreglo visual", estado: "por_confirmar", tocadas: [{ id: "1:2", nombre: "Título" }, { id: "1:3", nombre: "Botón" }] },
      { id: "v0", tipo: "cambios", titulo: "Pendiente", estado: "lista", total: 1, lineas: [{ id: "1:2", que: "cambia", nombre: "Título", campo: "texto", antes: "A", despues: "B" }] },
    ],
  });
  ui.enviaDePlugin({ tipo: "visual", id: "v1", antes: { id: "1:1", nombre: "Pantalla", src: "data:image/png;base64,AAA" }, despues: { id: "1:1", nombre: "Pantalla", src: "data:image/png;base64,BBB" } });
  const imgs = ui.root.querySelector("#lista").findAll((n) => n.tagName === "IMG");
  assert.equal(imgs.length, 2);
  const range = ui.root.querySelector("#lista").findAll((n) => n.tagName === "INPUT" && n.type === "range")[0];
  range.value = "25"; range.oninput();
  assert.equal(imgs[1].style.clipPath, "inset(0 75% 0 0)");
  // Ver antes solo actúa al mantener apretado (sin onclick que lo deje pegado)
  const hold = ui.root.querySelector("#lista").findAll((n) => n.tagName === "BUTTON").find((b) => b.textContent === "Ver antes");
  assert.equal(hold.onclick, undefined);
  hold.onpointerdown(); assert.equal(imgs[1].style.clipPath, "inset(0 0% 0 0)");
  hold.onpointerup(); assert.equal(imgs[1].style.clipPath, "inset(0 75% 0 0)");
  // Tour Spotlight
  const botones = ui.root.querySelector("#lista").findAll((n) => n.tagName === "BUTTON");
  botones.find((b) => b.textContent === "→").onclick();
  assert.deepEqual(ui.haciaPlugin.at(-1), { tipo: "enfoca", id: "1:3" });
  botones.find((b) => b.textContent === "Todo").onclick();
  assert.deepEqual(ui.haciaPlugin.at(-1), { tipo: "enfoca", ids: ["1:2", "1:3"] });
  // Abrir Para nerds en v0 y clicar la capa
  botones.find((b) => /Para nerds/.test(b.textContent)).onclick();
  ui.root.querySelector("#lista").findAll((n) => n.tagName === "LI")[0].onclick();
  assert.deepEqual(ui.haciaPlugin.at(-1), { tipo: "enfoca", id: "1:2" });
  // Escribir motivo y apretar No envía motivo al plugin
  const inputsMotivo = ui.root.querySelector("#lista").findAll((n) => n.tagName === "INPUT" && n.className === "motivo");
  inputsMotivo[1].value = "muy oscuro"; inputsMotivo[1].oninput();
  ui.root.querySelector("#lista").findAll((n) => n.tagName === "BUTTON").find((b) => b.textContent === "No").onclick();
  assert.deepEqual(ui.haciaPlugin.at(-1), { tipo: "rechaza", id: "v0", motivo: "muy oscuro" });
});
