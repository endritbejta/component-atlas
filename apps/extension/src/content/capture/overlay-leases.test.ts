import { describe, expect, it, vi } from 'vitest';
import { OverlayLeases } from './overlay-leases';

/** An overlay that counts suspensions, as the real one does. */
function fakeOverlay() {
  let suspended = 0;
  return {
    get suspended() {
      return suspended;
    },
    suspend: () => {
      const wasShowing = suspended === 0;
      suspended++;
      let resumed = false;
      return {
        wasShowing,
        resume: () => {
          if (!resumed) suspended--;
          resumed = true;
        },
      };
    },
  };
}

describe('OverlayLeases', () => {
  it('hides the overlay until every lease is released', () => {
    vi.useFakeTimers();
    const overlay = fakeOverlay();
    const leases = new OverlayLeases(overlay, 3000);
    const first = leases.acquire();
    const second = leases.acquire();
    expect([first.wasShowing, second.wasShowing]).toEqual([true, false]);
    leases.release(first.lease);
    expect(overlay.suspended).toBe(1);
    leases.release(second.lease);
    leases.release(second.lease); // twice: ignored
    leases.release('unknown');
    expect(overlay.suspended).toBe(0);
    vi.useRealTimers();
  });

  it('shows the overlay again on its own when a lease expires', () => {
    vi.useFakeTimers();
    const overlay = fakeOverlay();
    const leases = new OverlayLeases(overlay, 3000);
    const { lease } = leases.acquire();
    vi.advanceTimersByTime(2999);
    expect(overlay.suspended).toBe(1);
    vi.advanceTimersByTime(1);
    expect(overlay.suspended).toBe(0);
    leases.release(lease); // late: ignored
    expect(overlay.suspended).toBe(0);
    vi.useRealTimers();
  });
});
