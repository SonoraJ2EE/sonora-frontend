import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayQueue } from '../../features/music/player/queue.js';
test('manual next stops at the end and previous does not wrap by default', () => {
    const queue = createPlayQueue(['a', 'b']); assert.equal(queue.previous(), null); assert.equal(queue.next(), 'a'); assert.equal(queue.next(), 'b'); assert.equal(queue.next(), null); assert.equal(queue.previous(), 'a');
});
test('repeat-one repeats only on ended; repeat-all wraps', () => {
    const queue = createPlayQueue(['a', 'b']); queue.select(1); assert.equal(queue.cycleRepeat(), 'all'); assert.equal(queue.next(), 'a'); queue.cycleRepeat(); assert.equal(queue.next({ ended: true }), 'a'); assert.equal(queue.next(), 'b');
});
test('reorder and removal preserve the current entry even with duplicate songs', () => {
    const queue = createPlayQueue(['a', 'b', 'a']); queue.select(2); const activeKey = queue.snapshot().entries[2].key;
    queue.move(0, 2); assert.equal(queue.snapshot().entries[queue.snapshot().index].key, activeKey);
    queue.remove(0); assert.equal(queue.current(), 'a');
    const before = queue.snapshot().entries.length; queue.remove(queue.snapshot().index); assert.equal(queue.snapshot().entries.length, before);
});
test('shuffle chooses a different entry and handles single/empty queues', () => {
    const queue = createPlayQueue(['a', 'b', 'c'], () => 0); queue.select(0); queue.toggleShuffle(); assert.equal(queue.next(), 'b');
    const empty = createPlayQueue(); assert.equal(empty.next(), null); empty.append('x'); assert.equal(empty.next(), 'x'); empty.toggleShuffle(); assert.equal(empty.next(), null);
});
test('queue snapshots cannot mutate live state and invalid operations are ignored', () => {
    const queue = createPlayQueue(['a', 'b']); const snapshot = queue.snapshot(); snapshot.entries[0].trackId = 'bad';
    queue.move(-1, 5); queue.remove(9); assert.equal(queue.next(), 'a'); assert.equal(queue.select(10), null); assert.equal(queue.current(), 'a');
});
