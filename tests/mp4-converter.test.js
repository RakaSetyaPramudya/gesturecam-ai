import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTranscodeCommands,
  readDuration,
  validateOutputProbe,
} from "../js/mp4-converter.js";

test("preset utama membuat H.264 baseline, AAC, faststart, dan timestamp nol", () => {
  const [primary] = buildTranscodeCommands("input.webm", "output.mp4", {
    hasAudio: true,
    durationSeconds: 12.4,
  });
  assert.ok(primary.includes("libx264"));
  assert.ok(primary.includes("baseline"));
  assert.ok(primary.includes("aac"));
  assert.ok(primary.includes("+faststart"));
  assert.ok(primary.includes("make_zero"));
  assert.ok(primary.includes("12.400"));
  assert.equal(primary.at(-1), "output.mp4");
});

test("preset mempertahankan timestamp asli dan tidak memakai shortest", () => {
  const [command] = buildTranscodeCommands("input.webm", "output.mp4", {
    hasAudio: true,
    durationSeconds: 33,
  });
  const joined = command.join(" ");
  assert.match(joined, /\+discardcorrupt/);
  assert.doesNotMatch(joined, /genpts/);
  assert.equal(command.includes("-shortest"), false);
  assert.match(joined, /tpad=stop_mode=clone:stop_duration=33\.000/);
  assert.match(joined, /apad=pad_dur=33\.000/);
});

test("preset tanpa audio tidak memaksa track AAC", () => {
  const [command] = buildTranscodeCommands("input.webm", "output.mp4", {
    hasAudio: false,
    durationSeconds: 8,
  });
  assert.ok(command.includes("-an"));
  assert.equal(command.includes("aac"), false);
});

test("readDuration memilih durasi valid terbesar", () => {
  assert.equal(readDuration({
    format: { duration: "10.10" },
    streams: [{ duration: "10.25" }],
  }), 10.25);
});

test("validasi menerima MP4 H.264 AAC saat semua track berdurasi benar", () => {
  const metadata = validateOutputProbe({
    format: { duration: "11.98" },
    streams: [
      { codec_type: "video", codec_name: "h264", duration: "11.98" },
      { codec_type: "audio", codec_name: "aac", duration: "11.95" },
    ],
  }, 12, true);
  assert.equal(metadata.videoCodec, "h264");
  assert.equal(metadata.audioCodec, "aac");
  assert.equal(metadata.durationSeconds, 11.98);
  assert.equal(metadata.videoDurationSeconds, 11.98);
  assert.equal(metadata.audioDurationSeconds, 11.95);
});

test("validasi menolak MP4 dengan durasi container nol", () => {
  assert.throws(() => validateOutputProbe({
    format: { duration: "0.00" },
    streams: [
      { codec_type: "video", codec_name: "h264", duration: "0.00" },
      { codec_type: "audio", codec_name: "aac", duration: "0.00" },
    ],
  }, 10, true), /durasi/i);
});

test("validasi menolak track video 4 detik pada rekaman 33 detik", () => {
  assert.throws(() => validateOutputProbe({
    format: { duration: "33.00" },
    streams: [
      { codec_type: "video", codec_name: "h264", duration: "4.00" },
      { codec_type: "audio", codec_name: "aac", duration: "33.00" },
    ],
  }, 33, true), /track video/i);
});

test("validasi menolak track audio yang jauh lebih pendek", () => {
  assert.throws(() => validateOutputProbe({
    format: { duration: "30.00" },
    streams: [
      { codec_type: "video", codec_name: "h264", duration: "30.00" },
      { codec_type: "audio", codec_name: "aac", duration: "3.00" },
    ],
  }, 30, true), /track audio/i);
});

test("validasi menolak codec video selain H.264", () => {
  assert.throws(() => validateOutputProbe({
    format: { duration: "10" },
    streams: [
      { codec_type: "video", codec_name: "mpeg4", duration: "10" },
      { codec_type: "audio", codec_name: "aac", duration: "10" },
    ],
  }, 10, true), /H\.264/i);
});
