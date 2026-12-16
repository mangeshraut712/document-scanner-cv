import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../script.js', import.meta.url), 'utf8');

for (const [width, height, expected] of [
  [1, 1200, [1, 600]],
  [1200, 1, [600, 1]],
]) {
  test(`${width}×${height} image has nonempty original and corner previews`, () => {
    const canvases = new Map();
    const document = {
      addEventListener() {},
      getElementById(id) {
        if (id === 'cornerCount') return {};
        if (!canvases.has(id)) {
          const canvas = {
            set width(value) { this.w = Math.trunc(value); },
            set height(value) { this.h = Math.trunc(value); },
            get width() { return this.w; },
            get height() { return this.h; },
            getContext() {
              return {
                drawImage(_image, _x, _y, w, h) {
                  assert.deepEqual([w, h], [canvas.width, canvas.height]);
                },
                getImageData(_x, _y, w, h) {
                  if (w === 0 || h === 0) throw new Error('Canvas read has a zero dimension');
                  return { width: w, height: h };
                },
              };
            },
          };
          canvases.set(id, canvas);
        }
        return canvases.get(id);
      },
    };
    const Scanner = vm.runInNewContext(`${source}\nDocumentScanner`, { document });
    const scanner = Object.create(Scanner.prototype);
    scanner.inputImage = { width, height };
    scanner.corners = [];
    scanner.updateCornerForm = () => {};

    scanner.displayOriginalImage();
    scanner.updateCornerDisplay();
    assert.deepEqual([scanner.imageData.width, scanner.imageData.height], expected);
    assert.deepEqual(
      [canvases.get('cornerCanvas').width, canvases.get('cornerCanvas').height],
      expected,
    );
  });
}
