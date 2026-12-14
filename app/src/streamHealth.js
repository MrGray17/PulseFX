// Counts remain cumulative in diagnostics. Only a newly observed increase is a
// recent interruption; reconnecting must not relabel history as a fresh fault.
export class StreamHealth {
  constructor(recentMs = 10000) {
    this.recentMs = recentMs;
    this.previous = null;
    this.lastDrop = -Infinity;
  }
  observe(status, now) {
    const stats = status.stats ?? {};
    const next = {
      engine: status.enginePid, generation: stats.streamGeneration,
      under: stats.underruns ?? 0, over: stats.overruns ?? 0,
      discontinuities: stats.captureDiscontinuities ?? 0,
    };
    const before = this.previous;
    if (!before || next.engine !== before.engine || next.generation !== before.generation ||
        next.under < before.under || next.over < before.over || next.discontinuities < before.discontinuities) {
      this.lastDrop = -Infinity;
    } else if (next.under > before.under || next.over > before.over || next.discontinuities > before.discontinuities) {
      this.lastDrop = now;
    }
    this.previous = next;
    return status.running ? Math.max(0, this.lastDrop + this.recentMs - now) : 0;
  }
}
