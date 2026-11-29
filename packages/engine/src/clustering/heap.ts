/**
 * A binary min-heap under `before`: `pop` returns the item no other item
 * comes before. With a total order the pop sequence is fully determined,
 * which the engine's determinism depends on.
 */
export class Heap<T> {
  private readonly items: T[] = [];

  constructor(private readonly before: (a: T, b: T) => boolean) {}

  get size(): number {
    return this.items.length;
  }

  push(item: T): void {
    let index = this.items.length;
    this.items.push(item);
    while (index > 0) {
      const parent = (index - 1) >> 1;
      const above = this.at(parent);
      if (!this.before(item, above)) break;
      this.items[index] = above;
      index = parent;
    }
    this.items[index] = item;
  }

  pop(): T | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.at(0);
    const last = this.at(this.items.length - 1);
    this.items.pop();
    if (this.items.length === 0) return top;
    let index = 0;
    for (;;) {
      const left = 2 * index + 1;
      if (left >= this.items.length) break;
      const right = left + 1;
      const child = right < this.items.length && this.before(this.at(right), this.at(left)) ? right : left;
      const below = this.at(child);
      if (!this.before(below, last)) break;
      this.items[index] = below;
      index = child;
    }
    this.items[index] = last;
    return top;
  }

  private at(index: number): T {
    if (index < 0 || index >= this.items.length) throw new RangeError(`Heap index ${index} out of range`);
    return this.items[index] as T;
  }
}
