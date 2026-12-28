// titulo: Numerar las pantallas
// detalle: Pone 01, 02… a los marcos seleccionados, de izquierda a derecha y de arriba hacia abajo
const pantallas = figma.currentPage.selection.filter((n) => n.type === "FRAME");
ayuda.pide(pantallas.length > 1, "Selecciona las pantallas que quieres numerar.");
pantallas.sort((a, b) => (Math.abs(a.y - b.y) > 50 ? a.y - b.y : a.x - b.x));
let i = (datos && datos.desde) || 1;
for (const n of pantallas) n.name = String(i++).padStart(2, "0") + " · " + n.name.replace(/^\d+ · /, "");
return pantallas.map((n) => n.name);
