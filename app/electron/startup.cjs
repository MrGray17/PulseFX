'use strict';

// Inspect only this desktop executable's legacy registrations. Never remove
// another application's startup value or enable startup without prior opt-in.
function legacyItems(app, desktopPath) {
  const entries = app.getLoginItemSettings({ path: desktopPath }).launchItems || [];
  return entries.filter(item =>
    item.scope === 'user' &&
    item.path?.toLowerCase() === desktopPath.toLowerCase() &&
    item.args?.includes('--pulsefx-background')
  );
}

function removeLegacy(app, desktopPath) {
  for (const item of legacyItems(app, desktopPath)) {
    app.setLoginItemSettings({
      name: item.name,
      path: item.path,
      args: item.args,
      openAtLogin: false,
    });
  }
}

function migrateStartup(app, desktopPath, nativeOptions) {
  const old = legacyItems(app, desktopPath);
  if (old.some(item => item.enabled) && !app.getLoginItemSettings(nativeOptions).openAtLogin) {
    app.setLoginItemSettings({ ...nativeOptions, openAtLogin: true });
  }
  removeLegacy(app, desktopPath);
}

module.exports = { legacyItems, removeLegacy, migrateStartup };
