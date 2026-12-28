---
name: figma-universal
description: Lee, dibuja y modifica diseños en Figma desde la terminal con el comando figu. Úsala cuando la persona pida ver, crear, cambiar, revisar o exportar algo en Figma. Cada cambio lo aprueba la persona con un botón en el plugin.
---

# Figma con figu

`figu` habla con el plugin **Figma MCP Universal**, abierto en Figma. No necesita canales ni claves.

## Orden de trabajo
1. `figu resumen`: qué archivo es, qué hay seleccionado y los componentes, variables y estilos que ya existen. Reutilízalos. Si sale con 4, pide que abran el plugin: Plugins → Development → Figma MCP Universal. Si sigue fallando, `figu doctor`.
2. `figu leer` solo lo necesario: por id, `seleccion` o `pagina`, o buscando con `--tipo`, `--nombre` y `--texto`. Pide **varios ids en un solo comando** y, en búsquedas grandes, solo los campos que uses: `figu leer pagina --tipo TEXT --campos texto`. Si no aparece `nombre`, es igual al texto.
3. Propón los cambios (abajo).
4. `figu foto <id> --dir fotos` y **mira la imagen** antes de decir que quedó bien.

## Cambiar
Todo lo que escribe aparece como una tarjeta en el plugin y espera a la persona. Dile que la revise.

**Lista de cambios: es lo primero que hay que intentar**, porque la persona ve el antes y el después.
```bash
figu cambios - --titulo "Corregir el botón de pago" <<'J'
[{"id":"12:34","texto":"Pagar ahora","relleno":"var:Acción"},
 {"id":"12:40","borrar":true},
 {"crear":"marco","como":"$caja","dentroDe":"12:3","nombre":"Aviso","x":16,"y":80,"ancho":343,"alto":64,"relleno":"#FFF4C2","radio":12},
 {"crear":"texto","dentroDe":"$caja","texto":"Falta poco","x":16,"y":20,"letra":16}]
J
```
- **Campos:** `nombre texto x y ancho alto visible bloqueado opacidad relleno borde grosor radio letra fuente separacion margen`. Para leer está además `caja` (x, y, ancho, alto).
- **Colores:** `#RRGGBB`, `#RRGGBB/50` (transparencia), `var:Nombre` o `null`.
- **Crear:** `marco texto rectangulo elipse seccion`, `svg` (con `"svg":"<svg…"`), `copia`, `instancia` y `componente` (con `"de":"id"`). `como` le da un nombre para usarlo después en la misma lista.
- **Mover de lugar:** `dentroDe` e `indice`.
- **En la página actual (o `--en <id>`):** `figu masivo texto "Pagar" "Saldar"`, `figu masivo color "#FF0000" "var:Error"`, `figu masivo nombre "Frame" "Pantalla"`.

**Programa: solo si la lista no alcanza.** Es JavaScript con la API de plugins.
```bash
figu codigo receta.js --titulo "Numerar las pantallas" --datos '{"desde":1}'
```
- Es el cuerpo de una función async: usa `await`, y `return` para devolver algo.
- Recibe `figma`, `datos`, `console` y `ayuda`: `nodo(id)`, `letras(texto)` (carga la letra antes de escribir), `pon(nodo, {campos})`, `svg(dibujo, padre, x, y)`, `pide(condición, "por qué")`, `avance(0.5, "Pintando…")` y `respira()`.
- Usa las versiones `Async`: `getNodeByIdAsync`, `getMainComponentAsync`, `loadFontAsync`.
- Comprueba con `ayuda.pide` antes de tocar nada, y llama a `ayuda.respira()` cada cierto rato: sin eso la persona no lo puede cancelar.
- No uses `figma.ui`, `commitUndo` ni `triggerUndo`: de eso se encarga el plugin.
- El plugin solo detecta cambios en la página actual. Si tocas variables, estilos u otras páginas, dilo en `--detalle`.
- Después de ejecutarlo, la persona decide si lo conserva. Mientras tanto puedes sacar fotos.
- Guarda los que se repitan como archivos `.js` en el proyecto, con `// titulo:` y `// detalle:` al principio.

## Lo que responde
- **PENDIENTE o SIGUE (sale con 3):** falta que aprueben o que termine. **No lo mandes de nuevo:** `figu espera <orden>`.
- **RECHAZADO:** la persona no quiso. Pregunta antes de insistir.
- **CAMBIO_EL_ARCHIVO o NO_CALZA:** vuelve a leer y prepáralo otra vez.
- **CANCELADO:** la persona lo detuvo y se deshizo. Pregunta qué quiere cambiar.
- **DESCONECTADO o SOLTADO:** no se sabe si alcanzó a hacerse. Mira cómo quedó antes de repetir.
- **NADA:** ya estaba así, o la búsqueda no encontró nada.
- **OCUPADO:** falta que la persona elija Conservar o Descartar en el anterior.
- **`comprobado: false`:** algo no quedó como se pidió; está en `distintos`. Cuéntalo, no digas que quedó listo.

## Revisar
`figu revisar <id>` separa `falla`, `revisar` y `aviso`. Lo que está en `revisar` no se pudo medir: mira una foto. No corrijas todo por tu cuenta; muestra lo importante y pregunta.
