/** A binary heap of numbered points, cheapest first. A corner can be queued again at a lower price; the stale entry is skipped when it comes up. */
export class MinHeap {
  private ids: number[] = [];
  private keys: number[] = [];
  push(id: number, key: number): void {
    let i = this.ids.length;
    this.ids.push(id);
    this.keys.push(key);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (this.keys[up] <= key) break;
      this.ids[i] = this.ids[up];
      this.keys[i] = this.keys[up];
      i = up;
    }
    this.ids[i] = id;
    this.keys[i] = key;
  }
  /** The cheapest corner, removed; -1 when the heap is empty. */
  pop(): number {
    const n = this.ids.length;
    if (n === 0) return -1;
    const top = this.ids[0];
    const id = this.ids.pop()!;
    const key = this.keys.pop()!;
    if (n > 1) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n - 1) break;
        if (c + 1 < n - 1 && this.keys[c + 1] < this.keys[c]) c++;
        if (this.keys[c] >= key) break;
        this.ids[i] = this.ids[c];
        this.keys[i] = this.keys[c];
        i = c;
      }
      this.ids[i] = id;
      this.keys[i] = key;
    }
    return top;
  }
}
