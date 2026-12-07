/**
 * Min-heap priority queue untuk Future Event List (FEL).
 * Urut berdasarkan waktu kejadian (time) menaik; jika waktu sama, tie-break menggunakan id menaik.
 */

export interface PrioritizedEvent {
  id: number;
  time: number;
}

export class EventPriorityQueue<T extends PrioritizedEvent> {
  private heap: T[] = [];

  get size(): number {
    return this.heap.length;
  }

  isEmpty(): boolean {
    return this.heap.length === 0;
  }

  peek(): T | undefined {
    return this.heap[0];
  }

  push(item: T): void {
    this.heap.push(item);
    this.bubbleUp(this.heap.length - 1);
  }

  pop(): T | undefined {
    if (this.heap.length === 0) return undefined;
    const top = this.heap[0];
    const last = this.heap.pop()!;
    if (this.heap.length > 0) {
      this.heap[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  private isHigherPriority(a: T, b: T): boolean {
    if (a.time !== b.time) {
      return a.time < b.time;
    }
    return a.id < b.id;
  }

  private bubbleUp(index: number): void {
    const item = this.heap[index];
    while (index > 0) {
      const parentIndex = (index - 1) >> 1;
      const parent = this.heap[parentIndex];
      if (!this.isHigherPriority(item, parent)) break;
      this.heap[index] = parent;
      index = parentIndex;
    }
    this.heap[index] = item;
  }

  private sinkDown(index: number): void {
    const length = this.heap.length;
    const item = this.heap[index];
    while (true) {
      const leftIndex = (index << 1) + 1;
      const rightIndex = leftIndex + 1;
      let swapIndex = -1;

      if (leftIndex < length && this.isHigherPriority(this.heap[leftIndex], item)) {
        swapIndex = leftIndex;
      }
      if (
        rightIndex < length &&
        this.isHigherPriority(this.heap[rightIndex], swapIndex === -1 ? item : this.heap[swapIndex])
      ) {
        swapIndex = rightIndex;
      }
      if (swapIndex === -1) break;

      this.heap[index] = this.heap[swapIndex];
      index = swapIndex;
    }
    this.heap[index] = item;
  }
}
