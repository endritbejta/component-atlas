// The MV3 service worker is ephemeral, so it holds no state.
//
// The panel is opened from action.onClicked rather than with
// setPanelBehavior({ openPanelOnActionClick: true }): that behaviour opens the
// panel but does NOT grant activeTab, so the panel could never inject into the
// page. A click delivered to onClicked does grant it. See docs/spikes/active-tab.md.
export default defineBackground(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch((error: unknown) => {
    console.error('[component-atlas] setPanelBehavior failed', error);
  });

  chrome.action.onClicked.addListener((tab) => {
    // Must be called synchronously in the click handler, while the user gesture is live.
    chrome.sidePanel.open({ windowId: tab.windowId }).catch((error: unknown) => {
      console.error('[component-atlas] sidePanel.open failed', error);
    });
  });
});
