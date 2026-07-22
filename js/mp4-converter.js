const FFMPEG_VERSION = "0.12.15";
const CORE_VERSION = "0.12.10";
const FFMPEG_ESM_BASE = `https://unpkg.com/@ffmpeg/ffmpeg@${FFMPEG_VERSION}/dist/esm`;
const FFMPEG_MODULE_URL = `${FFMPEG_ESM_BASE}/index.js`;
const FFMPEG_WORKER_URL = `${FFMPEG_ESM_BASE}/worker.js`;
const CORE_ESM_BASE = `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${CORE_VERSION}/dist/esm`;
const MAX_INPUT_BYTES = 120 * 1024 * 1024;
const MIN_VALID_DURATION_SECONDS = 0.5;
const TRACK_DURATION_TOLERANCE_RATIO = 0.80;

export class Mp4Converter {
  async convert(blob, {
    expectedDurationSeconds,
    onStatus,
    onProgress,
  } = {}) {
    if (!(blob instanceof Blob) || blob.size === 0) {
      throw new Error("Rekaman kosong dan tidak bisa diproses.");
    }
    if (blob.size > MAX_INPUT_BYTES) {
      throw new Error("Rekaman terlalu besar untuk diproses langsung di HP. Gunakan durasi 30–60 detik.");
    }
    if (typeof Worker === "undefined" || typeof WebAssembly === "undefined") {
      throw new Error("Browser ini belum mendukung mesin MP4.");
    }

    const durationHint = normalizeDuration(expectedDurationSeconds);
    if (!durationHint) {
      throw new Error("Durasi rekaman tidak tersedia. Coba rekam ulang.");
    }

    const reportStatus = (message) => onStatus?.(message);
    const reportProgress = (value) => onProgress?.(clamp(Number(value) || 0, 0, 1));
    const temporaryUrls = [];
    let ffmpeg = null;
    let progressHandler = null;
    const stamp = Date.now();
    const inputExtension = extensionForBlob(blob);
    const inputName = `gesturecam-input-${stamp}.${inputExtension}`;
    const outputName = `gesturecam-output-${stamp}.mp4`;

    try {
      reportStatus("Menyiapkan mesin MP4...");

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

      await ffmpeg.load({ classWorkerURL, coreURL, wasmURL });
      await ffmpeg.writeFile(inputName, new Uint8Array(await blob.arrayBuffer()));

      // Do not run ffprobe on the raw MediaRecorder blob. Some Android browsers
      // generate playable WebM files without a complete cue/duration index.
      // FFmpeg can still decode and normalize them, while ffprobe may reject them.
      reportStatus("Membuat MP4 H.264/AAC dan memperbaiki timeline...");
      reportProgress(0);

      const commands = buildTranscodeCommands(inputName, outputName, {
        durationSeconds: durationHint,
      });

      let converted = false;
      let lastError = null;
      for (const command of commands) {
        try {
          await safeDelete(ffmpeg, outputName);
          const exitCode = await ffmpeg.exec(command, 600_000);
          if (exitCode !== 0) throw new Error(`FFmpeg berhenti dengan kode ${exitCode}.`);
          converted = true;
          break;
        } catch (error) {
          lastError = error;
          console.warn("Preset MP4 gagal, mencoba preset kompatibel berikutnya.", error);
        }
      }

      if (!converted) {
        throw lastError || new Error("Pembuatan MP4 H.264/AAC gagal pada perangkat ini.");
      }

      const data = await ffmpeg.readFile(outputName);
      const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(data);
      if (bytes.byteLength < 1024) throw new Error("Hasil MP4 kosong atau tidak lengkap.");

      const mp4Bytes = bytes.slice();
      const parsedMetadata = parseMp4Metadata(mp4Bytes);
      const metadata = validateMp4Metadata(parsedMetadata, durationHint, true);
      const outputBlob = new Blob([mp4Bytes.buffer], { type: "video/mp4" });

      const browserDuration = await readVideoDuration(outputBlob).catch(() => 0);
      if (browserDuration > 0) {
        validateDuration(browserDuration, durationHint, "Durasi preview browser");
        metadata.browserDurationSeconds = browserDuration;
      }

      reportProgress(1);
      reportStatus("MP4 valid. Menyiapkan preview...");
      return { blob: outputBlob, metadata };
    } catch (error) {
      throw new Error(humanizeConversionError(error), { cause: error });
    } finally {
      if (ffmpeg) {
        if (progressHandler) ffmpeg.off?.("progress", progressHandler);
        for (const path of [inputName, outputName]) {
          await safeDelete(ffmpeg, path);
        }
        ffmpeg.terminate?.();
      }
      for (const url of temporaryUrls) URL.revokeObjectURL(url);
    }
  }
}

