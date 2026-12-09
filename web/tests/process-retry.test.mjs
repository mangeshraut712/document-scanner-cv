import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('processing restores the button after an error and lets the user retry', () => {
    const pending = [];
    const alerts = [];
    const button = { disabled: false, innerHTML: 'Process' };
    const source = fs.readFileSync(new URL('../script.js', import.meta.url), 'utf8');
    const Scanner = vm.runInNewContext(source + '\nDocumentScanner', {
        document: { addEventListener() {}, getElementById: () => button },
        setTimeout: callback => pending.push(callback),
        alert: message => alerts.push(message),
        console: { error() {} }
    });
    const scanner = Object.create(Scanner.prototype);
    scanner.inputImage = {};
    scanner.detectEdges = () => { throw new Error('canvas failure'); };
    scanner.computeHoughTransform = () => {};
    scanner.detectLines = () => {};
    let completed = 0;
    scanner.updateCornerDisplay = () => { completed++; };

    scanner.processImage();
    assert.equal(button.disabled, true);
    assert.doesNotThrow(pending.shift());
    assert.equal(button.disabled, false);
    assert.equal(button.innerHTML, 'Process');
    assert.equal(alerts.length, 1);

    scanner.detectEdges = () => {};
    scanner.processImage();
    pending.shift()();
    assert.equal(completed, 1);
    assert.equal(button.disabled, false);
    assert.equal(alerts.length, 1);
});


test('processing reports errors when the process button is absent', () => {
    const pending = [];
    const alerts = [];
    const source = fs.readFileSync(new URL('../script.js', import.meta.url), 'utf8');
    const Scanner = vm.runInNewContext(source + '\nDocumentScanner', {
        document: { addEventListener() {}, getElementById: () => null },
        setTimeout: callback => pending.push(callback),
        alert: message => alerts.push(message),
        console: { error() {} }
    });
    const scanner = Object.create(Scanner.prototype);
    scanner.inputImage = {};
    scanner.detectEdges = () => { throw new Error('canvas failure'); };
    scanner.processImage();
    pending.shift()();
    assert.equal(alerts.length, 1);
});
