import { describe, expect, it } from 'vitest';
import { historyOf, undoable } from './undoable';

type Action = { readonly type: 'add'; readonly by: number } | { readonly type: 'noop' };
const counter = (state: number, action: Action): number =>
  action.type === 'add' ? state + action.by : state;

describe('undoable', () => {
  const reduce = undoable(counter, 3);
  const add = (by: number) => ({ type: 'do', action: { type: 'add', by } }) as const;

  it('undoes and redoes steps in order', () => {
    let history = [add(1), add(2)].reduce(reduce, historyOf(0));
    expect(history.present).toBe(3);
    history = reduce(history, { type: 'undo' });
    expect(history.present).toBe(1);
    history = reduce(history, { type: 'redo' });
    expect(history.present).toBe(3);
  });

  it('drops the redo stack on a new step', () => {
    let history = [add(1), add(2), { type: 'undo' } as const, add(10)].reduce(reduce, historyOf(0));
    expect(history.present).toBe(11);
    history = reduce(history, { type: 'redo' });
    expect(history.present).toBe(11);
  });

  it('keeps no history for an action the reducer ignores', () => {
    const start = historyOf(5);
    expect(reduce(start, { type: 'do', action: { type: 'noop' } })).toBe(start);
    expect(reduce(start, { type: 'undo' })).toBe(start);
  });

  it('keeps at most the limit of steps', () => {
    const history = [add(1), add(1), add(1), add(1), add(1)].reduce(reduce, historyOf(0));
    expect(history.past).toEqual([2, 3, 4]);
  });

  it('starts over on reset', () => {
    const history = reduce([add(1)].reduce(reduce, historyOf(0)), { type: 'reset', present: 9 });
    expect(history).toEqual({ past: [], present: 9, future: [] });
  });
});
