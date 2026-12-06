# OAXACO BOT 🌵

Bot de WhatsApp con temática de Oaxaca y anime.

## Requisitos

- Node.js 22 o superior.
- Una cuenta de WhatsApp para vincular el bot.
- El bot debe ser administrador del grupo para ejecutar acciones de moderación.

## Preparación

1. Instala las dependencias con `npm install`.
2. Copia `.env.example` a `.env`.
3. En `.env`, configura `BOT_NUMBER` con tu número en formato internacional, solo dígitos y sin el signo +.
4. Configura `BOT_OWNER` en `.env` con tu número personal de WhatsApp en formato internacional, solo dígitos (no es el número del bot).
5. Ejecuta `npm run check` para revisar sintaxis y `npm test` para correr las pruebas automáticas de medios.
6. Ejecuta `npm start`.
7. Si aparece el código de vinculación, introdúcelo en WhatsApp desde **Dispositivos vinculados → Vincular dispositivo → Vincular con número de teléfono**.

No compartas el código de vinculación ni la carpeta `OaxacoSessions`.

## Comandos principales

- General: `.menu`, `.ping`, `.uptime`, `.id`, `.userinfo`, `.getpp`.
- Imágenes y stickers: `.pin` / `.img` / `.imagen` buscan imágenes en Pinterest y envían hasta 5 resultados agrupados en un solo álbum de WhatsApp cuando hay al menos dos imágenes. `.sticker`, `.toimg`, `.sa`.
- Audio y video: `.play` / `.audio` buscan pistas completas descargables en Jamendo cuando el artista lo permite (`JAMENDO_CLIENT_ID` gratuito en `.env`); si no hay pista autorizada, avisan sin dividir archivos. Los enlaces de YouTube solo se descargan si se verifica licencia Creative Commons o dominio público. `.play2` / `.video` buscan y envían un video de Wikimedia Commons solo si sus metadatos indican una licencia abierta reconocida.
- Redes sociales: `.tiktok` / `.tt`, `.instagram` / `.ig` / `.reel` y `.facebook` / `.fb` / `.fbdl` procesan enlaces públicos compatibles y envían el medio al chat. `.play2` / `.video` buscan y envían videos MP4/WebM/OGG de licencia abierta desde Wikimedia Commons; también aceptan enlaces directos autorizados.
- Subbots: `.addbot 521XXXXXXXXXX` vincula un número secundario por código; `.subbots` muestra todos y su estado; `.botprimario 1` elige el subbot principal o `.botprimario main` devuelve el rol a OAXACO BOT. Requiere configurar `BOT_OWNER` en `.env`.
- Diversión: `.top [1-10] categoría`, `.topg`, `.topguapos`, `.topguapas`, `.topcrush`, `.topmemes`, `.8ball`, `.moneda`, `.dado`, `.elegir`, `.chiste`, `.meme`, `.ppt`, `.trivia`, `.responder`, `.adivina`, `.acertijo`, `.solucion`, `.cineemoji`, `.cine`, `.verdadfalso`, `.vf`, `.reto`, `.ship`, `.parejas`, `.kiss`, `.love`, `.hug`, `.happy`, `.dance`, `.wave`, `.pat`, `.highfive`, `.choca` y más reacciones anime.
- Grupo: `.infogrupo`, `.admins`, `.linkgrupo`, `.encuesta`, `.setname`, `.setdesc`, `.cerrar`, `.abrir`, `.promote`, `.demote`, `.kick`, `.mute`, `.unmute`, `.warn`, `.warnings`, `.delwarn`, `.resetwarn`, `.antilink on/off`, `.del`.

## Notas importantes

- `.play` / `.audio` buscan en el catálogo de Jamendo y envían un único MP3 completo únicamente si el campo `audiodownload_allowed` está activo y la pista declara licencia Creative Commons. El límite es 15 minutos y 16 MB; nunca se divide en partes. Para activar la búsqueda, crea una aplicación gratuita en el portal de desarrolladores de Jamendo y coloca su `client_id` en `JAMENDO_CLIENT_ID` dentro de `.env`. No publiques ese archivo. Los enlaces directos se validan por tipo y tamaño. `.play2` / `.video` consultan Wikimedia Commons y solo descargan videos con licencia abierta reconocida; el límite es 48 MB.
- La IA conversacional está pendiente de integrar un proveedor verificado y compatible; el comando `.ia` informa ese estado y no envía mensajes a servicios externos.
- `.pin` / `.img` / `.imagen` buscan imágenes en Pinterest y envían hasta 5 resultados agrupados en un álbum cuando hay al menos dos; también aceptan enlaces directos de imagen.
- `.mute` es una moderación del bot: elimina mensajes de la persona silenciada mientras el bot está conectado.
- `.sa` sin video genera un efecto de sonido. Al responder a un video, intenta crear un sticker animado con el audio del video (máximo 25 segundos). El sticker con audio usa un formato no oficial de WhatsApp y puede no ser compatible con todos los clientes.
- Los módulos heredados de `modules/` son archivos de referencia y no todos están conectados al manejador principal.
- La revisión automática de GitHub instala dependencias, comprueba la sintaxis JavaScript y ejecuta pruebas automatizadas sin conexión para los módulos de audio y video; no sustituye una prueba real de WhatsApp. El descargador de YouTube también exige una duración informada y verificable antes de procesar el archivo.

## Seguridad

- Nunca subas `.env`, códigos de vinculación ni archivos de sesión.
- No compartas la carpeta `OaxacoSessions`.
- No uses los comandos de moderación sin autorización del grupo.