export function buildTranscodeCommands(inputName, outputName, {
  durationSeconds,
  fps = 30,
} = {}) {
  const duration = normalizeDuration(durationSeconds);
  if (!duration) throw new Error("Durasi output MP4 tidak valid.");

  const common = [
    "-fflags", "+discardcorrupt",
    "-i", inputName,
    "-map", "0:v:0",
    "-map", "0:a:0?",
  ];

  const videoFilters = [
    "setpts=PTS-STARTPTS",
    `fps=${fps}`,
    "scale=trunc(iw/2)*2:trunc(ih/2)*2",
    `tpad=stop_mode=clone:stop_duration=${duration.toFixed(3)}`,
  ];

  const audioFilters = [
    "aresample=async=1000:first_pts=0",
    "asetpts=PTS-STARTPTS",
    `apad=pad_dur=${duration.toFixed(3)}`,
  ];

  const video = [
    "-c:v", "libx264",
    "-preset", "ultrafast",
    "-crf", "27",
    "-pix_fmt", "yuv420p",
    "-r", String(fps),
    "-fps_mode", "cfr",
    "-g", String(fps * 2),
    "-keyint_min", String(fps * 2),
    "-sc_threshold", "0",
  ];

  const audio = [
    "-c:a", "aac",
    "-b:a", "128k",
    "-ar", "44100",
    "-ac", "2",
  ];

  const finish = [
    "-t", duration.toFixed(3),
    "-avoid_negative_ts", "make_zero",
    "-max_muxing_queue_size", "2048",
    "-movflags", "+faststart",
    "-video_track_timescale", "90000",
    "-brand", "mp42",
    "-metadata", "encoder=GestureCam AI",
    outputName,
  ];

  const makeCommand = (profile) => [
    ...common,
    "-vf", videoFilters.join(","),
    "-af", audioFilters.join(","),
    ...video,
    "-profile:v", profile,
    "-level:v", "3.1",
    ...audio,
    ...finish,
  ];

  return [makeCommand("baseline"), makeCommand("main")];
}

export function parseMp4Metadata(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const topLevel = readBoxes(view, 0, view.byteLength);
  const ftyp = topLevel.find((box) => box.type === "ftyp");
  const moov = topLevel.find((box) => box.type === "moov");
  const mdat = topLevel.find((box) => box.type === "mdat");

  if (!ftyp) throw new Error("MP4 tidak memiliki box ftyp.");
  if (!moov) throw new Error("MP4 tidak memiliki metadata moov.");
  if (!mdat) throw new Error("MP4 tidak memiliki data video mdat.");

  const brands = readBrands(view, ftyp);
  const moovChildren = readBoxes(view, moov.dataStart, moov.end);
  const mvhd = moovChildren.find((box) => box.type === "mvhd");
  const movieDuration = mvhd ? readFullBoxDuration(view, mvhd) : 0;
  const tracks = [];

  for (const trak of moovChildren.filter((box) => box.type === "trak")) {
    const track = readTrackMetadata(view, trak);
    if (track) tracks.push(track);
  }

  const video = tracks.find((track) => track.type === "video");
  const audio = tracks.find((track) => track.type === "audio");

  return {
    durationSeconds: movieDuration,
    videoDurationSeconds: video?.durationSeconds || 0,
    audioDurationSeconds: audio?.durationSeconds || null,
    videoCodec: normalizeVideoCodec(video?.sampleEntry),
    audioCodec: normalizeAudioCodec(audio?.sampleEntry),
    videoSampleEntry: video?.sampleEntry || null,
    audioSampleEntry: audio?.sampleEntry || null,
    majorBrand: brands.majorBrand,
    compatibleBrands: brands.compatibleBrands,
    fastStart: moov.start < mdat.start,
    hasAudio: Boolean(audio),
  };
}

