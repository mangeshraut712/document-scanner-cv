import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../script.js', import.meta.url), 'utf8');
const Scanner = new Function('document', source + '\nreturn DocumentScanner;')({
    addEventListener() {}
});
const scanner = Object.create(Scanner.prototype);

test('Gaussian smoothing weighs nearby pixels more heavily', () => {
    const input = new Uint8ClampedArray(49);
    input[3 * 7 + 3] = 255;
    const blurred = scanner.gaussianBlur(input, 7, 7);

    assert.deepEqual([...blurred.slice(3 * 7, 4 * 7)], [0, 6, 24, 36, 24, 6, 0]);
});

test('Gaussian smoothing preserves a uniform image through the borders', () => {
    const input = new Uint8ClampedArray(6).fill(70);
    assert.deepEqual(scanner.gaussianBlur(input, 3, 2), input);
});
