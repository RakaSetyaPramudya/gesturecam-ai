const FFMPEG_VERSION = "0.12.15";
const CORE_VERSION = "0.12.10";
const FFMPEG_ESM_BASE = `https://unpkg.com/@ffmpeg/ffmpeg@${FFMPEG_VERSION}/dist/esm`;
const FFMPEG_MODULE_URL = `${FFMPEG_ESM_BASE}/index.js`;
const FFMPEG_WORKER_URL = `${FFMPEG_ESM_BASE}/worker.js`;
const CORE_ESM_BASE = `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${CORE_VERSION}/dist/esm`;
const MAX_INPUT_BYTES = 120 * 1024 * 1024;
const MIN_VALID_DURATION_SECONDS = 0.5;
const TRACK_DURATION_TOLERANCE_RATIO = 0.82;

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

    const reportStatus = (message) => onStatus?.(message);
    const reportProgress = (value) => onProgress?.(clamp(Number(value) || 0, 0, 1));
    const temporaryUrls = [];
    let ffmpeg = null;
    let progressHandler = null;
    const stamp = Date.now();
    const inputExtension = extensionForBlob(blob);
    const inputName = `gesturecam-input-${stamp}.${inputExtension}`;
    const outputName = `gesturecam-output-${stamp}.mp4`;
    const inputProbeName = `gesturecam-input-${stamp}.json`;
    const outputProbeName = `gesturecam-output-${stamp}.json`;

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

      const inputProbe = await probeMedia(ffmpeg, inputName, inputProbeName);
      const hasAudio = inputProbe.streams.some((stream) => stream.codec_type === "audio");
      const probedInputDuration = readDuration(inputProbe);
      // The wall-clock duration measured by app.js is the source of truth.
      // Browser containers with broken indexes may report only a few seconds.
      const durationHint = chooseDuration(expectedDurationSeconds, probedInputDuration);

      reportStatus("Membuat MP4 standar H.264/AAC dan memperbaiki durasi...");
      reportProgress(0);

      const commands = buildTranscodeCommands(inputName, outputName, {
        hasAudio,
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
          console.warn("Preset H.264 gagal, mencoba preset kompatibel berikutnya.", error);
        }
      }

      if (!converted) {
        throw lastError || new Error("Pembuatan MP4 H.264 gagal pada perangkat ini.");
      }

      const outputProbe = await probeMedia(ffmpeg, outputName, outputProbeName);
      const metadata = validateOutputProbe(outputProbe, durationHint, hasAudio);

      const data = await ffmpeg.readFile(outputName);
      const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(data);
      if (!bytes.byteLength) throw new Error("Hasil MP4 kosong.");

      reportProgress(1);
      reportStatus("MP4 valid. Menyiapkan preview...");
      return {
        blob: new Blob([bytes.buffer], { type: "video/mp4" }),
        metadata,
      };
    } catch (error) {
      throw new Error(humanizeConversionError(error), { cause: error });
    } finally {
      if (ffmpeg) {
        if (progressHandler) ffmpeg.off?.("progress", progressHandler);
        for (const path of [inputName, outputName, inputProbeName, outputProbeName]) {
          await safeDelete(ffmpeg, path);
        }
        ffmpeg.terminate?.();
      }
      for (const url of temporaryUrls) URL.revokeObjectURL(url);
    }
  }
}

export function buildTranscodeCommands(inputName, outputName, {
  hasAudio = true,
  durationSeconds,
  fps = 30,
} = {}) {
  const duration = normalizeDuration(durationSeconds);
  const common = [
    // Keep original capture timestamps. Re-generating PTS from sparse canvas
    // frames can compress a 30-second recording into only a few seconds.
    "-fflags", "+discardcorrupt",
    "-i", inputName,
    "-map", "0:v:0",
  ];

  if (hasAudio) common.push("-map", "0:a:0?");

  const videoFilters = [
    "setpts=PTS-STARTPTS",
    `fps=${fps}`,
    "scale=trunc(iw/2)*2:trunc(ih/2)*2",
  ];
  if (duration) {
    // Safety net only: when a phone ends one track early, clone the final video
    // frame so video/audio/container all end at the same wall-clock duration.
    videoFilters.push(`tpad=stop_mode=clone:stop_duration=${duration.toFixed(3)}`);
  }

  const filters = ["-vf", videoFilters.join(",")];
  if (hasAudio) {
    const audioFilters = [
      "aresample=async=1000:first_pts=0",
      "asetpts=PTS-STARTPTS",
    ];
    if (duration) audioFilters.push(`apad=pad_dur=${duration.toFixed(3)}`);
    filters.push("-af", audioFilters.join(","));
  }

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

  const audio = hasAudio ? [
    "-c:a", "aac",
    "-b:a", "128k",
    "-ar", "44100",
    "-ac", "2",
  ] : ["-an"];

  const durationArgs = duration ? ["-t", duration.toFixed(3)] : [];
  const finish = [
    "-avoid_negative_ts", "make_zero",
    "-max_muxing_queue_size", "2048",
    "-movflags", "+faststart",
    "-video_track_timescale", "90000",
    "-use_editlist", "0",
    "-brand", "mp42",
    "-metadata", "encoder=GestureCam AI",
    outputName,
  ];

  return [
    [
      ...common,
      ...filters,
      ...video,
      "-profile:v", "baseline",
      "-level:v", "3.1",
      ...audio,
      ...durationArgs,
      ...finish,
    ],
    [
      ...common,
      ...filters,
      ...video,
      "-profile:v", "main",
      "-level:v", "3.1",
      ...audio,
      ...durationArgs,
      ...finish,
    ],
  ];
}