export function validateMp4Metadata(metadata, expectedDurationSeconds, expectedAudio = true) {
  const expected = normalizeDuration(expectedDurationSeconds);
  if (!metadata || typeof metadata !== "object") {
    throw new Error("Metadata MP4 tidak tersedia.");
  }
  if (metadata.videoCodec !== "h264") {
    throw new Error("Codec video hasil bukan H.264.");
  }
  if (expectedAudio && metadata.audioCodec !== "aac") {
    throw new Error("Track audio AAC tidak berhasil dibuat.");
  }
  if (!metadata.fastStart) {
    throw new Error("Metadata MP4 belum ditempatkan di awal file.");
  }

  validateDuration(metadata.durationSeconds, expected, "Durasi container MP4");
  validateDuration(metadata.videoDurationSeconds, expected, "Durasi track video");
  if (expectedAudio) {
    validateDuration(metadata.audioDurationSeconds, expected, "Durasi track audio");
  }

  return {
    ...metadata,
    durationSeconds: Number(metadata.durationSeconds),
    videoDurationSeconds: Number(metadata.videoDurationSeconds),
    audioDurationSeconds: metadata.audioDurationSeconds == null
      ? null
      : Number(metadata.audioDurationSeconds),
  };
}

function readTrackMetadata(view, trak) {
  const trakChildren = readBoxes(view, trak.dataStart, trak.end);
  const mdia = trakChildren.find((box) => box.type === "mdia");
  if (!mdia) return null;

  const mdiaChildren = readBoxes(view, mdia.dataStart, mdia.end);
  const mdhd = mdiaChildren.find((box) => box.type === "mdhd");
  const hdlr = mdiaChildren.find((box) => box.type === "hdlr");
  const minf = mdiaChildren.find((box) => box.type === "minf");
  const handlerType = hdlr ? readHandlerType(view, hdlr) : "";
  const type = handlerType === "vide" ? "video" : handlerType === "soun" ? "audio" : handlerType;
  const durationSeconds = mdhd ? readFullBoxDuration(view, mdhd) : 0;
  const sampleEntry = minf ? readSampleEntry(view, minf) : null;

  return { type, durationSeconds, sampleEntry };
}

function readSampleEntry(view, minf) {
  const minfChildren = readBoxes(view, minf.dataStart, minf.end);
  const stbl = minfChildren.find((box) => box.type === "stbl");
  if (!stbl) return null;
  const stblChildren = readBoxes(view, stbl.dataStart, stbl.end);
  const stsd = stblChildren.find((box) => box.type === "stsd");
  if (!stsd || stsd.dataStart + 16 > stsd.end) return null;

  const entryCount = view.getUint32(stsd.dataStart + 4, false);
  if (!entryCount) return null;
  const firstEntryStart = stsd.dataStart + 8;
  if (firstEntryStart + 8 > stsd.end) return null;
  return readType(view, firstEntryStart + 4);
}

function readFullBoxDuration(view, box) {
  const version = view.getUint8(box.dataStart);
  let timescale;
  let duration;

  if (version === 1) {
    if (box.dataStart + 32 > box.end) return 0;
    timescale = view.getUint32(box.dataStart + 20, false);
    duration = readUint64(view, box.dataStart + 24);
  } else {
    if (box.dataStart + 20 > box.end) return 0;
    timescale = view.getUint32(box.dataStart + 12, false);
    duration = view.getUint32(box.dataStart + 16, false);
  }

  if (!timescale || !Number.isFinite(duration)) return 0;
  return duration / timescale;
}

