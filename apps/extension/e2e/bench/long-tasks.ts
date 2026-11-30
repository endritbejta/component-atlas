/** A `longtask` entry: a main-thread task over 50 ms. */
export interface LongTask {
  startTime: number;
  duration: number;
}

/** The part of a `long-animation-frame` entry that names who ran: its scripts. */
export interface AnimationFrame {
  startTime: number;
  duration: number;
  scripts: readonly { sourceURL: string; startTime: number; duration: number }[];
}

export type TaskOwner = 'scan' | 'page';

export interface AttributedTask extends LongTask {
  owner: TaskOwner;
}

export interface Attribution {
  tasks: AttributedTask[];
  /** The longest task the scan is held responsible for; 0 when there is none. */
  scanLongestMs: number;
  /** The longest task the page's own scripts account for. */
  pageLongestMs: number;
}

/** The scan's code runs in the extension's isolated world; its scripts come from here. */
const EXTENSION_ORIGIN = 'chrome-extension://';

/**
 * Splits the long tasks of a scan's time window between the scan and the
 * page. A task is the page's only when Long Animation Frame entries name the
 * page's own scripts (any URL but the extension's) for at least half of its
 * time: a page's timer or handler that happened to run during the scan.
 * Everything else is the scan's, including tasks no script is named for,
 * because LoAF does not report isolated-world scripts reliably. The rule
 * errs toward blaming the extension.
 */
export function attributeLongTasks(
  longTasks: readonly LongTask[],
  frames: readonly AnimationFrame[],
  window: { start: number; end: number },
): Attribution {
  const tasks = longTasks
    .filter((task) => task.startTime < window.end && task.startTime + task.duration > window.start)
    .map((task): AttributedTask => ({ ...task, owner: ownerOf(task, frames) }));
  const longest = (owner: TaskOwner) =>
    Math.max(0, ...tasks.filter((task) => task.owner === owner).map((task) => task.duration));
  return { tasks, scanLongestMs: longest('scan'), pageLongestMs: longest('page') };
}

function ownerOf(task: LongTask, frames: readonly AnimationFrame[]): TaskOwner {
  const end = task.startTime + task.duration;
  let pageScriptMs = 0;
  for (const frame of frames) {
    for (const script of frame.scripts) {
      if (script.sourceURL.startsWith(EXTENSION_ORIGIN)) continue;
      const overlap =
        Math.min(end, script.startTime + script.duration) - Math.max(task.startTime, script.startTime);
      if (overlap > 0) pageScriptMs += overlap;
    }
  }
  return pageScriptMs >= task.duration / 2 ? 'page' : 'scan';
}
