import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const source = readFileSync(new URL('../script.js', import.meta.url), 'utf8');
const Scanner = vm.runInNewContext(source + '\nDocumentScanner', {
    document: { addEventListener() {} }
});
const scanner = Object.create(Scanner.prototype);

test('toGrayscale composites transparent pixels over white without changing the source', () => {
    const data = new Uint8ClampedArray([
        0, 0, 0, 0,
        255, 0, 0, 0,
        0, 0, 0, 128,
        0, 0, 0, 255,
        255, 0, 0, 255,
    ]);
    const original = data.slice();
    const gray = scanner.toGrayscale({ data, width: 5, height: 1 });
    assert.deepEqual([...gray], [255, 255, 127, 0, 76]);
    assert.deepEqual(data, original);
});

test('detectEdges ignores hidden black pixels but detects the same opaque boundary', () => {
    const width = 12;
    const height = 8;
    const ctx = {
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData(image) { this.output = image.data; }
    };
    const document = {
        addEventListener() {},
        getElementById(id) {
            assert.equal(id, 'edgeCanvas');
            return { getContext: () => ctx };
        }
    };
    const PageScanner = vm.runInNewContext(source + '\nDocumentScanner', { document });
    const page = Object.create(PageScanner.prototype);
    page.edgeThreshold = 50;
    const data = new Uint8ClampedArray(width * height * 4);
    page.imageData = { width, height, data };
    for (let y = 0; y < height; y++) {
        data.fill(255, (y * width + width / 2) * 4, (y + 1) * width * 4);
    }
    page.detectEdges();
    assert.ok(page.edgeImage.every(value => value === 0));
    const boundary = 4 * width + width / 2;
    assert.equal(ctx.output[boundary * 4], 0);

    for (let i = 3; i < data.length; i += 4) data[i] = 255;
    page.detectEdges();
    assert.equal(page.edgeImage[boundary], 255);
    assert.equal(ctx.output[boundary * 4], 255);
});
