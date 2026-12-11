/* eslint-disable no-magic-numbers -- test fixtures: the numbers ARE the cases */
/**
 * Far faces: a box found in a crop maps back to whole-frame coordinates (contract 2 §D).
 * Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { FACE_CROPS, cropPixels, mapCropBox, type FaceBox } from "./face-detector";

const W = 1280;
const H = 720;

function near(actual: FaceBox, expected: FaceBox) {
  (["cx", "cy", "w", "h"] as const).forEach((k) => assert.ok(Math.abs(actual[k] - expected[k]) < 1e-9, `${k}: ${actual[k]} vs ${expected[k]}`));
}

describe("face crops", () => {
  it("are the centre 60 %, then the left and right half of the upper 70 %", () => {
    assert.deepEqual(cropPixels(FACE_CROPS[0], W, H), { x: 256, y: 144, w: 768, h: 432 });
    assert.deepEqual(cropPixels(FACE_CROPS[1], W, H), { x: 0, y: 0, w: 640, h: 504 });
    assert.deepEqual(cropPixels(FACE_CROPS[2], W, H), { x: 640, y: 0, w: 640, h: 504 });
    assert.equal(FACE_CROPS.length, 3);
  });

  it("never reach past the frame, even on odd sizes", () => {
    FACE_CROPS.forEach((crop) => {
      const px = cropPixels(crop, 641, 359);
      assert.ok(px.x + px.w <= 641 && px.y + px.h <= 359 && px.w >= 1 && px.h >= 1);
    });
  });
});

describe("mapCropBox", () => {
  it("the whole frame maps to fractions of the frame width (as before)", () => {
    const box = { originX: 600, originY: 300, width: 80, height: 100 };
    near(mapCropBox(box, { x: 0, y: 0, w: W, h: H }, W, H, W), { cx: 640 / W, cy: 350 / W, w: 80 / W, h: 100 / W });
  });

  it("a box in the centre crop moves by the crop's offset", () => {
    const crop = cropPixels(FACE_CROPS[0], W, H); // starts at (256, 144)
    const box = { originX: 100, originY: 50, width: 40, height: 48 };
    near(mapCropBox(box, crop, crop.w, crop.h, W), { cx: (256 + 120) / W, cy: (144 + 74) / W, w: 40 / W, h: 48 / W });
  });

  it("a box in the right half lands in the right half of the frame", () => {
    const crop = cropPixels(FACE_CROPS[2], W, H);
    const mapped = mapCropBox({ originX: 10, originY: 20, width: 30, height: 30 }, crop, crop.w, crop.h, W);
    assert.ok(mapped.cx > 0.5);
    near(mapped, { cx: (640 + 25) / W, cy: 35 / W, w: 30 / W, h: 30 / W });
  });

  it("an image drawn at another size than the crop is scaled back", () => {
    const crop = { x: 640, y: 0, w: 640, h: 504 };
    // The crop drawn at twice its size: everything in the image is twice as large.
    near(mapCropBox({ originX: 20, originY: 40, width: 60, height: 60 }, crop, 1280, 1008, W), {
      cx: (640 + 25) / W,
      cy: 35 / W,
      w: 30 / W,
      h: 30 / W,
    });
  });

  it("the same face seen whole or in a crop gives the same box", () => {
    const inFrame = { originX: 700, originY: 200, width: 64, height: 64 };
    const crop = cropPixels(FACE_CROPS[0], W, H);
    const inCrop = { originX: 700 - crop.x, originY: 200 - crop.y, width: 64, height: 64 };
    near(mapCropBox(inCrop, crop, crop.w, crop.h, W), mapCropBox(inFrame, { x: 0, y: 0, w: W, h: H }, W, H, W));
  });
});
