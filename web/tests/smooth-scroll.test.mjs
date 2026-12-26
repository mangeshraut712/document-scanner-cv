import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const source = fs.readFileSync(new URL('../script.js', import.meta.url), 'utf8');

for (const reduced of [true, false]) {
  test(`opening the scanner pipeline respects reduced motion = ${reduced}`, () => {
    const scrolled = [];
    const pipeline = {
      style: {},
      scrollIntoView: options => scrolled.push({ ...options }),
    };
    const document = {
      addEventListener() {},
      getElementById: id => id === 'pipeline' ? pipeline : null,
    };
    const matchMedia = query => {
      assert.equal(query, '(prefers-reduced-motion: reduce)');
      return { matches: reduced };
    };
    const Scanner = vm.runInNewContext(source + '\nDocumentScanner', { document, matchMedia });
    Scanner.prototype.showPipeline();
    assert.deepEqual(scrolled, [{ behavior: reduced ? 'auto' : 'smooth', block: 'start' }]);
  });
}
