import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const width = 4, height = 3;
const data = new Uint8ClampedArray(width * height * 4);
for (let y = 0; y < height; y++)
  for (let x = 0; x < width; x++)
    data.set([x, y, 77, 255], (y * width + x) * 4);

data.set([0, 0, 77, 128], 0);

let output;
const dest = { getContext: () => ({
  createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  putImageData: (image) => { output = image.data; },
}) };
const document = {
  addEventListener() {},
  getElementById: (id) => id === 'rectifiedCanvas' ? dest : { style: {} },
  createElement: () => ({ getContext: () => ({
    drawImage() {}, getImageData: () => ({ data }),
  }) }),
};
const Scanner = new Function('document',
  readFileSync(new URL('../script.js', import.meta.url), 'utf8') + '\nreturn DocumentScanner;')(document);
const clear = [0, 0, 0, 0];
for (const [x, y, expected] of [
  [0, 0, [0, 0, 77, 128]],
  [3.8, 1.2, [3, 1, 77, 255]], [1.2, 2.8, [1, 2, 77, 255]],
  [3.8, 2.8, [3, 2, 77, 255]], [1.6, 1.2, [2, 1, 77, 255]],
  [4.01, 1.2, clear], [-0.2, 1.2, clear], [1.2, 3.01, clear], [1.2, -0.2, clear],
]) {
  test(`rectification samples (${x}, ${y})`, () => {
    const scanner = Object.create(Scanner.prototype);
    scanner.inputImage = { width, height };
    scanner.corners = [
      { x, y }, { x: x + 0.05, y },
      { x: x + 0.05, y: y + 0.05 }, { x, y: y + 0.05 },
    ];
    scanner.rectifyImage();
    assert.deepEqual([...output.slice(0, 4)], expected);
  });
}
