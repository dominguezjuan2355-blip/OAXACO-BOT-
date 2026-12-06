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
    // Ignorar si ya fue eliminado
  }
}

async function cleanupMatchingTempFiles(baseTemp) {
  const tmpFiles = await fs.readdir(os.tmpdir()).catch(() => []);
  const baseNameOnly = path.basename(baseTemp);
  for (const file of tmpFiles) {
    if (file.startsWith(baseNameOnly)) {
      await safeUnlink(path.join(os.tmpdir(), file));
    }
  }
}

/**
 * Descarga audio en MP3 (.play)
 */
export async function downloadMp3WithYtDlp(input, timeoutMs = 60000) {
  const cleanInput = String(input || "").trim();
  if (!cleanInput) {
    throw new Error("Escribe el nombre de la canción o un enlace. Ejemplo: .play Canción");
  }

  const target = /^https?:\/\//i.test(cleanInput)
    ? cleanInput
    : `ytsearch1:${cleanInput}`;

  const baseTemp = makeTempPrefix("playmp3");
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
    await cleanupMatchingTempFiles(baseTemp);
  }
}

/**
 * Descarga video en MP4 (.play2, .fb, .tik tok, .ig)
 */
export async function downloadVideoWithYtDlp(
  urlOrQuery,
  { allowSearch = true, platformName = "Video", timeoutMs = 90000 } = {}
) {
  const cleanInput = String(urlOrQuery || "").trim();
  if (!cleanInput) {
    throw new Error(`Falta el texto o enlace para ${platformName}.`);
  }

  const isUrl = /^https?:\/\//i.test(cleanInput);
  if (!isUrl && !allowSearch) {
    throw new Error(`Envía un enlace válido para descargar de ${platformName}.`);
  }

  const target = isUrl ? cleanInput : `ytsearch1:${cleanInput}`;
  const baseTemp = makeTempPrefix("vidmp4");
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

    const title =
      String(stdout || "")
        .trim()
        .split("\n")
        .pop()
        ?.trim() || platformName;

    const tmpFiles = await fs.readdir(os.tmpdir());
    const baseNameOnly = path.basename(baseTemp);
    const matchedFile = tmpFiles.find((f) => f.startsWith(baseNameOnly));

    if (!matchedFile) {
      throw new Error("No se encontró el archivo de video generado.");
    }

    const fullVideoPath = path.join(os.tmpdir(), matchedFile);
    const videoBuffer = await fs.readFile(fullVideoPath);

    return {
      title,
      mimetype: "video/mp4",
      videoBuffer,
    };
  } finally {
    await cleanupMatchingTempFiles(baseTemp);
  }
}
