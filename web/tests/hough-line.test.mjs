import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('near-vertical Hough lines retain their slope', () => {
    const endpoints = [];
    const context = {
        drawImage() {},
        beginPath() {},
        moveTo: (...point) => endpoints.push(point),
        lineTo: (...point) => endpoints.push(point),
        stroke() {}
    };
    const canvas = { getContext: () => context };
    const source = fs.readFileSync(new URL('../script.js', import.meta.url), 'utf8');
    const Scanner = vm.runInNewContext(`${source}\nDocumentScanner`, {
        document: { addEventListener() {}, getElementById: () => canvas }
    });
    const scanner = Object.create(Scanner.prototype);
    scanner.imageData = { width: 120, height: 160 };
    scanner.houghAccumulator = [];
    scanner.findHoughPeaks = () => [{ rho: 250, theta: 5 }];

    scanner.detectLines();

    assert.deepEqual(endpoints.map(([, y]) => y), [0, 160]);
    const angle = 5 * Math.PI / 180;
    for (const [x, y] of endpoints) {
        assert.ok(Math.abs(x * Math.cos(angle) + y * Math.sin(angle) - 50) < 1e-9);
    }
});
