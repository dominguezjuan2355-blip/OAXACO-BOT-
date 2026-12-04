# OAXACO BOT

Bot de WhatsApp inspirado en anime y en Oaxaca.

## Estado

Proyecto en preparación. Los módulos se añadirán y probarán antes de anunciar que están disponibles.

## Requisitos

- Node.js 22 o superior
- Una cuenta de WhatsApp para vincular el bot

## Seguridad

No subas credenciales, códigos de vinculación ni archivos de sesión al repositorio.


## Comando .sa

- `.sa` sin archivo: genera y envía un efecto de sonido aleatorio.
- `.sa` respondiendo a un video: crea un sticker animado que lleva el audio original del video, con un máximo de 25 segundos.
- Los modos son independientes: las imágenes no activan `.sa`.
- El sticker con sonido usa una extensión no oficial del protocolo de WhatsApp y puede dejar de funcionar si WhatsApp cambia el formato.
- FFmpeg se instala automáticamente como dependencia mediante `ffmpeg-static`.
