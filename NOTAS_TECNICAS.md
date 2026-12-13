# Notas técnicas

## Arquitectura
Sitio estático, sin build ni backend. Se sirve con GitHub Pages desde la rama `main`.

| Archivo | Qué hace |
|---|---|
| `index.html` | Interfaz, estado y eventos (todo en un archivo). |
| `core.js` | Lógica pura sin red ni DOM: lectura de códigos GS1/EAN, Código Nacional, fechas, textos. Se prueba en Node. |
| `sources.js` | Consultas a las bases de datos (recibe `fetch` por parámetro para poder probarlo sin red). |
| `sw.js` | Service worker: la app funciona sin conexión. Red primero, caché si falla. |
| `vendor/zxing.min.js` | `@zxing/library` 0.21.3 (Apache-2.0), copiado en local para que funcione offline. |
| `tests/core.test.js` | 22 pruebas sin dependencias: `node tests/core.test.js`. |

Los datos viven en `localStorage` (clave `botiquin.v1`), lista de objetos `{id,name,cat,exp,desc,dose,cn?,nreg?,added}`. `exp` es `AAAA-MM-DD`; si el usuario elige mes y año, se guarda el último día del mes, como en los envases.

## Por qué así
- **Sin repo de datos:** los datos de salud no salen del móvil, así que no hace falta persistencia en GitHub. Un solo repo de código, público (Pages gratis).
- **Dosis escrita por el usuario:** la app nunca la rellena sola. Una dosis mal copiada es peligrosa; solo se enlaza al prospecto oficial.
- **Un lector por tipo de código:** ver "Bugs y lecciones".
- **Red primero en el service worker:** un `git push` se ve en cuanto hay conexión, sin gestionar versiones de caché. Las consultas a CIMA y openFDA no pasan por el service worker.

## Fuentes de datos (orden de búsqueda)
1. **CIMA (AEMPS)**, `https://cima.aemps.es/cima/rest/`: `medicamentos?cn=` (se prueba con 6 y con 7 dígitos), `medicamento?nregistro=` (principios activos, ATC), `docSegmentado/.../2` (prospecto, sección 1 "para qué se utiliza"). Búsqueda por nombre: `medicamentos?nombre=` y `medicamentos?practiv1=`.
2. **openFDA NDC** (`api.fda.gov/drug/ndc.json`) si el código parece un UPC/NDC de EE. UU.
3. Si nada responde: el código y la caducidad leídos se conservan y se escribe el nombre a mano.

### Códigos de envase en España
- Data Matrix GS1: `(01)` código de producto, `(21)` serie, `(10)` lote, `(17)` caducidad AAMMDD (día `00` = fin de mes). Orden variable.
- Si el producto es NTIN, empieza por `0847000` + Código Nacional de 6 dígitos + dígito de control. Si es GTIN, el CN va en `(712)` con 7 dígitos.
- Envases antiguos: EAN-13 `847000` + CN(6) + control.

## Límites conocidos
- **CORS de CIMA sin comprobar desde un navegador real.** Las pruebas usan respuestas simuladas. Si en el móvil sale "No pude consultar las bases de datos" con conexión, probablemente CIMA bloquea el origen `github.io`. Solución: un proxy mínimo (Cloudflare Worker) que añada `Access-Control-Allow-Origin` y apuntar `CIMA` en `sources.js` a él.
- La forma exacta de las respuestas de CIMA para `atcs` y `docSegmentado` se tomó de su documentación (v1.23); si cambia, `sources.js` cae a la descripción de reserva (principio activo + grupo ATC).
- Solo cubre medicamentos de España y, en parte, EE. UU. No hay fuente para otros países ni para productos sin código.
- La lectura con cámara se probó en Chrome con cámara simulada, no en un iPhone real.
- `localStorage` es por origen: si cambia la dirección de la app, los datos no se mudan solos (usar Exportar/Importar).

## Bugs y lecciones
- **ZXing no lee Data Matrix si se le piden también códigos de barras** en la lectura continua (`BrowserMultiFormatReader`): nunca llama al callback con resultado. Solución: un `MultiFormatReader` por tipo y un bucle propio sobre fotogramas del vídeo.
- **ZXing devuelve el GS1 con un carácter GS (`\x1d`) delante** (el FNC1 inicial). `parseCode` lo quita; hay pruebas con la salida real de la librería.
- **Sin separadores GS** un campo variable "se come" a los siguientes: se rescata la caducidad buscando `17AAMMDD` con aspecto razonable.
- `object-fit: cover` en el vídeo recorta lo que ve el usuario, pero la lectura usa el fotograma completo.
- Los nombres de CIMA vienen en mayúsculas con unidades en minúsculas ("IBUPROFENO CINFA 600 mg"): `nice()` decide por proporción de palabras en mayúsculas.

## Cómo se probó
Pruebas de lógica (`tests/`) más una prueba de extremo a extremo con Playwright y Chrome: cámara simulada con un Data Matrix GS1 generado, CIMA simulado, alta, ficha, sugerencias por nombre y carga sin conexión. El guion no está en el repositorio.

## QR del prospecto (añadido 2026-12-13)
- Las cajas llevan además un QR con enlace `cima.aemps.es/cima/dochtml/p/<nregistro>/…`. El escáner ahora lee QR_CODE (lector propio, como el resto) y `parseCode` devuelve `kind:'url'` + `nreg`; `onCode` consulta CIMA con `fromNregistro`.
- Ese QR NO contiene caducidad ni lote: sigue viniendo del Data Matrix (cuadradito) o a mano.
- Lección: con la foto completa de la caja (2576 px) ZXing no ve el QR (muy pequeño); recortado sí. En uso real hay que acercar la cámara al código.

## Buscador (añadido 2026-12-13)
- Campo `#q` bajo los contadores (oculto si el botiquín está vacío). Filtra en vivo en las dos vistas (Armario y Por fecha) por nombre, descripción, dosis y nombre del estante; sin distinguir mayúsculas ni acentos (`norm`), todas las palabras deben coincidir.
- Sin resultados: «No tienes «x»» y botón para añadirlo con el nombre ya puesto.
- La caché del service worker sube a `botiquin-v3` para que el iPhone recoja la versión nueva.
