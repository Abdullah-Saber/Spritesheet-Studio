import assert from 'node:assert/strict';
import { HistoryManager, cloneHistoryValue } from '../src/engine/core/history.js';

const h = new HistoryManager({ limit: 2, clone: cloneHistoryValue });
let state = { bones: [{ h: new Float32Array([1, 2]) }], weights: new Uint8Array([1, 2]) };
const transact = (label, mutate) => { h.begin(label, state); mutate(); h.commit(state); };

transact('drag', () => { state.bones[0].h[0] = 8; state.weights[0] = 9; });
assert.equal(h.undoStack.length, 1);
state = h.undo();
assert.equal(state.bones[0].h[0], 1);
assert.deepEqual([...state.weights], [1, 2]);
state = h.redo();
assert.equal(state.bones[0].h[0], 8);
assert.equal(state.weights[0], 9);

transact('paint', () => { state.weights[1] = 7; });
assert.equal(h.undoStack.length, 2);
state = h.undo();
transact('new operation', () => { state.weights[0] = 4; });
assert.equal(h.canRedo, false);

transact('old', () => { state.weights[0] = 3; });
assert.equal(h.undoStack.length, 2, 'history limit removes oldest entries');
assert.notEqual(h.undo(), null);
assert.notEqual(h.undo(), null);
assert.equal(h.undo(), null, 'empty undo is safe after stack is exhausted');

const grouped = new HistoryManager({ clone: cloneHistoryValue });
let points = [0];
grouped.begin('continuous pointer interaction', points);
points.push(1, 2, 3, 4);
grouped.commit(points);
assert.equal(grouped.undoStack.length, 1);
assert.deepEqual(grouped.undo(), [0]);

const cancelled = new HistoryManager({ clone: cloneHistoryValue });
let cancelledState = { x: 1, points: new Float32Array([2, 3]) };
cancelled.begin('cancelled drag', cancelledState);
cancelledState.x = 9;
cancelledState.points[0] = 8;
const restored = cancelled.rollback();
assert.equal(restored.x, 1, 'rollback restores the pre-interaction scalar');
assert.deepEqual([...restored.points], [2, 3], 'rollback restores typed arrays');
assert.equal(cancelled.undoStack.length, 0);
assert.equal(cancelled.transaction, null);

console.log('History tests passed: cloning, undo/redo, redo invalidation, empty handling, grouping, and limit cleanup.');