export function readDuration(probe = {}) {
  const candidates = [
    probe?.format?.duration,
    ...(probe?.streams || []).map((stream) => stream?.duration),
  ]
    .map(Number)
    .filter((value) => Number.isFinite(value) && value > 0);
  return candidates.length ? Math.max(...candidates) : 0;
}

export function validateOutputProbe(probe, expectedDurationSeconds, expectedAudio = true) {
  const streams = Array.isArray(probe?.streams) ? probe.streams : [];
  const video = streams.find((stream) => stream.codec_type === "video");
  const audio = streams.find((stream) => stream.codec_type === "audio");
  const formatDuration = positiveNumber(probe?.format?.duration);
  const videoDuration = positiveNumber(video?.duration) || formatDuration;
  const audioDuration = positiveNumber(audio?.duration) || formatDuration;
  const expected = normalizeDuration(expectedDurationSeconds);

  if (!video) throw new Error("MP4 tidak memiliki track video.");
  if (String(video.codec_name || "").toLowerCase() !== "h264") {
    throw new Error("Codec hasil bukan H.264 sehingga belum aman untuk aplikasi sosial.");
  }
  if (expectedAudio && (!audio || String(audio.codec_name || "").toLowerCase() !== "aac")) {
    throw new Error("Track audio AAC tidak berhasil dibuat.");
  }
  if (!formatDuration || formatDuration < MIN_VALID_DURATION_SECONDS) {
    throw new Error("Metadata durasi container MP4 masih tidak valid.");
  }
  if (!videoDuration || videoDuration < MIN_VALID_DURATION_SECONDS) {
    throw new Error("Durasi track video MP4 masih tidak valid.");
  }
  if (expectedAudio && (!audioDuration || audioDuration < MIN_VALID_DURATION_SECONDS)) {
    throw new Error("Durasi track audio MP4 masih tidak valid.");
  }

  if (expected) {
    const minimum = Math.max(MIN_VALID_DURATION_SECONDS, expected * TRACK_DURATION_TOLERANCE_RATIO);
    if (formatDuration < minimum) {
      throw new Error("Durasi container MP4 jauh lebih pendek dari waktu rekaman.");
    }
    if (videoDuration < minimum) {
      throw new Error("Durasi track video jauh lebih pendek dari waktu rekaman.");
    }
    if (expectedAudio && audioDuration < minimum) {
      throw new Error("Durasi track audio jauh lebih pendek dari waktu rekaman.");
    }
  }

  return {
    durationSeconds: formatDuration,
    videoDurationSeconds: videoDuration,
    audioDurationSeconds: audio ? audioDuration : null,
    videoCodec: "h264",
    audioCodec: audio ? "aac" : null,
  };
}

async function probeMedia(ffmpeg, inputName, outputName) {
  await safeDelete(ffmpeg, outputName);
  const exitCode = await ffmpeg.ffprobe([
    "-v", "error",
    "-show_entries", "format=duration,format_name:stream=codec_type,codec_name,duration,start_time,avg_frame_rate,r_frame_rate,time_base,nb_frames",
    "-of", "json",
    inputName,
    "-o", outputName,
  ], 60_000);
  if (exitCode !== 0) throw new Error("FFprobe gagal membaca metadata video.");
  const data = await ffmpeg.readFile(outputName);
  const text = new TextDecoder().decode(data instanceof Uint8Array ? data : new Uint8Array(data));
  try {
    return JSON.parse(text || "{}");
  } catch {
    throw new Error("Metadata video tidak bisa dibaca.");
  }
}

function chooseDuration(expectedDurationSeconds, probedDurationSeconds) {
  const expected = normalizeDuration(expectedDurationSeconds);
  const probed = normalizeDuration(probedDurationSeconds);
  // performance.now() measures the real recording window. Prefer it over
  // container metadata, because broken mobile WebM indexes are the bug being fixed.
  return expected || probed || null;
}

function positiveNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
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
