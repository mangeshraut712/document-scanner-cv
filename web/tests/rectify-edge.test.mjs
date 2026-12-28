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

test('a trapezoid maps the page center to its diagonal intersection', () => {
  const scanner = Object.create(Scanner.prototype);
  scanner.inputImage = { width, height };
  scanner.corners = [
    { x: 0, y: 0 }, { x: 3, y: 0 },
    { x: 1.75, y: 2.4 }, { x: 1.25, y: 2.4 },
  ];
  scanner.rectifyImage();
  const center = (550 * 850 + 425) * 4;
  // The diagonals cross at y = 2.4 * 3 / 3.5, not the edge midpoint.
  assert.equal(output[center + 1], 2);
});

test('crossed, repeated and collinear corners cannot produce a download', () => {
  const a = {x: 0, y: 0}, b = {x: 3, y: 0}, c = {x: 3, y: 2}, d = {x: 0, y: 2};
  const scanner = Object.create(Scanner.prototype);
  scanner.inputImage = { width, height };
  let resets = 0;
  scanner.resetCorners = () => { resets++; };
  for (const corners of [[a,c,b,d], [a,a,c,d], [a,{x:1,y:0},b,c]]) {
    scanner.corners = corners;
    output = null;
    scanner.rectifyImage();
    assert.ok(output === null, 'no new image');
  }
  assert.equal(resets, 3);
});

// Use an opaque synthetic photo to make a lost boundary pixel observable.
function countTransparentPixels(width, height, corners) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set([12, 34, 56, 255], i);
  let output;
  const document = {
    addEventListener() {},
    getElementById: (id) => id === 'rectifiedCanvas' ? {
      getContext: () => ({
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: (image) => { output = image.data; },
      }),
    } : { style: {} },
    createElement: () => ({ getContext: () => ({
      drawImage() {}, getImageData: () => ({ data }),
    }) }),
  };
  const Scanner = new Function('document',
    readFileSync(new URL('../script.js', import.meta.url), 'utf8') + '\nreturn DocumentScanner;')(document);
  const scanner = Object.create(Scanner.prototype);
  scanner.inputImage = { width, height };
  scanner.corners = corners;
  scanner.rectifyImage();
  assert.equal(output.length, 850 * 1100 * 4);
  let transparent = 0;
  for (let i = 3; i < output.length; i += 4) {
    if (output[i] === 0) transparent++;
  }
  return transparent;
}

const rotatedCorners = [{x:201,y:0}, {x:200,y:500}, {x:0,y:399}, {x:0,y:20}];
const neighboringCorners = [{x:200,y:0}, {x:200,y:500}, {x:0,y:400}, {x:0,y:20}];
const rotate = ({x,y}) => ({x:519-y,y:x});
for (const [axis, width, height, corners, neighbor, shift] of [
  ['x', 220, 520, rotatedCorners, neighboringCorners, ({x,y}) => ({x:x-0.2,y})],
  ['y', 520, 220, rotatedCorners.map(rotate), neighboringCorners.map(rotate), ({x,y}) => ({x,y:y-0.2})],
]) {
  test(`rotated opaque page touching zero ${axis} boundary keeps every pixel`, () => {
    assert.equal(countTransparentPixels(width, height, corners), 0);
  });
  test(`nearby opaque page touching zero ${axis} boundary stays opaque`, () => {
    assert.equal(countTransparentPixels(width, height, neighbor), 0);
  });
  test(`rotated page genuinely outside zero ${axis} boundary stays transparent`, () => {
    assert.equal(countTransparentPixels(width, height, corners.map(shift)), 1700);
  });
}

function checkRules(factor, rows) {
  const width = 850, height = 1099 * factor + 1;
  const pixels = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const row of rows) {
    for (let x = 0; x < width; x++) pixels[(row * width + x) * 4] = 0;
  }
  const fixture = {
    ...document,
    createElement: () => ({ getContext: () => ({
      drawImage() {}, getImageData: () => ({ data: pixels }),
    }) }),
  };
  const Page = new Function('document',
    readFileSync(new URL('../script.js', import.meta.url), 'utf8') + '\nreturn DocumentScanner;')(fixture);
  const scanner = Object.create(Page.prototype);
  scanner.inputImage = { width, height };
  scanner.corners = [{x:0,y:0}, {x:849,y:0}, {x:849,y:height - 1}, {x:0,y:height - 1}];
  scanner.rectifyImage();
  for (const row of rows) {
    const y = Math.floor((row + Math.floor((factor - 1) / 2)) / factor);
    const start = (y * 850 + 400) * 4;
    const expected = new Uint8ClampedArray([255 * (factor - 1) / factor, 255, 255, 255]);
    assert.deepEqual(output.slice(start, start + 4), expected, `source row ${row}`);
  }
}

test('threefold reduction keeps one-pixel rules at every source phase', () => {
  checkRules(3, [300, 601, 902]);
});

test('even reductions round half-pixel ties consistently across adjacent rows', () => {
  checkRules(2, [371, 971, 1151]);
  checkRules(4, [2302]);
});

test('reductions retain rules one pixel inside the selected top and bottom edges', () => {
  checkRules(2, [1]);
  checkRules(3, [1, 1099 * 3 - 1]);
  checkRules(4, [2, 1099 * 4 - 1]);
});
