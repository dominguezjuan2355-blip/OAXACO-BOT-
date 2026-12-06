# OAXACO BOT — estado del sitio y medios

## Sitio web

La carpeta `web/` contiene la interfaz estática para presentar el proyecto y mostrar el flujo de conexión previsto. El formulario de vinculación sigue deshabilitado: no existe todavía un servidor HTTPS con autenticación, almacenamiento persistente cifrado, protección contra abuso ni un mecanismo seguro de desconexión.

El workflow de GitHub Pages publica únicamente la carpeta `web/`. La página publicada es una presentación; no conecta cuentas por sí sola.

## Vinculación multiusuario: requisitos antes de habilitarla

1. Autenticación individual y verificación de que la persona controla la cuenta que vincula.
2. HTTPS, protección CSRF/origen y límites por IP y cuenta.
3. Solicitudes de código con expiración breve, un solo uso y sin registrar códigos ni números completos.
4. Sesiones aisladas por identificador aleatorio interno.
5. Credenciales cifradas en reposo; claves fuera del repositorio.
6. Almacenamiento persistente, botón de desconexión y eliminación de credenciales por el titular.
7. Pruebas de concurrencia, reinicio, cierre de sesión y aislamiento entre usuarios.

Baileys es una biblioteca no oficial para WhatsApp Web. La vinculación automatizada de cuentas personales puede dejar de funcionar o generar restricciones. La API oficial de WhatsApp Business no ofrece el mismo flujo de vinculación de cuentas personales por código.

## Audio y descargas

- `.play` / `.audio` buscan por nombre en Jamendo mediante su API oficial.
- Solo se seleccionan pistas con `audiodownload_allowed=true` y una URL de licencia Creative Commons. Jamendo documenta ambos campos y permite que cada artista desactive la descarga.
- Se envía un solo archivo MP3 completo; límite actual: 15 minutos y 16 MB. No se divide el audio.
- La búsqueda requiere un `client_id` gratuito de desarrollador guardado como `JAMENDO_CLIENT_ID` en `.env`. Nunca se debe publicar `.env`.
- Los enlaces de YouTube se procesan únicamente si los metadatos permiten verificar Creative Commons o dominio público. Si no se puede verificar la licencia, se rechaza la descarga.
- El módulo heredado `modules/DOWNLOAD/youtube_audio.js` depende de un endpoint externo antiguo y no se reactiva.
- Los archivos de audio directos se validan por tipo y tamaño.

## Pinterest

- `.pin`, `.img`, `.imagen` y `.image` buscan imágenes y envían hasta cinco resultados agrupados en un álbum.
- Para una búsqueda que contiene K-pop, el bot responde con el mensaje humorístico configurado y no realiza la búsqueda.

## Stickers con audio

El comando `.sa` al responder a un video necesita una pista de audio real y compatible. El procesamiento valida el tamaño del video, detecta si contiene audio, limita la duración a 25 segundos, intenta varias calidades para quedar bajo 500 KB y elimina el directorio temporal aunque ocurra un error. Un video sin pista de audio se rechaza con un mensaje claro.

El formato de sticker con sonido utiliza campos no oficiales del protocolo de WhatsApp; la compatibilidad puede variar según la versión de WhatsApp y el dispositivo. La validación de sintaxis no sustituye una prueba real de envío y reproducción.

## Menú animado

El bot utiliza `assets/menu.mp4` como video con reproducción tipo GIF. La ruta se resuelve desde el archivo del manejador, por lo que no depende del directorio desde el que se inicia Node.js. Si el archivo no está disponible, el menú de texto queda como respaldo.

## Validación pendiente

La revisión de sintaxis y las pruebas automáticas deben ejecutarse en GitHub Actions o Codespaces. La búsqueda real y la entrega del MP3 necesitan un `JAMENDO_CLIENT_ID` válido y una prueba en un chat de WhatsApp.
