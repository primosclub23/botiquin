# Botiquín

App personal para controlar los medicamentos de casa y sus caducidades. Funciona en el iPhone como una app instalada, sin tiendas ni servidores.

- **Armario:** estantes por categoría; cada caja lleva una lengüeta verde, ámbar o roja según su caducidad.
- **Escáner:** lee el código Data Matrix o las barras de la caja, busca el medicamento y rellena nombre, para qué sirve y caducidad.
- **Datos:** se guardan solo en el móvil (localStorage). No hay cuenta ni servidor.

## Instalar en el iPhone

1. Abre `https://primosclub23.github.io/botiquin/` en **Safari**.
2. Toca Compartir y luego **Añadir a pantalla de inicio**.
3. Abre la app desde el icono y acepta el permiso de cámara la primera vez.

## Actualizar la app

1. Cambia los archivos.
2. `node tests/core.test.js` (debe terminar con "pruebas correctas").
3. `git add <archivos>` · `git commit` · `git push`.
4. GitHub Pages publica en uno o dos minutos. La app instalada coge la versión nueva la próxima vez que se abre con conexión. Los datos del botiquín no se tocan.

## Copia de seguridad

Al final de la pantalla hay **Exportar copia** e **Importar copia** (archivo JSON). Hazla de vez en cuando: si borras la app del móvil, los datos se van con ella.

## Aviso

La información de los medicamentos es orientativa y no sustituye al prospecto ni a tu médico o farmacéutico. La dosis la escribes tú.

Detalles técnicos en [NOTAS_TECNICAS.md](NOTAS_TECNICAS.md).
