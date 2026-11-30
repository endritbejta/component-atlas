import { describe, expect, it } from 'vitest';
import { attributeLongTasks, type AnimationFrame } from './long-tasks';

const window = { start: 1000, end: 3000 };
const frame = (scripts: AnimationFrame['scripts']): AnimationFrame => ({
  startTime: 0,
  duration: 0,
  scripts,
});

describe('attributeLongTasks', () => {
  it('blames the scan for tasks in its window that no page script accounts for', () => {
    const result = attributeLongTasks([{ startTime: 1200, duration: 80 }], [], window);

    expect(result).toEqual({
      tasks: [{ startTime: 1200, duration: 80, owner: 'scan' }],
      scanLongestMs: 80,
      pageLongestMs: 0,
    });
  });

  it('leaves tasks outside the window out, and gives the page tasks its own scripts filled', () => {
    const result = attributeLongTasks(
      [
        { startTime: 100, duration: 300 }, // before the scan
        { startTime: 1500, duration: 120 },
        { startTime: 2000, duration: 60 },
      ],
      [
        frame([{ sourceURL: 'https://shop.test/app.js', startTime: 1500, duration: 100 }]),
        frame([
          { sourceURL: 'chrome-extension://abc/content-scripts/page.js', startTime: 2000, duration: 60 },
        ]),
      ],
      window,
    );

    expect(result.tasks.map((task) => task.owner)).toEqual(['page', 'scan']);
    expect(result).toMatchObject({ scanLongestMs: 60, pageLongestMs: 120 });
  });

  it('counts only the part of a page script that falls inside the task', () => {
    const { tasks } = attributeLongTasks(
      [{ startTime: 1500, duration: 100 }],
      [frame([{ sourceURL: 'https://shop.test/app.js', startTime: 1400, duration: 140 }])], // 40 ms inside
      window,
    );

    expect(tasks[0]?.owner).toBe('scan');
  });

  it('counts a task straddling the start of the window', () => {
    expect(attributeLongTasks([{ startTime: 980, duration: 70 }], [], window).scanLongestMs).toBe(70);
  });
});
