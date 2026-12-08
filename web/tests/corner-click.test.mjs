import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(here, '..', 'script.js'), 'utf8');

// Load the browser script without a DOM: only the class is needed.
const sandbox = { document: { addEventListener() {} }, window: {}, console };
vm.createContext(sandbox);
const DocumentScanner = vm.runInContext(`${source}\nDocumentScanner`, sandbox);

function scannerWithImage(width, height, canvas) {
  const scanner = Object.create(DocumentScanner.prototype);
  scanner.inputImage = { width, height };
  scanner.corners = [];
  scanner.updateCornerDisplay = () => {};
  scanner.rectifyImage = () => {};
  sandbox.document.getElementById = () => canvas;
  return scanner;
}

test('a click on a downscaled corner canvas is stored in full-resolution image pixels', () => {
  // 1200x1600 photo shown on a 450x600 canvas (scale 0.375), rendered 1:1 on screen.
  const canvas = {
    width: 450,
    height: 600,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 450, height: 600 }),
  };
  const scanner = scannerWithImage(1200, 1600, canvas);
  scanner.handleCornerClick({ clientX: 225, clientY: 300 });
  assert.deepEqual({ ...scanner.corners[0] }, { x: 600, y: 800 });
});

test('a small image that is not downscaled keeps its click coordinates', () => {
  const canvas = {
    width: 500,
    height: 400,
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 250, height: 200 }),
  };
  const scanner = scannerWithImage(500, 400, canvas);
  scanner.handleCornerClick({ clientX: 110, clientY: 120 });
  // CSS shrinks the canvas to half size, so 100px into it is 200 canvas pixels.
  assert.deepEqual({ ...scanner.corners[0] }, { x: 200, y: 200 });
});