function readHandlerType(view, box) {
  if (box.dataStart + 12 > box.end) return "";
  return readType(view, box.dataStart + 8);
}

function readBrands(view, ftyp) {
  if (ftyp.dataStart + 8 > ftyp.end) {
    return { majorBrand: "", compatibleBrands: [] };
  }
  const majorBrand = readType(view, ftyp.dataStart);
  const compatibleBrands = [];
  for (let offset = ftyp.dataStart + 8; offset + 4 <= ftyp.end; offset += 4) {
    compatibleBrands.push(readType(view, offset));
  }
  return { majorBrand, compatibleBrands };
}

function readBoxes(view, start, end) {
  const boxes = [];
  let offset = start;

  while (offset + 8 <= end) {
    const size32 = view.getUint32(offset, false);
    const type = readType(view, offset + 4);
    let headerSize = 8;
    let size = size32;

    if (size32 === 1) {
      if (offset + 16 > end) break;
      size = readUint64(view, offset + 8);
      headerSize = 16;
    } else if (size32 === 0) {
      size = end - offset;
    }

    if (!Number.isFinite(size) || size < headerSize || offset + size > end) break;

    boxes.push({
      type,
      start: offset,
      size,
      headerSize,
      dataStart: offset + headerSize,
      end: offset + size,
    });
    offset += size;
  }

  return boxes;
}

function readUint64(view, offset) {
  const high = view.getUint32(offset, false);
  const low = view.getUint32(offset + 4, false);
  return high * 2 ** 32 + low;
}

function readType(view, offset) {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );
}

function normalizeVideoCodec(sampleEntry) {
  return sampleEntry === "avc1" || sampleEntry === "avc3" ? "h264" : sampleEntry || null;
}

function normalizeAudioCodec(sampleEntry) {
  return sampleEntry === "mp4a" ? "aac" : sampleEntry || null;
}

function validateDuration(value, expected, label) {
  const duration = Number(value);
  if (!Number.isFinite(duration) || duration < MIN_VALID_DURATION_SECONDS) {
    throw new Error(`${label} tidak valid.`);
  }
  if (expected) {
    const minimum = Math.max(MIN_VALID_DURATION_SECONDS, expected * TRACK_DURATION_TOLERANCE_RATIO);
    const maximum = expected * 1.20 + 0.5;
    if (duration < minimum || duration > maximum) {
      throw new Error(`${label} tidak sesuai dengan waktu rekaman.`);
    }
  }
}

function readVideoDuration(blob, timeoutMs = 12_000) {
  if (typeof document === "undefined") return Promise.resolve(0);

  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    const url = URL.createObjectURL(blob);
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;

    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
    };
    const finish = () => {
      const duration = Number(video.duration);
      cleanup();
      if (Number.isFinite(duration) && duration > 0) resolve(duration);
      else reject(new Error("Browser membaca durasi MP4 sebagai nol."));
    };
    const fail = () => {
      cleanup();
      reject(new Error("Browser gagal membuka hasil MP4."));
    };
    const timer = window.setTimeout(fail, timeoutMs);
    video.addEventListener("loadedmetadata", finish, { once: true });
    video.addEventListener("error", fail, { once: true });
    video.src = url;
    video.load();
  });
}

function normalizeDuration(value) {
  const duration = Number(value);
  return Number.isFinite(duration) && duration > 0 ? clamp(duration, 0.1, 180) : null;
}

function extensionForBlob(blob) {
  return String(blob?.type || "").toLowerCase().includes("mp4") ? "mp4" : "webm";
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
    return "Memori HP tidak cukup. Rekam maksimal 30 detik lalu coba lagi.";
  }
  if (/timeout/i.test(message)) {
    return "Pemrosesan MP4 terlalu lama. Gunakan video yang lebih pendek.";
  }
  return message || "Pembuatan MP4 gagal pada perangkat ini.";
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}
