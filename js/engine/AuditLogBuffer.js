/**
 * Fixed-Size Circular Array (Ring Buffer) for live telemetry audit logs.
 * Capacity defaults to 50 entries, overwriting the oldest entry when full.
 */

export class AuditLogBuffer {
  /**
   * @param {number} capacity
   */
  constructor(capacity = 50) {
    this.capacity = capacity;
    this.buffer = new Array(capacity).fill(null);
    this.head = 0;  // Points to the oldest item
    this.tail = 0;  // Points to the next write slot
    this.count = 0; // Current number of stored items
  }

  /**
   * Appends a new log entry into the ring buffer. O(1)
   * @param {{ level?: string, event: string, message: string, timestamp?: number }} entry
   */
  push(entry) {
    const record = {
      id: `LOG-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      level: entry.level || 'INFO',
      event: entry.event || 'SYSTEM',
      message: entry.message,
      timestamp: entry.timestamp || Date.now()
    };

    this.buffer[this.tail] = record;
    this.tail = (this.tail + 1) % this.capacity;

    if (this.count === this.capacity) {
      // Buffer is full; advance head to overwrite oldest entry
      this.head = (this.head + 1) % this.capacity;
    } else {
      this.count++;
    }

    return record;
  }

  /**
   * Returns entries in reverse chronological order (newest first)
   * without mutating the ring buffer.
   */
  getLatest(limit = this.capacity) {
    const result = [];
    const max = Math.min(limit, this.count);

    for (let i = 0; i < max; i++) {
      // Step backwards from (tail - 1)
      const idx = (this.tail - 1 - i + this.capacity) % this.capacity;
      if (this.buffer[idx] !== null) {
        result.push(this.buffer[idx]);
      }
    }

    return result;
  }

  /**
   * Returns entries in chronological order (oldest first) for serialization.
   */
  toArray() {
    const result = [];
    for (let i = 0; i < this.count; i++) {
      const idx = (this.head + i) % this.capacity;
      if (this.buffer[idx] !== null) {
        result.push(this.buffer[idx]);
      }
    }
    return result;
  }

  /**
   * Restores ring buffer state from a serialized chronological array.
   */
  loadFromArray(entries) {
    this.clear();
    if (!Array.isArray(entries)) return;
    for (const entry of entries) {
      this.push(entry);
    }
  }

  /**
   * Resets all pointers and clears the buffer.
   */
  clear() {
    this.buffer.fill(null);
    this.head = 0;
    this.tail = 0;
    this.count = 0;
  }
}
