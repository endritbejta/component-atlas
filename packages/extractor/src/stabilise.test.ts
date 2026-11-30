import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { PopulationTracker, elementDelta } from './stabilise';

describe('PopulationTracker', () => {
  it('counts the page growing or shrinking past what it has been as a change', () => {
    const tracker = new PopulationTracker(0);

    tracker.change(5, 100); // a section loads in
    expect(tracker.lastChange).toBe(100);
    tracker.change(-8, 200); // a skeleton goes away
    expect(tracker.lastChange).toBe(200);
  });

  it('ignores churn within the range: a ticker swapping one element for another', () => {
    const tracker = new PopulationTracker(0);
    tracker.change(1, 50);

    for (let at = 100; at < 5000; at += 75) {
      tracker.change(-1, at);
      tracker.change(1, at + 1);
    }

    expect(tracker.lastChange).toBe(50);
  });

  it('ignores a batch that adds as many elements as it removes', () => {
    const tracker = new PopulationTracker(0);

    tracker.change(0, 300);

    expect(tracker.lastChange).toBe(0);
  });
});

describe('elementDelta', () => {
  it('counts added and removed elements with their whole subtrees, and no text nodes', async () => {
    const window = new Window();
    const { document } = window;
    const deltas: number[] = [];
    const observer = new window.MutationObserver((records) => {
      deltas.push(elementDelta(records as unknown as MutationRecord[]));
    });
    observer.observe(document.body, { subtree: true, childList: true });

    const card = document.createElement('article');
    card.innerHTML = '<h3>Title</h3><p>Body <b>bold</b></p>';
    document.body.append(card, 'loose text');
    await window.happyDOM.waitUntilComplete();
    card.remove();
    await window.happyDOM.waitUntilComplete();
    observer.disconnect();
    await window.happyDOM.close();

    expect(deltas).toEqual([4, -4]);
  });
});
