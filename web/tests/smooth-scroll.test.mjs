import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

test('logo keeps native top navigation and section links still scroll smoothly', () => {
  const listeners = new Map();
  const anchors = ['#', '#demo'].map((hash) => ({
    getAttribute: () => hash,
    addEventListener: (type, listener) => listeners.set(hash, { type, listener }),
  }));
  const scrolled = [];
  const document = {
    addEventListener() {},
    querySelectorAll: () => anchors,
    querySelector(selector) {
      if (selector === '#') throw new SyntaxError('Invalid CSS selector');
      assert.equal(selector, '#demo');
      return { scrollIntoView: (options) => scrolled.push({ ...options }) };
    },
  };
  const source = fs.readFileSync(new URL('../script.js', import.meta.url), 'utf8');
  const Scanner = vm.runInNewContext(source + '\nDocumentScanner', { document });
  Scanner.prototype.setupSmoothScroll();
  let prevented = 0;
  const event = { preventDefault: () => prevented++ };
  assert.equal(listeners.get('#').type, 'click');
  listeners.get('#').listener(event);
  assert.equal(prevented, 0);
  assert.deepEqual(scrolled, []);
  listeners.get('#demo').listener(event);
  assert.equal(prevented, 1);
  assert.deepEqual(scrolled, [{ behavior: 'smooth', block: 'start' }]);
});
