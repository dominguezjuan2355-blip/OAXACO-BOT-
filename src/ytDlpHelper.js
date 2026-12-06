import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const execFileAsync = promisify(execFile);

function makeTempPrefix(prefix = "media") {
  const random = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return path.join(os.tmpdir(), `${prefix}-${random}`);
}

async function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    await fs.unlink(filePath);
  } catch {
    // Ignorar si ya no existe
  }
}

/**
 * Descarga audio en MP3 usando yt-dlp.
 * Acepta una URL o un texto de búsqueda (ej. "ytsearch1:Daft Punk Around the World").
 */
export async function downloadMp3WithYtDlp(input, timeoutMs = 60000) {
  const cleanInput = String(input || "").trim();
  if (!cleanInput) {
    throw new Error("Falta el enlace o nombre para descargar el MP3.");
  }

  const target = /^https?:\/\//i.test(cleanInput)
    ? cleanInput
    : `ytsearch1:${cleanInput}`;

  const baseTemp = makeTempPrefix("ytmp3");
  const outputTemplate = `${baseTemp}.%(ext)s`;
  const expectedMp3 = `${baseTemp}.mp3`;

  try {
    const { stdout } = await execFileAsync(
      "yt-dlp",
      [
        target,
        "-x",
        "--audio-format",
        "mp3",
        "--audio-quality",
        "0",
        "--no-playlist",
        "--print",
        "%(title)s|||%(uploader)s",
        "-o",
        outputTemplate,
      ],
      {
        timeout: timeoutMs,
        maxBuffer: 10 * 1024 * 1024,
      }
    );

    const lines = String(stdout || "")
      .trim()
      .split("\n")
      .filter(Boolean);
    const metaLine = lines[lines.length - 1] || "";
    const [rawTitle, rawArtist] = metaLine.split("|||");

    const title = (rawTitle || "Audio").trim();
    const artist = (rawArtist || "Desconocido").trim();

    const audioBuffer = await fs.readFile(expectedMp3);
    const safeFileName = `${artist} - ${title}.mp3`
      .replace(/[\\/:*?"<>|]/g, "")
      .trim();

    return {
      title,
      artist,
      fileName: safeFileName,
      mimetype: "audio/mpeg",
      audioBuffer,
    };
  } finally {
    await safeUnlink(expectedMp3);
  }
}

/**
 * Descarga video en MP4 usando yt-dlp (YouTube, TikTok, Instagram, etc.).
 */
export async function downloadVideoWithYtDlp(urlOrQuery, timeoutMs = 90000) {
  const cleanInput = String(urlOrQuery || "").trim();
  if (!cleanInput) {
    throw new Error("Falta el enlace o búsqueda para descargar el video.");
  }

  const target = /^https?:\/\//i.test(cleanInput)
    ? cleanInput
    : `ytsearch1:${cleanInput}`;

  const baseTemp = makeTempPrefix("ytvid");
  const outputTemplate = `${baseTemp}.%(ext)s`;

  try {
    const { stdout } = await execFileAsync(
      "yt-dlp",
      [
        target,
        "-f",
        "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b",
        "--merge-output-format",
        "mp4",
        "--no-playlist",
        "--print",
        "%(title)s",
        "-o",
        outputTemplate,
      ],
      {
        timeout: timeoutMs,
        maxBuffer: 10 * 1024 * 1024,
      }
    );

    const title = String(stdout || "")
      .trim()
      .split("\n")
      .pop()
      ?.trim() || "Video";

    const tmpFiles = await fs.readdir(os.tmpdir());
    const baseNameOnly = path.basename(baseTemp);
    const matchedFile = tmpFiles.find((f) => f.startsWith(baseNameOnly));

    if (!matchedFile) {
      throw new Error("No se encontró el archivo de video generado.");
    }

    const fullVideoPath = path.join(os.tmpdir(), matchedFile);
    const videoBuffer = await fs.readFile(fullVideoPath);

    await safeUnlink(fullVideoPath);

    return {
      title,
      mimetype: "video/mp4",
      videoBuffer,
    };
  } catch (err) {
    // Limpieza en caso de error
    const tmpFiles = await fs.readdir(os.tmpdir()).catch(() => []);
    const baseNameOnly = path.basename(baseTemp);
    for (const f of tmpFiles) {
      if (f.startsWith(baseNameOnly)) {
        await safeUnlink(path.join(os.tmpdir(), f));
      }
    }
    throw err;
  }
}
