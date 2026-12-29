const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const sourcePath = process.argv[2];
assert.ok(sourcePath, 'content.js path is required');
const source = fs.readFileSync(sourcePath, 'utf8');
const marker = '})();';
const markerIndex = source.lastIndexOf(marker);
assert.notEqual(markerIndex, -1, 'content.js IIFE marker not found');
const instrumented = source.slice(0, markerIndex)
  + 'globalThis.__contentTest = { composer, sendButton };\n'
  + source.slice(markerIndex);

function element({ id = '', top = 0, text = '', conversation = false, disabled = false } = {}) {
  return {
    id,
    innerText: text,
    textContent: text,
    disabled,
    conversation,
    getAttribute(name) {
      if (name === 'aria-disabled') return disabled ? 'true' : null;
      return null;
    },
    getClientRects() { return [{}]; },
    getBoundingClientRect() { return { top }; },
    closest() { return this.conversation ? {} : null; },
  };
}

let composers = [];
let buttons = [];
const document = {
  querySelectorAll(selector) {
    if (selector.includes('#prompt-textarea')) return composers;
    if (selector.includes('button')) return buttons;
    return [];
  },
  querySelector(selector) {
    if (selector === '#prompt-textarea') return null;
    return composers[0] || null;
  },
};
const sandbox = {
  document,
  getComputedStyle() { return { display: 'block', visibility: 'visible' }; },
  chrome: { runtime: { onMessage: { addListener() {} } } },
};
vm.createContext(sandbox);
vm.runInContext(instrumented, sandbox);
const api = vm.runInContext('globalThis.__contentTest', sandbox);

const conversationEditor = element({ top: 100, conversation: true, text: 'code' });
const mainComposer = element({ top: 500 });
composers = [conversationEditor, mainComposer];
assert.equal(api.composer(), mainComposer, 'conversation editor must not replace the composer');

const bottomComposer = element({ top: 700 });
composers = [mainComposer, bottomComposer];
assert.equal(api.composer(), bottomComposer, 'bottom-most visible composer must win');

const analyser = element({ text: 'Analyser' });
const frenchSend = element({ text: 'Envoyer' });
buttons = [analyser, frenchSend];
assert.equal(api.sendButton(), frenchSend, 'French Envoyer button must be recognized, not Analyser');

const disabledFrenchSend = element({ text: 'Envoyer', disabled: true });
const englishSend = element({ text: 'Send' });
buttons = [disabledFrenchSend, englishSend];
assert.equal(api.sendButton(), englishSend, 'disabled send buttons must not be selected');

console.log('content.js regression checks passed');
