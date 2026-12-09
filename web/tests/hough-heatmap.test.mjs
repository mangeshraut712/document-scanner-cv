import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const script = readFileSync(new URL('../script.js', import.meta.url), 'utf8');

function renderHeatmap(rows, peaks = [], thetaSteps = 3) {
    let painted;
    const canvas = {
        getContext: () => ({
            createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
            putImageData: (image) => { painted = image.data; },
        }),
    };
    const accumulator = Array.from({ length: rows }, () => Array(thetaSteps).fill(0));
    for (const [rho, theta, votes] of peaks) accumulator[rho][theta] = votes;
    const document = { addEventListener() {}, getElementById: () => canvas };
    const Scanner = runInNewContext(script + '\nDocumentScanner;', { document });
    Object.create(Scanner.prototype).visualizeHoughTransform(accumulator);
    return {
        width: canvas.width,
        height: canvas.height,
        pixel: (x, y) => Array.from(painted.slice((y * canvas.width + x) * 4, (y * canvas.width + x) * 4 + 4)),
    };
}

test('downsampling retains peaks in skipped rows and does not shift theta columns', () => {
    const map = renderHeatmap(801, [[1, 1, 29], [800, 2, 29]]);
    assert.deepEqual([map.width, map.height], [6, 400]);
    const bright = [255, 255, 255, 255];
    const dark = [0, 0, 0, 255];
    assert.deepEqual(Array.from({ length: 6 }, (_, x) => map.pixel(x, 0)), [dark, dark, bright, bright, dark, dark]);
    assert.deepEqual(Array.from({ length: 6 }, (_, x) => map.pixel(x, 399)), [dark, dark, dark, dark, bright, bright]);
});

test('one rho row still paints the original two pixels per theta', () => {
    const map = renderHeatmap(1, [[0, 0, 20], [0, 1, 10]], 2);
    assert.deepEqual([map.width, map.height], [4, 1]);
    assert.deepEqual(Array.from({ length: 4 }, (_, x) => map.pixel(x, 0)), [
        [255, 255, 255, 255], [255, 255, 255, 255], [127, 127, 127, 255], [127, 127, 127, 255],
    ]);
});

test('zero votes still produce a fully opaque black heatmap', () => {
    const map = renderHeatmap(801, [], 2);
    for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) assert.deepEqual(map.pixel(x, y), [0, 0, 0, 255]);
    }
});
