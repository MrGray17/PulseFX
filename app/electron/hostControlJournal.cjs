'use strict';

// Keep only last acknowledged state-changing controls, in their last-update
// order. Mode ordering matters: a sound-shaping command switches to Manual.
const controls = new Set([
  'mode', 'output', 'enabled', 'night', 'headphone_enable',
  'headphone_profile', 'preamp', 'bass', 'clarity', 'fidelity',
  'spatial', 'surround', 'ambience', 'dynamics', 'pitch', 'eq', 'speaker_gains', 'content_intent', 'interactive', 'spatial_tuning',
]);

class HostControlJournal {
  #commands = new Map();

  remember(name, args) {
    if (!controls.has(name)) return;
    const band = name === 'eq' ? Number(args[0]) : null;
    if (name === 'eq' && (!Number.isInteger(band) || band < 0 || band >= 31)) return;
    const key = name === 'eq' ? `eq:${band}` : name;
    this.#commands.delete(key);
    this.#commands.set(key, { name, args: [...args] });
  }

  snapshot() {
    return Array.from(this.#commands.values(), ({ name, args }) => ({ name, args: [...args] }));
  }
}

module.exports = { HostControlJournal };
