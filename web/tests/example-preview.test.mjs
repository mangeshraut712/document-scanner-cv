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

test('undo keeps three points, invalidates the rendered output and accepts the next point', () => {
    const canvas = { width: 100, height: 60, getContext: () => ({ clearRect() {} }) };
    const nodes = { downloadBtn: { style: { display: 'flex' } }, rectifiedCanvas: canvas };
    const Scanner = vm.runInNewContext(source + '\nDocumentScanner;', {
        document: { addEventListener() {}, getElementById: id => nodes[id] }
    });
    const scanner = Object.create(Scanner.prototype);
    scanner.corners = [1, 2, 3, 4];
    let updates = 0;
    scanner.updateCornerDisplay = () => { updates++; };
    scanner.undoCorner();
    assert.deepEqual(scanner.corners, [1, 2, 3]);
    assert.equal(nodes.downloadBtn.style.display, 'none');
    assert.equal(updates, 1);
    scanner.corners = [];
    scanner.undoCorner();
    assert.equal(updates, 1);
});

test('example 2 marks the full form, including both bottom corners', () => {
    const Scanner = vm.runInNewContext(source + '\nDocumentScanner;', {
        document: { addEventListener() {} }
    });
    const scanner = Object.create(Scanner.prototype);
    scanner.updateCornerDisplay = () => {};
    scanner.setExampleCorners('2');

    // Measured paper edges in the original 768 × 1024 image.
    const edges = [[29, 228], [571, 150], [729, 861], [132, 987]];
    assert.equal(scanner.corners.length, edges.length);
    edges.forEach(([x, y], index) => {
        const point = scanner.corners[index];
        assert.ok(Math.hypot(point.x - x, point.y - y) <= 3);
    });
    assert.ok(scanner.pageTransform());
});
