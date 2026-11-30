import type { DrawingDocument } from '@orvexa/shared-types';

export class CommandHistory<T = DrawingDocument> {
  private past: T[] = [];
  private present: T;
  private future: T[] = [];
  private readonly maxEntries: number;

  constructor(initial: T, maxEntries = 50) {
    this.present = structuredClone(initial);
    this.maxEntries = maxEntries;
  }

  get current(): T {
    return this.present;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  push(nextState: T): T {
    this.past.push(structuredClone(this.present));
    if (this.past.length > this.maxEntries) {
      this.past.shift();
    }
    this.present = structuredClone(nextState);
    this.future = [];
    return this.present;
  }

  undo(): T {
    const prev = this.past.pop();
    if (!prev) return this.present;
    this.future.unshift(structuredClone(this.present));
    this.present = prev;
    return this.present;
  }

  redo(): T {
    const next = this.future.shift();
    if (!next) return this.present;
    this.past.push(structuredClone(this.present));
    this.present = next;
    return this.present;
  }

  reset(state: T): void {
    this.past = [];
    this.future = [];
    this.present = structuredClone(state);
  }
}
