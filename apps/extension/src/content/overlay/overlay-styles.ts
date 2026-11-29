import { BADGE_HEIGHT_PX, OVERLAY_Z_INDEX, PULSE_DURATION_MS } from '../../config';

/**
 * Inline styles for the overlay host itself. Set as `!important` inline
 * declarations, which beat every author rule, so no page stylesheet can
 * resize, hide or offset the host. It occupies no space and takes no clicks.
 */
export const HOST_STYLE: Record<string, string> = {
  all: 'initial',
  display: 'block',
  position: 'absolute',
  left: '0',
  top: '0',
  width: '0',
  height: '0',
  overflow: 'visible',
  margin: '0',
  padding: '0',
  border: '0',
  'pointer-events': 'none',
  'z-index': String(OVERLAY_Z_INDEX),
};

/**
 * Styles inside the closed shadow root. Adopted as a constructed stylesheet:
 * CSSOM is not subject to the page's `style-src` CSP, unlike a <style> element.
 * Each box carries its colour as `--c`.
 */
export const OVERLAY_CSS = `
.layer { position: absolute; left: 0; top: 0; width: 0; height: 0; }
.layer[data-kind="viewport"] { position: fixed; }

.box {
  position: absolute; left: 0; top: 0;
  box-sizing: border-box;
  border: 2px solid var(--c);
  border-radius: 2px;
}
.box[hidden] { display: none; }
.box[data-layer="xray"] { z-index: 1; border-width: 1px; background: color-mix(in srgb, var(--c) 7%, transparent); }
.box[data-layer="focus"] { z-index: 2; background: color-mix(in srgb, var(--c) 10%, transparent); }
.box[data-layer="hover"] { z-index: 3; border-style: dashed; background: color-mix(in srgb, var(--c) 14%, transparent); }
.box[data-layer="pulse"] {
  z-index: 4;
  border-width: 3px;
  animation: pulse ${PULSE_DURATION_MS / 3}ms ease-out 3;
}

.badge {
  position: absolute; left: -2px; bottom: 100%;
  height: ${BADGE_HEIGHT_PX}px; padding: 0 4px;
  font: 600 10px/${BADGE_HEIGHT_PX}px ui-monospace, SFMono-Regular, Menlo, monospace;
  color: #fff; background: var(--c);
  text-shadow: 0 0 2px rgb(0 0 0 / 0.6);
  border-radius: 2px 2px 0 0;
  white-space: nowrap;
}
.badge[data-inside] { bottom: auto; top: 0; left: 0; border-radius: 0 0 2px 0; }

@keyframes pulse {
  from { box-shadow: 0 0 0 0 color-mix(in srgb, var(--c) 75%, transparent); }
  to { box-shadow: 0 0 0 14px transparent; }
}
@media (prefers-reduced-motion: reduce) {
  .box[data-layer="pulse"] { animation: none; }
}
`;
