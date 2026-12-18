'use strict';

const allowedCommands = new Set([
  'ping', 'status', 'devices', 'apps', 'quit', 'mode', 'output', 'enabled', 'night',
  'content', 'low_latency', 'signature_strength',
  'scene_enable', 'scene_set', 'scene_remove', 'scene_clear', 'spatial_calibration',
  'daemon_state',
  'engine_ready', 'headphone_profile_named',
  'source',
  'headphone_enable', 'headphone_profile', 'preamp', 'bass', 'clarity', 'fidelity', 'spatial',
  'surround', 'ambience', 'dynamics', 'pitch', 'eq', 'app_volume', 'app_mute', 'speaker_gains', 'content_intent', 'interactive', 'spatial_tuning',
]);

function validateNativeCommand(name, args = []) {
  if (typeof name !== 'string' || !allowedCommands.has(name)) {
    throw new Error('unsupported native host command');
  }
  if (!Array.isArray(args) || args.length > 52) throw new Error('invalid command arguments');
  for (const arg of args) {
    if (!['string', 'number', 'boolean'].includes(typeof arg)) throw new Error('invalid command argument type');
    if (typeof arg === 'number' && !Number.isFinite(arg)) throw new Error('non-finite command argument');
    if (typeof arg === 'string' && arg.includes('\0')) throw new Error('NUL in command argument');
    if (String(arg).length > 4096) throw new Error('command argument is too long');
  }
  return true;
}

module.exports = {
  allowedCommands,
  validateNativeCommand,
};
