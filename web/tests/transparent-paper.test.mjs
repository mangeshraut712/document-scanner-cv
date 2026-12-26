import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const source = readFileSync(new URL('../script.js', import.meta.url), 'utf8');
const Scanner = vm.runInNewContext(source + '\nDocumentScanner', {
    document: { addEventListener() {} }
});
const scanner = Object.create(Scanner.prototype);

test('edge analysis sees white paper through transparent pixels without changing the source', () => {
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
