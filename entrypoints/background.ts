export default defineBackground(() => {
  const openSettings = (): void => void browser.runtime.openOptionsPage();
  // Firefox still uses Manifest V2, where the toolbar button has another name.
  (browser.action ?? browser.browserAction).onClicked.addListener(openSettings);
  browser.runtime.onMessage.addListener((message: { type?: string }) => {
    if (message?.type === "open-settings") openSettings();
  });
});
