import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../script.js', import.meta.url), 'utf8');

function setup() {
    const handlers = {};
    const context = { drawImage() {}, getImageData: () => ({ width: 1, height: 1 }) };
    const Scanner = vm.runInNewContext(source + '\nDocumentScanner', {
        document: {
            addEventListener() {},
            querySelectorAll: () => [],
            getElementById: id => ({
                addEventListener: (type, callback) => { handlers[id + type] = callback; },
                getContext: () => context
            })
        }
    });
    const scanner = Object.create(Scanner.prototype);
    const calls = [];
    scanner.imageData = { width: 1, height: 1 };
    scanner.houghAccumulator = [[1]];
    scanner.detectEdges = () => calls.push('edges');
    scanner.computeHoughTransform = () => calls.push('hough');
    scanner.detectLines = () => calls.push('lines');
    scanner.setupEventListeners();

    return {
        scanner, calls,
        input: () => handlers.edgeThresholdinput({ target: { value: '120' } }),
        commit: () => handlers.edgeThresholdchange?.()
    };
}

test('committing a threshold change refreshes already-computed overlays', () => {
    const { scanner, calls, input, commit } = setup();
    input();
    assert.equal(scanner.edgeThreshold, 120);
    assert.deepEqual(calls, ['edges']);
    commit();
    assert.deepEqual(calls, ['edges', 'hough', 'lines']);
});

test('a new image does not reuse the prior image Hough accumulator', () => {
    const { scanner, calls, input, commit } = setup();
    scanner.inputImage = { width: 1, height: 1 };
    scanner.displayOriginalImage();
    assert.equal(scanner.houghAccumulator, null);
    input();
    commit();
    assert.deepEqual(calls, ['edges']);
});
