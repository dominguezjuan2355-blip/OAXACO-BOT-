# OAXACO BOT — estado del sitio y medios

## Sitio web

La carpeta `web/` contiene la interfaz estática para presentar el proyecto y mostrar el flujo de conexión previsto. El formulario de vinculación sigue deshabilitado: no existe todavía un servidor HTTPS con autenticación, almacenamiento persistente cifrado, protección contra abuso ni un mecanismo seguro de desconexión. No debe publicarse un endpoint que genere códigos para visitantes anónimos.

Se añadió un workflow de GitHub Pages para publicar únicamente la carpeta `web/`. Para que el despliegue funcione, Pages debe estar habilitado para el repositorio y el workflow debe tener permiso de despliegue. La página publicada es una presentación; no conecta cuentas por sí sola.

## Vinculación multiusuario: requisitos antes de habilitarla

1. Autenticación individual y verificación de que la persona controla la cuenta que vincula.
2. HTTPS, protección CSRF/origen y límites por IP y cuenta.
3. Solicitudes de código con expiración breve, un solo uso y sin registrar códigos ni números completos.
4. Sesiones aisladas por identificador aleatorio interno, nunca por un número recibido sin verificar.
5. Credenciales cifradas en reposo; claves fuera del repositorio.
6. Almacenamiento persistente, botón de desconexión y eliminación de credenciales por el titular.
7. Pruebas de concurrencia, reinicio, cierre de sesión y aislamiento entre usuarios.

Baileys es una biblioteca no oficial para WhatsApp Web. La vinculación automatizada de cuentas personales puede dejar de funcionar o generar restricciones. La API oficial de WhatsApp Business no ofrece el mismo flujo de vinculación de cuentas personales por código.

## Audio y descargas

- `.play` debe priorizar enlaces de escucha oficiales y grabaciones que el bot tenga permiso para compartir.
- `.ytmp3` y `.ytmp4` se limitan a videos que declaran licencia Creative Commons; no se habilita descarga de música protegida mediante un servicio externo no verificado.
- El módulo heredado `modules/DOWNLOAD/youtube_audio.js` depende de un endpoint externo antiguo y de variables/dependencias que no están declaradas en el proyecto actual. No está conectado al flujo principal y no se debe reactivar tal cual.
- Los archivos temporales se eliminan al terminar el procesamiento.

## Stickers con audio

El comando `.sa` al responder a un video necesita una pista de audio real y compatible. El procesamiento valida el tamaño del video, detecta si contiene audio, limita la duración a 25 segundos, intenta varias calidades para quedar bajo 500 KB y elimina el directorio temporal aunque ocurra un error. Un video sin pista de audio se rechaza con un mensaje claro.

El formato de sticker con sonido utiliza campos no oficiales del protocolo de WhatsApp; la compatibilidad puede variar según la versión de WhatsApp y el dispositivo. La validación de sintaxis no sustituye una prueba real de envío y reproducción.

## Menú animado

El bot utiliza `assets/menu.mp4` como video con reproducción tipo GIF. La ruta ahora se resuelve desde el archivo del manejador, por lo que no depende de desde qué directorio se inicie Node.js. Si el archivo no está disponible, el menú de texto queda como respaldo.
