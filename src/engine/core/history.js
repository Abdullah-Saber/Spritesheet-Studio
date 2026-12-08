/** Small, UI-independent undo/redo transaction manager. */
export class HistoryManager {
  constructor({ limit = 100, clone = value => value } = {}) {
    this.limit = Math.max(1, limit);
    this.clone = clone;
    this.undoStack = [];
    this.redoStack = [];
    this.transaction = null;
  }

  begin(label, before) {
    if (this.transaction) return false;
    this.transaction = { label, before: this.clone(before) };
    return true;
  }

  commit(after) {
    if (!this.transaction) return false;
    const entry = { ...this.transaction, after: this.clone(after) };
    this.transaction = null;
    if (JSON.stringify(entry.before) === JSON.stringify(entry.after)) return false;
    this.undoStack.push(entry);
    if (this.undoStack.length > this.limit)
      this.undoStack.splice(0, this.undoStack.length - this.limit);
    this.redoStack.length = 0;
    return true;
  }

  cancel() {
    this.transaction = null;
  }

  rollback() {
    if (!this.transaction) return null;
    const snapshot = this.clone(this.transaction.before);
    this.transaction = null;
    return snapshot;
  }

  clear() {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.transaction = null;
  }

  undo() {
    if (this.transaction || !this.undoStack.length) return null;
    const entry = this.undoStack.pop();
    this.redoStack.push(entry);
    return this.clone(entry.before);
  }

  redo() {
    if (this.transaction || !this.redoStack.length) return null;
    const entry = this.redoStack.pop();
    this.undoStack.push(entry);
    return this.clone(entry.after);
  }

  get canUndo() { return this.undoStack.length > 0 && !this.transaction; }
  get canRedo() { return this.redoStack.length > 0 && !this.transaction; }
}

export const cloneHistoryValue = value => {
  if (value instanceof ArrayBuffer) return value.slice(0);
  if (ArrayBuffer.isView(value)) return new value.constructor(value);
  if (Array.isArray(value)) return value.map(cloneHistoryValue);
  if (value && typeof value === 'object') {
    const result = {};
    for (const [key, item] of Object.entries(value)) result[key] = cloneHistoryValue(item);
    return result;
  }
  return value;
};
