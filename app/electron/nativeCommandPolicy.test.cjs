const assert = require('node:assert/strict');
const { allowedCommands, validateNativeCommand } = require('./nativeCommandPolicy.cjs');

const rendererCommands = [
  'ping', 'status', 'devices', 'apps', 'quit', 'mode', 'output', 'enabled', 'night',
  'content', 'low_latency', 'signature_strength',
  'scene_enable', 'scene_set', 'scene_remove', 'scene_clear', 'spatial_calibration',
  'headphone_enable', 'headphone_profile', 'preamp', 'bass', 'clarity', 'fidelity', 'spatial',
  'surround', 'ambience', 'dynamics', 'pitch', 'eq', 'app_volume', 'app_mute', 'speaker_gains', 'content_intent', 'interactive', 'spatial_tuning',
];

for (const command of rendererCommands) {
  assert.equal(allowedCommands.has(command), true, `missing native command policy entry: ${command}`);
  assert.equal(validateNativeCommand(command, []), true);
}

assert.throws(() => validateNativeCommand('definitely_not_a_command', []), /unsupported native host command/);
assert.throws(() => validateNativeCommand('mode', Array.from({ length: 53 }, () => 0)), /invalid command arguments/);
assert.throws(() => validateNativeCommand('mode', [{ nope: true }]), /invalid command argument type/);
assert.throws(() => validateNativeCommand('mode', ['x'.repeat(4097)]), /command argument is too long/);
assert.equal(validateNativeCommand('mode', ['signature']), true);
assert.equal(validateNativeCommand('mode', ['manual']), true);
assert.equal(validateNativeCommand('scene_set', ['spotify.exe', 'music', false, 60]), true);
assert.equal(validateNativeCommand('spatial_calibration', [true, 1.02, 1, 0.95, -0.5]), true);

for (const value of [NaN, Infinity, -Infinity]) {
  assert.throws(() => validateNativeCommand('bass', [value]), /non-finite command argument/);
}
assert.throws(() => validateNativeCommand('output', ['device\0suffix']), /NUL in command argument/);
assert.equal(validateNativeCommand('bass', [0]), true);

console.log('PulseFX native command policy tests passed');
