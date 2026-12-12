/**
 * Custom Binary Max-Heap Priority Queue for AegisResponse.
 * Orders EmergencyRequest objects by Dynamic Urgency Score (0-100),
 * breaking ties by earliest timestamp (FIFO for equal urgency).
 *
 * Strictly avoids Array.prototype.sort().
 */

export class PriorityQueue {
  constructor() {
    /** @type {Array<import('./Structures.js').EmergencyRequest>} */
    this.heap = [];
  }

  /**
   * Returns the number of requests currently in the heap.
   */
  size() {
    return this.heap.length;
  }

  /**
   * Returns true if the heap is empty.
   */
  isEmpty() {
    return this.heap.length === 0;
  }

  /**
   * Compares two EmergencyRequest nodes.
   * Returns true if node `a` has strictly higher priority than node `b`.
   */
  _hasHigherPriority(a, b) {
    if (a.dynamicScore !== b.dynamicScore) {
      return a.dynamicScore > b.dynamicScore;
    }
    // Tie-breaker: older request (smaller timestamp) wins
    return a.timestamp < b.timestamp;
  }

  /**
   * Swaps two elements in the internal heap array.
   */
  _swap(i, j) {
    const temp = this.heap[i];
    this.heap[i] = this.heap[j];
    this.heap[j] = temp;
  }

  /**
   * Inserts a new EmergencyRequest into the Max-Heap. O(log n)
   */
  enqueue(request) {
    if (!request) return;
    request.recalculateScore?.();
    this.heap.push(request);
    this.bubbleUp(this.heap.length - 1);
  }

  /**
   * Removes and returns the highest-priority EmergencyRequest (root). O(log n)
   */
  dequeue() {
    if (this.heap.length === 0) return null;
    if (this.heap.length === 1) return this.heap.pop();

    const root = this.heap[0];
    this.heap[0] = this.heap.pop();
    this.sinkDown(0);
    return root;
  }

  /**
   * Returns the highest-priority EmergencyRequest without removing it. O(1)
   */
  peek() {
    return this.heap.length > 0 ? this.heap[0] : null;
  }

  /**
   * Removes a specific request by ID while preserving the Max-Heap invariant. O(n)
   */
  removeById(id) {
    const index = this.heap.findIndex((item) => item.id === id);
    if (index === -1) return null;

    const target = this.heap[index];
    const lastIndex = this.heap.length - 1;

    if (index === lastIndex) {
      return this.heap.pop();
    }

    this.heap[index] = this.heap.pop();
    // Restore heap property by trying both directions
    const parentIndex = Math.floor((index - 1) / 2);
    if (index > 0 && this._hasHigherPriority(this.heap[index], this.heap[parentIndex])) {
      this.bubbleUp(index);
    } else {
      this.sinkDown(index);
    }

    return target;
  }

  /**
   * Moves the node at `index` up until the Max-Heap property is satisfied. O(log n)
   */
  bubbleUp(index) {
    let current = index;
    while (current > 0) {
      const parent = Math.floor((current - 1) / 2);
      if (this._hasHigherPriority(this.heap[current], this.heap[parent])) {
        this._swap(current, parent);
        current = parent;
      } else {
        break;
      }
    }
  }

  /**
   * Moves the node at `index` down until the Max-Heap property is satisfied. O(log n)
   */
  sinkDown(index) {
    const length = this.heap.length;
    let current = index;

    while (true) {
      const left = 2 * current + 1;
      const right = 2 * current + 2;
      let largest = current;

      if (left < length && this._hasHigherPriority(this.heap[left], this.heap[largest])) {
        largest = left;
      }
      if (right < length && this._hasHigherPriority(this.heap[right], this.heap[largest])) {
        largest = right;
      }

      if (largest !== current) {
        this._swap(current, largest);
        current = largest;
      } else {
        break;
      }
    }
  }

  /**
   * Recalculates dynamic scores for all pending requests (wait-time aging)
   * and rebuilds the Max-Heap in O(n) using bottom-up Floyd's heapify.
   */
  updatePriorities(now = Date.now()) {
    for (let i = 0; i < this.heap.length; i++) {
      this.heap[i].recalculateScore(now);
    }

    // Bottom-up heapify from the last non-leaf node down to root
    for (let i = Math.floor(this.heap.length / 2) - 1; i >= 0; i--) {
      this.sinkDown(i);
    }
  }

  /**
   * Returns a shallow copy of the raw internal heap array (for the Heap Visualizer).
   */
  getHeapArray() {
    return this.heap.slice();
  }

  /**
   * Returns all items in strict Max-Heap priority order using heap extraction
   * on a cloned PriorityQueue (never mutates the live heap, never uses Array.sort).
   */
  getOrderedItems() {
    const clone = new PriorityQueue();
    clone.heap = this.heap.slice();
    const ordered = [];
    while (!clone.isEmpty()) {
      ordered.push(clone.dequeue());
    }
    return ordered;
  }

  /**
   * Replaces heap contents from serialized JSON array and heapifies.
   */
  loadFromArray(items) {
    this.heap = Array.isArray(items) ? items.slice() : [];
    this.updatePriorities();
  }
}
