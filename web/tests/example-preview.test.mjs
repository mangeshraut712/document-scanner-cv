import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../script.js', import.meta.url), 'utf8');

test('each example replaces the rectified preview after its image loads', () => {
    const images = [];
    class TestImage {
        constructor() { images.push(this); }
    }
    const Scanner = vm.runInNewContext(source + '\nDocumentScanner;', {
        document: { addEventListener() {} },
        Image: TestImage,
    });
    const scanner = Object.create(Scanner.prototype);
    const rendered = [];
    scanner.showPipeline = () => {};
    scanner.displayOriginalImage = () => {};
    scanner.updateCornerDisplay = () => {};
    scanner.rectifyImage = () => {
        rendered.push([scanner.inputImage.src, scanner.corners.length]);
    };

    scanner.loadExampleImage('1');
    assert.deepEqual(rendered, []);
    images[0].onload();
    assert.deepEqual(rendered, [['examples/input1.png', 4]]);

    scanner.loadExampleImage('2');
    assert.equal(rendered.length, 1);
    images[1].onload();
    assert.deepEqual(rendered, [['examples/input1.png', 4], ['examples/input2.png', 4]]);
});

test('resetting corners clears the old rectified preview and hides its download', () => {
    const cleared = [];
    const canvas = {
        width: 850, height: 1100,
        getContext: () => ({ clearRect: (...area) => cleared.push(area) })
    };
    const download = { style: { display: 'flex' } };
    const count = {};
    const elements = { rectifiedCanvas: canvas, downloadBtn: download, cornerCount: count };
    const Scanner = vm.runInNewContext(source + '\nDocumentScanner;', {
        document: { addEventListener() {}, getElementById: id => elements[id] }
    });
    const scanner = Object.create(Scanner.prototype);
    scanner.corners = [{ x: 1, y: 1 }];
    scanner.resetCorners();

    assert.deepEqual(cleared, [[0, 0, 850, 1100]]);
    assert.equal(download.style.display, 'none');
    assert.equal(count.textContent, '0/4');
});
