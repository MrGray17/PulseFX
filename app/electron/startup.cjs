'use strict';
// Inspect only this desktop executable's legacy registrations. Never remove
// another application's startup value or enable startup without prior opt-in.
function legacyItems(app, desktopPath) {
  const entries=app.getLoginItemSettings({path:desktopPath}).launchItems||[];
  return entries.filter(x=>x.scope==='user' && x.path?.toLowerCase()===desktopPath.toLowerCase()
    && x.args?.includes('--pulsefx-background'));
}
function removeLegacy(app,desktopPath) {
  for(const item of legacyItems(app,desktopPath))
    app.setLoginItemSettings({name:item.name,path:item.path,args:item.args,openAtLogin:false});
}
function nativeStartupEnabled(app, options) {
  const settings = app.getLoginItemSettings(options);
  // For our named native entry, Electron can report openAtLogin false while
  // launchItems shows the enabled registration. Inspect the actual owned entry
  // and its StartupApproved state; never count a different path/name/scope.
  if (Array.isArray(settings.launchItems)) return settings.launchItems.some(item =>
    item.name === options.name && item.scope === 'user' && item.enabled === true &&
    item.path?.toLowerCase() === options.path.toLowerCase());
  return settings.openAtLogin === true;
}
function migrateStartup(app,desktopPath,nativeOptions) {
  const old=legacyItems(app,desktopPath);
  if(old.some(x=>x.enabled) && !nativeStartupEnabled(app,nativeOptions))
    app.setLoginItemSettings({...nativeOptions,openAtLogin:true});
  removeLegacy(app,desktopPath);
}
module.exports={legacyItems,removeLegacy,migrateStartup,nativeStartupEnabled};
