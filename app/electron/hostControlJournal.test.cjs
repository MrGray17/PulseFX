const assert = require('node:assert/strict');
const { HostControlJournal } = require('./hostControlJournal.cjs');

const journal = new HostControlJournal();
journal.remember('status', []);
journal.remember('app_mute', [123, true]);
journal.remember('quit', []);
assert.deepEqual(journal.snapshot(), []);
journal.remember('eq', [0, 2]);
journal.remember('eq', [1, 3]);
journal.remember('mode', ['signature']);
journal.remember('eq', ['0', 5]);
assert.deepEqual(journal.snapshot(), [
  { name: 'eq', args: [1, 3] },
  { name: 'mode', args: ['signature'] },
  { name: 'eq', args: ['0', 5] },
]);
journal.remember('mode', ['signature']);
assert.equal(journal.snapshot().at(-1).name, 'mode');
const args = [-2, 0];
journal.remember('headphone_profile', args);
args[0] = 9;
const snapshot = journal.snapshot();
snapshot.at(-1).args[0] = 8;
assert.equal(journal.snapshot().at(-1).args[0], -2);
journal.remember('eq', [31, 9]);
journal.remember('eq', [-1, 9]);
assert.equal(journal.snapshot().length, 4);
for (let i = 0; i < 5000; ++i) journal.remember('bass', [i / 5000]);
assert.equal(journal.snapshot().length, 5);
assert.equal(journal.snapshot().at(-1).args[0], 4999 / 5000);
console.log('PulseFX acknowledged control journal tests passed');

const scenes = new HostControlJournal();
scenes.remember('scene_set', ['music.exe', 'music', false, 60]);
scenes.remember('scene_set', ['game.exe', 'game', true, 90]);
scenes.remember('scene_set', ['music.exe', 'voice', true, 80]);
assert.equal(scenes.snapshot().length, 2);
scenes.remember('scene_remove', ['GAME.EXE']);
assert.equal(scenes.snapshot().length, 1);
scenes.remember('scene_clear', []);
assert.deepEqual(scenes.snapshot(), [{name:'scene_clear',args:[]}]);
scenes.remember('spatial_calibration', [true, 1.05, 1, 0.9, -0.5]);
scenes.remember('signature_strength', [0.8]);
scenes.remember('content', ['music']);
scenes.remember('content_intent', ['auto']);
assert.equal(scenes.snapshot().filter(x=>['content','content_intent'].includes(x.name)).length, 1);
assert.equal(scenes.snapshot().at(-1).args[0], 'auto');
