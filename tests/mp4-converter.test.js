import test from "node:test";
import assert from "node:assert/strict";
import { buildTranscodeCommands, isMp4Blob } from "../js/mp4-converter.js";

test("mengenali blob MP4", () => {
  assert.equal(isMp4Blob({ type: "video/mp4" }), true);
  assert.equal(isMp4Blob({ type: "video/webm" }), false);
});

test("preset utama menghasilkan MP4 H.264 dan AAC", () => {
  const [primary] = buildTranscodeCommands("input.webm", "output.mp4");
  assert.ok(primary.includes("libx264"));
  assert.ok(primary.includes("aac"));
  assert.equal(primary.at(-1), "output.mp4");
});

test("tersedia preset MP4 cadangan", () => {
  const commands = buildTranscodeCommands("input.webm", "output.mp4");
  assert.equal(commands.length, 2);
  assert.ok(commands[1].includes("mpeg4"));
});
