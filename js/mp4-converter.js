const FFMPEG_VERSION = "0.12.15";
const CORE_VERSION = "0.12.10";
const FFMPEG_ESM_BASE = `https://unpkg.com/@ffmpeg/ffmpeg@${FFMPEG_VERSION}/dist/esm`;
const FFMPEG_MODULE_URL = `${FFMPEG_ESM_BASE}/index.js`;
const FFMPEG_WORKER_URL = `${FFMPEG_ESM_BASE}/worker.js`;
const CORE_ESM_BASE = `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${CORE_VERSION}/dist/esm`;
const MAX_INPUT_BYTES = 120 * 1024 * 1024;

export class Mp4Converter {
  async convert(blob, { onStatus, onProgress } = {}) {
    if (!(blob instanceof Blob) || blob.size === 0) {
      throw new Error("Rekaman kosong dan tidak bisa dikonversi.");
    }
    if (isMp4Blob(blob)) return blob;
    if (blob.size > MAX_INPUT_BYTES) {
      throw new Error("Rekaman terlalu besar untuk dikonversi langsung di HP. Gunakan durasi 30–60 detik.");
    }
    if (typeof Worker === "undefined" || typeof WebAssembly === "undefined") {
      throw new Error("Browser ini belum mendukung mesin konversi MP4.");
    }

    const reportStatus = (message) => onStatus?.(message);
    const reportProgress = (value) => onProgress?.(Math.max(0, Math.min(1, Number(value) || 0)));
    const temporaryUrls = [];
    let ffmpeg = null;
    let progressHandler = null;
    const inputName = `gesturecam-input-${Date.now()}.webm`;
    const outputName = `gesturecam-output-${Date.now()}.mp4`;

    try {
      reportStatus("Menyiapkan mesin MP4 (unduhan pertama sekitar 32 MB)...");

      const [{ FFmpeg }, workerSource, coreURL, wasmURL] = await Promise.all([
        import(/* @vite-ignore */ FFMPEG_MODULE_URL),
        fetchText(FFMPEG_WORKER_URL),
        fetchAsObjectUrl(`${CORE_ESM_BASE}/ffmpeg-core.js`, "text/javascript", temporaryUrls),
        fetchAsObjectUrl(`${CORE_ESM_BASE}/ffmpeg-core.wasm`, "application/wasm", temporaryUrls),
      ]);

      const classWorkerURL = URL.createObjectURL(new Blob([
        absolutizeWorkerImports(workerSource),
      ], { type: "text/javascript" }));
      temporaryUrls.push(classWorkerURL);

      ffmpeg = new FFmpeg();
      progressHandler = ({ progress }) => reportProgress(progress);
      ffmpeg.on("progress", progressHandler);

      await ffmpeg.load({
        classWorkerURL,
        coreURL,
        wasmURL,
      });

      reportStatus("Mengonversi WEBM ke MP4 H.264 + AAC...");
      reportProgress(0);
      await ffmpeg.writeFile(inputName, new Uint8Array(await blob.arrayBuffer()));

      const commands = buildTranscodeCommands(inputName, outputName);
      let converted = false;
      let lastError = null;

      for (const command of commands) {
        try {
          await safeDelete(ffmpeg, outputName);
          const exitCode = await ffmpeg.exec(command, 600_000);
          if (exitCode !== 0) {
            throw new Error(`FFmpeg berhenti dengan kode ${exitCode}.`);
          }
          converted = true;
          break;
        } catch (error) {
          lastError = error;
          console.warn("Preset MP4 gagal, mencoba preset berikutnya.", error);
        }
      }

      if (!converted) {
        throw lastError || new Error("Konversi MP4 gagal pada perangkat ini.");
      }

      const data = await ffmpeg.readFile(outputName);
      const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(data);
      if (!bytes.byteLength) throw new Error("Hasil MP4 kosong.");

      reportProgress(1);
      reportStatus("MP4 selesai. Menyiapkan preview...");
      return new Blob([bytes.buffer], { type: "video/mp4" });
    } catch (error) {
      throw new Error(humanizeConversionError(error), { cause: error });
    } finally {
      if (ffmpeg) {
        if (progressHandler) ffmpeg.off?.("progress", progressHandler);
        await safeDelete(ffmpeg, inputName);
        await safeDelete(ffmpeg, outputName);
        ffmpeg.terminate?.();
      }
      for (const url of temporaryUrls) URL.revokeObjectURL(url);
    }
  }
}

export function isMp4Blob(blob) {
  return String(blob?.type || "").toLowerCase().includes("mp4");
}

export function buildTranscodeCommands(inputName, outputName) {
  const common = [
    "-fflags", "+genpts",
    "-i", inputName,
    "-map", "0:v:0",
    "-map", "0:a:0?",
  ];
  const audio = [
    "-c:a", "aac",
    "-b:a", "128k",
    "-ar", "44100",
  ];
  const finish = [
    "-movflags", "+faststart",
    outputName,
  ];

  return [
    [
      ...common,
      "-c:v", "libx264",
      "-preset", "ultrafast",
      "-crf", "27",
      "-pix_fmt", "yuv420p",
      ...audio,
      ...finish,
    ],
    [
      ...common,
      "-c:v", "mpeg4",
      "-q:v", "5",
      "-pix_fmt", "yuv420p",
      ...audio,
      ...finish,
    ],
  ];
}

async function fetchText(url) {
  const response = await fetch(url, { cache: "force-cache" });
  if (!response.ok) throw new Error(`Gagal mengambil ${url} (${response.status}).`);
  return response.text();
}

async function fetchAsObjectUrl(url, mimeType, collector) {
  const response = await fetch(url, { cache: "force-cache" });
  if (!response.ok) throw new Error(`Gagal mengambil mesin MP4 (${response.status}).`);
  const bytes = await response.arrayBuffer();
  const objectUrl = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
  collector.push(objectUrl);
  return objectUrl;
}

function absolutizeWorkerImports(source) {
  return source.replace(
    /from\s+(["'])\.\/([^"']+)\1/g,
    (_match, _quote, path) => `from "${FFMPEG_ESM_BASE}/${path}"`,
  );
}

async function safeDelete(ffmpeg, path) {
  try {
    await ffmpeg?.deleteFile?.(path);
  } catch {
    // File belum ada atau worker sudah berhenti.
  }
}

function humanizeConversionError(error) {
  const message = String(error?.message || error || "");
  if (/fetch|network|failed to fetch/i.test(message)) {
    return "Mesin MP4 gagal diunduh. Pastikan internet aktif lalu coba lagi.";
  }
  if (/memory|out of bounds|allocation/i.test(message)) {
    return "Memori HP tidak cukup untuk konversi. Rekam maksimal 30 detik lalu coba lagi.";
  }
  if (/timeout/i.test(message)) {
    return "Konversi MP4 terlalu lama. Gunakan video yang lebih pendek.";
  }
  return message || "Konversi MP4 gagal pada perangkat ini.";
}
