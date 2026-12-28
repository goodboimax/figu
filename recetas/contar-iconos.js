// titulo: Contar los íconos listos para exportar
// detalle: Solo lee. Lista los componentes de hasta 48 px de la página
const chicos = figma.currentPage.findAllWithCriteria({ types: ["COMPONENT"] }).filter((n) => Math.max(n.width, n.height) <= 48);
return chicos.map((n) => ({ id: n.id, nombre: n.name, ancho: n.width, alto: n.height }));
