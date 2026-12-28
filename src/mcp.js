// Las mismas órdenes, como servidor MCP por entrada y salida estándar (compatible con Claude Code, Antigravity y OpenCode).
import { createInterface } from "node:readline"; import { estado, orden, espera } from "./cliente.js"; import { VERSION } from "./comun.js";
const t = (description) => ({ type: "string", description }), n = (description) => ({ type: "number", description }), b = (description) => ({ type: "boolean", description });
const ids = { anyOf: [{ type: "string" }, { type: "array", items: { type: "string" } }], description: "Id de capa, lista de ids, “seleccion” o “pagina”" };
const archivo = t("Nombre del archivo, si hay varios abiertos"), titulo = t("Qué hace, en pocas palabras. La persona lo lee antes de aprobar"), lee = { readOnlyHint: true }, escribe = { readOnlyHint: false, destructiveHint: true };
const lista = (v) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(",").map((x) => x.trim()).filter(Boolean) : undefined);
const opDe = (d) => ({ archivo: d.archivo, espera: typeof d.espera === "number" && Number.isFinite(d.espera) && d.espera >= 0 ? Math.min(d.espera, 3600) : 50 });
const sinMeta = (d) => { const { archivo: _a, espera: _e, ...r } = d; return r; };
const HERRAMIENTAS = [
  ["figma_estado", "Dice si Figma está conectado, qué archivo es y qué órdenes hay.", {}, [], lee, () => estado()],
  ["figma_resumen", "Lo que ya existe en todo el archivo: páginas, marcos, componentes de todas las páginas, variables y estilos. Úsalo antes de diseñar, para reutilizar.", { archivo }, [], lee, (d) => orden("resumen", {}, opDe(d))],
  ["figma_tokens", "Exporta todas las variables locales del archivo en formato json o css (sin límite de 80 ni plan Enterprise).", { formato: { type: "string", enum: ["json", "css"], description: "Formato de salida: json (defecto) o css" }, archivo }, [], lee, (d) => orden("tokens", sinMeta(d), opDe(d))],
  ["figma_leer", "Lee capas. Con tipo, nombre o texto busca en todo lo que hay adentro.", { id: ids, hondo: n("Niveles hacia adentro; 1 si no se dice"), tipo: t("TEXT, FRAME, INSTANCE… (admite lista separada por comas)"), nombre: t("Expresión regular"), texto: t("Expresión regular"), campos: { type: "array", items: { type: "string" } }, max: n("Máximo de capas"), ocultas: b("Incluir capas ocultas dentro de instancias"), archivo }, [], lee, (d) => { const r = sinMeta(d); if (r.tipo) r.tipo = lista(r.tipo); return orden("leer", r, opDe(d)); }],
  ["figma_foto", "Fotos de capas, para mirar cómo quedaron.", { id: ids, escala: n("1 si no se dice"), archivo }, ["id"], lee, (d) => orden("foto", { ...sinMeta(d), formato: "png" }, opDe(d))],
  ["figma_revisar", "Revisa contraste, textos cortados, botones chicos, colores sueltos y nombres por defecto.", { id: t("Id de capa, “seleccion” o “pagina”"), sin: { type: "array", items: { type: "string" } }, max: n("Máximo por categoría"), archivo }, [], lee, (d) => orden("revisar", sinMeta(d), opDe(d))],
  ["figma_ver", "Selecciona y enfoca una o varias capas en Figma.", { id: ids, archivo }, ["id"], lee, (d) => orden("ver", sinMeta(d), opDe(d))],
  ["figma_cambios", "Propone una lista de cambios. La persona ve el antes y el después y aprieta Aplicar en el plugin. Prefiere esto antes que figma_codigo.", { titulo, detalle: t("Una frase más, si ayuda"), cambios: { type: "array", items: { type: "object", additionalProperties: true }, description: "Cada item: {id, ...campos} o {id, borrar:true} o {crear:'marco|texto|rectangulo|elipse|svg|copia|instancia|componente|seccion', como:'$ref', dentroDe:'id|$ref', de:'id|$ref', indice, ...campos}. Campos: nombre, texto, x, y, ancho, alto, relleno, borde, grosor, opacidad (0..1), radio, letra, fuente ('Inter/Bold'), separacion, margen ('16' o '8 16 8 16'), visible, bloqueado. Colores: '#RRGGBB', '#RRGGBB/50', 'var:Nombre', o null para quitar." }, archivo }, ["titulo", "cambios"], escribe, (d) => orden("cambios", sinMeta(d), opDe(d))],
  ["figma_masivo", "Reemplaza texto, color o nombre en la página actual (o dentro de una capa).", { que: { type: "string", enum: ["texto", "color", "nombre"], description: "Qué reemplazar" }, de: t("Valor o patrón a buscar"), a: t("Nuevo valor"), en: t("Id de contenedor (por defecto la página actual)"), regex: b("Tratar “de” como expresión regular"), ocultas: b("Incluir capas ocultas dentro de instancias"), titulo, archivo }, ["que", "de", "a"], escribe, (d) => orden("masivo", sinMeta(d), opDe(d))],
  ["figma_codigo", "Ejecuta JavaScript con la API de plugins de Figma, para lo que figma_cambios no alcanza. La persona lo aprueba y después decide si lo conserva. Usa return para devolver algo.", { titulo, detalle: t("Qué capas toca y por qué"), codigo: t("Cuerpo de una función async. Recibe figma, datos, ayuda y console"), datos: { type: "object", additionalProperties: true, description: "Datos opcionales accesibles como datos" }, archivo }, ["titulo", "codigo"], escribe, (d) => orden("codigo", sinMeta(d), opDe(d))],
  ["figma_espera", "Sigue esperando una orden pendiente (o la decisión Conservar/Descartar si pasas decision:true). Úsalo en vez de mandarla de nuevo.", { orden: t("El id de la orden"), decision: b("Esperar hasta que la persona elija Conservar o Descartar") }, ["orden"], lee, (d) => espera(d.orden, 50, !!d.decision)],
];
const di = (m) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
const PROTOCOLOS = new Set(["2025-06-18", "2025-03-26", "2024-11-05"]);
async function atiende(m) {
  if (!m || typeof m !== "object" || Array.isArray(m)) return di({ id: null, error: { code: -32600, message: "Solicitud inválida." } });
  if (m.id === undefined) return;
  if (m.method === "initialize") {
    const pv = m.params && PROTOCOLOS.has(m.params.protocolVersion) ? m.params.protocolVersion : "2025-06-18";
    return di({ id: m.id, result: { protocolVersion: pv, capabilities: { tools: {} }, serverInfo: { name: "figma-mcp-universal", version: VERSION }, instructions: "Lee antes de cambiar. Todo cambio lo aprueba la persona en el plugin: si queda PENDIENTE, avísale y usa figma_espera; nunca lo mandes de nuevo. Después de cambiar, mira una foto." } });
  }
  if (m.method === "ping") return di({ id: m.id, result: {} });
  if (m.method === "tools/list") return di({ id: m.id, result: { tools: HERRAMIENTAS.map(([name, description, properties, required, annotations]) => ({ name, description, inputSchema: { type: "object", properties, required }, annotations })) } });
  if (m.method === "tools/call") {
    if (!m.params || typeof m.params !== "object" || typeof m.params.name !== "string") return di({ id: m.id, error: { code: -32602, message: "Faltan parámetros de herramienta." } });
    const h = HERRAMIENTAS.find((x) => x[0] === m.params.name); if (!h) return di({ id: m.id, error: { code: -32602, message: "No conozco esa herramienta." } });
    let r; try { const d = (m.params.arguments && typeof m.params.arguments === "object" && !Array.isArray(m.params.arguments)) ? m.params.arguments : {}; r = await h[5](d); } catch (e) { r = { ok: false, error: { codigo: "FALLO", texto: e.message } }; }
    const fotos = (r.resultado && r.resultado.fotos) || [], content = fotos.map((f) => ({ type: "image", data: f.base64, mimeType: "image/" + f.formato }));
    if (fotos.length) r = { ...r, resultado: { fotos: fotos.map(({ base64, ...f }) => f) } };
    return di({ id: m.id, result: { content: [{ type: "text", text: JSON.stringify(r) }, ...content], isError: r.ok === false && !r.pendiente } });
  }
  di({ id: m.id, error: { code: -32601, message: "No existe ese método." } });
}
export function mcp() {
  let activos = 0, cerrando = false;
  const revisaFin = () => { if (cerrando && activos === 0) process.exit(0); };
  createInterface({ input: process.stdin }).on("line", (l) => {
    if (!l.trim()) return;
    let m; try { m = JSON.parse(l); } catch { return di({ id: null, error: { code: -32700, message: "JSON inválido." } }); }
    activos++;
    atiende(m).catch((e) => { if (m && typeof m === "object" && m.id !== undefined) di({ id: m.id, error: { code: -32603, message: e.message } }); }).finally(() => { activos--; revisaFin(); });
  }).on("close", () => { cerrando = true; revisaFin(); });
}
