import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../script.js', import.meta.url), 'utf8');

function setup() {
    const readers = [];
    const images = [];
    const alerts = [];
    const handlers = {};
    const input = { value: '', files: [] };
    const Scanner = vm.runInNewContext(`${source}\nDocumentScanner`, {
        document: {
            addEventListener() {},
            getElementById: id => Object.assign(id === 'imageInput' ? input : {}, {
                addEventListener: (type, handler) => { handlers[id + type] = handler; }
            }),
            querySelectorAll: () => [{
                addEventListener: (type, handler) => { handlers.example = handler; }
            }]
        },
        alert: message => alerts.push(message),
        console: { error() {} },
        FileReader: class {
            readAsDataURL(file) { readers.push(this); this.file = file; }
            finish() { this.onload({ target: { result: this.file } }); }
        },
        Image: class {
            set src(value) { this.url = value; images.push(this); }
        }
    });
    const scanner = Object.create(Scanner.prototype);
    const displayed = [];
    scanner.showPipeline = () => {};
    scanner.displayOriginalImage = () => displayed.push(scanner.inputImage.url);
    scanner.resetCorners = () => {};
    scanner.setExampleCorners = () => {};
    scanner.rectifyImage = () => {};
    scanner.setupEventListeners();
    return {
        readers, images, alerts, displayed,
        upload: file => {
<<<<<<< HEAD
            if (input.value === file) return;
            input.value = file;
            input.files = [file];
            handlers.imageInputchange({ target: input });
=======
            const target = { files: [file], value: 'image.png' };
            handlers.imageInputchange({ target });
            return target.value;
>>>>>>> 7f4d99962a1a0d1296436cbf75bc0f330c16d493
        },
        sample: number => handlers.example({ currentTarget: { dataset: { example: number } } })
    };
}

test('a delayed upload read cannot replace a newer sample selection', () => {
    const { upload, sample, readers, images, displayed } = setup();
    upload('older');
    sample('2');
    images[0].onload();
    readers[0].finish();
    images[1]?.onload();
    assert.deepEqual(displayed, ['examples/input2.png']);
});

test('a delayed sample decode cannot replace a newer upload', () => {
    const { upload, sample, readers, images, displayed } = setup();
    sample('1');
    upload('newer');
    readers[0].finish();
    images[1].onload();
    images[0].onload();
    assert.deepEqual(displayed, ['newer']);
});

test('obsolete selection errors are silent and the latest error is reported', () => {
    const { upload, sample, readers, images, alerts } = setup();
    sample('1');
    upload('older');
    readers[0].finish();
    upload('newer');
    images[0].onerror();
    images[1].onerror();
    readers[0].onerror();
    readers[1].onerror();
    assert.equal(alerts.length, 1);
    assert.match(alerts[0], /choose a valid image file/i);
});

<<<<<<< HEAD
test('the same file can be picked again after viewing a sample', () => {
    const { upload, sample, readers, images, displayed } = setup();
    upload('document.png');
    readers[0].finish();
    images[0].onload();
    sample('2');
    images[1].onload();
    upload('document.png');
    assert.equal(readers.length, 2);
    readers[1].finish();
    images[2].onload();
    assert.deepEqual(displayed, ['document.png', 'examples/input2.png', 'document.png']);
=======
test('rejecting an oversized upload does not cancel a pending sample', () => {
    const { upload, sample, readers, images, alerts, displayed } = setup();
    sample('2');
    assert.equal(upload({ size: 10_000_001 }), '');
    images[0].onload();

    assert.equal(readers.length, 0);
    assert.equal(alerts.length, 1);
    assert.match(alerts[0], /10 MB/);
    assert.deepEqual(displayed, ['examples/input2.png']);
>>>>>>> 7f4d99962a1a0d1296436cbf75bc0f330c16d493
});
