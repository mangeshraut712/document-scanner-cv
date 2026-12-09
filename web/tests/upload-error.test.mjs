import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../script.js', import.meta.url), 'utf8');

function setup(failure) {
    const messages = [];
    const calls = [];
    const reads = [];
    const sandbox = {
        document: { addEventListener() {} },
        alert: message => messages.push(message),
        FileReader: class {
            readAsDataURL(file) {
                reads.push(file);
                if (failure === 'read') this.onerror?.();
                else this.onload({ target: { result: 'data:image/png;base64,AAAA' } });
            }
        },
        Image: class {
            set src(value) {
                this.url = value;
                if (failure === 'decode') this.onerror?.();
                else this.onload();
            }
        }
    };
    const Scanner = vm.runInNewContext(`${source}\nDocumentScanner`, sandbox);
    const scanner = Object.create(Scanner.prototype);
    const previous = {};
    scanner.inputImage = previous;
    scanner.showPipeline = () => calls.push('show');
    scanner.displayOriginalImage = () => calls.push('display');
    scanner.resetCorners = () => calls.push('reset');
    return { scanner, previous, messages, calls, reads };
}

for (const failure of ['read', 'decode']) {
    test(`an upload ${failure} failure is reported without replacing the active scan`, () => {
        const { scanner, previous, messages, calls } = setup(failure);
        scanner.loadImage({});
        assert.equal(messages.length, 1);
        assert.match(messages[0], /choose a valid image file/i);
        assert.equal(scanner.inputImage, previous);
        assert.deepEqual(calls, []);
    });
}

test('a valid upload sets the image and shows the scan without a warning', () => {
    const { scanner, previous, messages, calls } = setup();
    scanner.loadImage({});
    assert.notEqual(scanner.inputImage, previous);
    assert.equal(scanner.inputImage.url, 'data:image/png;base64,AAAA');
    assert.deepEqual(calls, ['show', 'display', 'reset']);
    assert.deepEqual(messages, []);
});

test('an upload above 10 MB is rejected before reading or replacing the scan', () => {
    const { scanner, previous, messages, calls, reads } = setup();
    scanner.loadImage({ size: 10_000_001 });
    assert.deepEqual(reads, []);
    assert.equal(scanner.inputImage, previous);
    assert.deepEqual(calls, []);
    assert.equal(messages.length, 1);
    assert.match(messages[0], /10 MB/);
});

test('an upload at the 10 MB limit can be read', () => {
    const { scanner, previous, messages, reads } = setup();
    const file = { size: 10_000_000 };
    scanner.loadImage(file);
    assert.deepEqual(reads, [file]);
    assert.notEqual(scanner.inputImage, previous);
    assert.deepEqual(messages, []);
});
