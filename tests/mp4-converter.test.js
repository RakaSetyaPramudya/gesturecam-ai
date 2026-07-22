import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTranscodeCommands,
  parseMp4Metadata,
  validateMp4Metadata,
} from "../js/mp4-converter.js";

test("preset membuat H.264 baseline, AAC, faststart, dan durasi eksplisit", () => {
  const [primary] = buildTranscodeCommands("input.webm", "output.mp4", {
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

test("preset tidak memakai ffprobe, genpts, shortest, atau edit-list override", () => {
  const [command] = buildTranscodeCommands("input.webm", "output.mp4", {
    durationSeconds: 33,
  });
  const joined = command.join(" ");
  assert.match(joined, /\+discardcorrupt/);
  assert.doesNotMatch(joined, /ffprobe/i);
  assert.doesNotMatch(joined, /genpts/);
  assert.equal(command.includes("-shortest"), false);
  assert.equal(command.includes("-use_editlist"), false);
  assert.match(joined, /tpad=stop_mode=clone:stop_duration=33\.000/);
  assert.match(joined, /apad=pad_dur=33\.000/);
});

test("preset memakai audio optional mapping agar sumber Android tanpa index tetap diproses", () => {
  const [command] = buildTranscodeCommands("input.webm", "output.mp4", {
    durationSeconds: 8,
  });
  const joined = command.join(" ");
  assert.match(joined, /-map 0:a:0\?/);
  assert.ok(command.includes("aac"));
});

test("parser membaca H.264, AAC, faststart, dan durasi tiap track", () => {
  const bytes = createSyntheticMp4({
    movieDurationSeconds: 33,
    videoDurationSeconds: 33,
    audioDurationSeconds: 33,
  });
  const metadata = parseMp4Metadata(bytes);
  assert.equal(metadata.videoCodec, "h264");
  assert.equal(metadata.audioCodec, "aac");
  assert.equal(metadata.fastStart, true);
  assert.equal(metadata.durationSeconds, 33);
  assert.equal(metadata.videoDurationSeconds, 33);
  assert.equal(metadata.audioDurationSeconds, 33);
});

test("validasi menerima MP4 H.264/AAC dengan durasi track konsisten", () => {
  const metadata = validateMp4Metadata(parseMp4Metadata(createSyntheticMp4({
    movieDurationSeconds: 11.98,
    videoDurationSeconds: 11.98,
    audioDurationSeconds: 11.95,
  })), 12, true);
  assert.equal(metadata.videoCodec, "h264");
  assert.equal(metadata.audioCodec, "aac");
});

test("validasi menolak track video 4 detik pada rekaman 33 detik", () => {
  const metadata = parseMp4Metadata(createSyntheticMp4({
    movieDurationSeconds: 33,
    videoDurationSeconds: 4,
    audioDurationSeconds: 33,
  }));
  assert.throws(() => validateMp4Metadata(metadata, 33, true), /track video/i);
});

test("validasi menolak MP4 tanpa faststart", () => {
  const metadata = parseMp4Metadata(createSyntheticMp4({
    movieDurationSeconds: 10,
    videoDurationSeconds: 10,
    audioDurationSeconds: 10,
    fastStart: false,
  }));
  assert.throws(() => validateMp4Metadata(metadata, 10, true), /awal file/i);
});

test("parser menolak data yang bukan MP4", () => {
  assert.throws(() => parseMp4Metadata(new Uint8Array([1, 2, 3, 4])), /ftyp/i);
});

function createSyntheticMp4({
  movieDurationSeconds,
  videoDurationSeconds,
  audioDurationSeconds,
  fastStart = true,
}) {
  const timescale = 1000;
  const ftyp = box("ftyp", concat(
    ascii("mp42"),
    u32(0),
    ascii("mp42"),
    ascii("isom"),
    ascii("avc1"),
  ));
  const mvhd = durationBox("mvhd", timescale, movieDurationSeconds);
  const videoTrack = track("vide", "avc1", timescale, videoDurationSeconds);
  const audioTrack = track("soun", "mp4a", timescale, audioDurationSeconds);
  const moov = box("moov", concat(mvhd, videoTrack, audioTrack));
  const mdat = box("mdat", new Uint8Array([0, 0, 0, 1]));
  return fastStart ? concat(ftyp, moov, mdat) : concat(ftyp, mdat, moov);
}

function track(handler, sampleEntry, timescale, durationSeconds) {
  const mdhd = durationBox("mdhd", timescale, durationSeconds);
  const hdlr = box("hdlr", concat(
    u32(0),
    u32(0),
    ascii(handler),
    new Uint8Array(12),
  ));
  const entry = box(sampleEntry, new Uint8Array(8));
  const stsd = box("stsd", concat(u32(0), u32(1), entry));
  const stbl = box("stbl", stsd);
  const minf = box("minf", stbl);
  const mdia = box("mdia", concat(mdhd, hdlr, minf));
  return box("trak", mdia);
}

function durationBox(type, timescale, durationSeconds) {
  return box(type, concat(
    u32(0),
    u32(0),
    u32(0),
    u32(timescale),
    u32(Math.round(durationSeconds * timescale)),
    new Uint8Array(16),
  ));
}

function box(type, payload) {
  return concat(u32(payload.length + 8), ascii(type), payload);
}

function u32(value) {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, false);
  return bytes;
}

function ascii(text) {
  return Uint8Array.from([...text].map((char) => char.charCodeAt(0)));
}

function concat(...parts) {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}
