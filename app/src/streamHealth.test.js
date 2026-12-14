import assert from 'node:assert/strict';
import { StreamHealth } from './streamHealth.js';
const health = new StreamHealth();
const status = (under, generation = 1, enginePid = 5) => ({running:true, enginePid, stats:{underruns:under,streamGeneration:generation}});
assert.equal(health.observe(status(11), 0), 0); // historical count on connect
assert.equal(health.observe(status(11), 2000), 0);
assert.equal(health.observe(status(12), 3000), 10000);
assert.equal(health.observe(status(12), 8000), 5000);
assert.equal(health.observe(status(12), 14000), 0);
assert.equal(health.observe(status(13), 15000), 10000);
assert.equal(health.observe(status(13, 2), 16000), 0); // new stream baseline
assert.equal(health.observe(status(0, 2, 6), 17000), 0); // worker recovery
assert.equal(health.observe({...status(0,2,6),stats:{streamGeneration:2,captureDiscontinuities:1}},18000),10000);
console.log('Stream health tests passed');
