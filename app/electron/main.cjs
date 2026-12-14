const { app, BrowserWindow, ipcMain, dialog, globalShortcut, Menu, Tray, shell } = require('electron');
const { BackgroundClient } = require('./backgroundClient.cjs');
const { mergeEngineSettings } = require('./engineSettings.cjs');
const {legacyItems,removeLegacy,migrateStartup,nativeStartupEnabled}=require('./startup.cjs');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const autoeq = require('./autoeq.cjs');
const mediaLaunch = require('./mediaLaunch.cjs');
const radio = require('./radio.cjs');
const { validateNativeCommand } = require('./nativeCommandPolicy.cjs');

if ((!app.isPackaged || process.argv.includes('--pulsefx-validation')) && process.env.PULSEFX_DESKTOP_STATE_DIR) {
  const directory = path.resolve(process.env.PULSEFX_DESKTOP_STATE_DIR);
  fs.mkdirSync(directory, {recursive:true});
  app.setPath('userData', directory);
}

const audioExtensions = new Set(['.mp3', '.wav', '.flac', '.m4a', '.aac', '.ogg', '.opus', '.webm']);
const defaultShortcuts = {
  toggleProcessing: 'CommandOrControl+Alt+B',
  toggleSurround: 'CommandOrControl+Alt+3',
  showEqualizer: 'CommandOrControl+Alt+E',
  showPlayer: 'CommandOrControl+Alt+P',
};
const quickState = { enabled: true, surround: false };

let mainWindow = null;
let tray = null;
let backgroundClient = null;
let stoppingEngine = false;
let appQuitting = false;
const pendingQuickActions = [];

// Opt-in startup keeps the explicitly selected virtual endpoint when the
// portable build is relaunched at Windows login.
const externalArg=process.argv.find(arg=>arg.startsWith('--pulsefx-external-source='));
if (externalArg) process.env.PULSEFX_EXTERNAL_SOURCE=externalArg.slice('--pulsefx-external-source='.length);
function loginOptions() {
  const args=['--supervise'];
  if(process.env.PULSEFX_EXTERNAL_SOURCE) args.push('--external-source='+process.env.PULSEFX_EXTERNAL_SOURCE);
  return {path:findHostExecutable(),args,name:'PulseFXAudioEngine'};
}
function loginState() {
  if(process.platform!=='win32'||!app.isPackaged) return {available:false,enabled:false};
  return {available:true,enabled:nativeStartupEnabled(app,loginOptions()) || legacyItems(app,process.execPath).some(x=>x.enabled)};
}
ipcMain.handle('pulsefx:login:get',()=>loginState());
ipcMain.handle('pulsefx:login:set',(_event,enabled)=>{
  if(typeof enabled!=='boolean'||!loginState().available) throw new Error('Windows startup unavailable');
  app.setLoginItemSettings({...loginOptions(),openAtLogin:enabled});
  removeLegacy(app,process.execPath);
  const state=loginState();
  if(state.enabled!==enabled) throw new Error('Windows did not confirm the startup change');
  return state;
});

function settingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadSettings() {
  try {
    const raw = fs.readFileSync(settingsPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function normalizeShortcuts(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const result = {};
  for (const [action, fallback] of Object.entries(defaultShortcuts)) {
    const candidate = typeof source[action] === 'string' ? source[action].trim() : '';
    result[action] = candidate.length > 0 && candidate.length <= 120 ? candidate : fallback;
  }
  return result;
}

function saveSettings(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('settings must be an object');
  }
  const {engineRestored,engineUnavailable,engineCommands,...userSettings}=value;
  const persisted = { ...userSettings, shortcuts: normalizeShortcuts(value.shortcuts) };
  const file = settingsPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(persisted, null, 2), 'utf8');
  fs.renameSync(temporary, file);
  registerShortcuts(persisted.shortcuts);
  return true;
}

function findHostExecutable() {
  if (process.env.PULSEFX_AUDIO_HOST) return process.env.PULSEFX_AUDIO_HOST;
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'native', 'pulsefx_audio_host.exe');
  }

  const candidates = [
    path.resolve(__dirname, '../../build/Debug/pulsefx_audio_host.exe'),
    path.resolve(__dirname, '../../build/Release/pulsefx_audio_host.exe'),
    path.resolve(__dirname, '../../../build/Debug/pulsefx_audio_host.exe'),
    path.resolve(__dirname, '../../../build/Release/pulsefx_audio_host.exe'),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0];
}

function broadcast(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
}

function rendererCanReceiveQuickActions() {
  return Boolean(
    mainWindow && !mainWindow.isDestroyed() &&
    mainWindow.webContents && !mainWindow.webContents.isDestroyed() &&
    !mainWindow.webContents.isLoadingMainFrame()
  );
}

function flushQuickActions() {
  if (!rendererCanReceiveQuickActions()) return;
  while (pendingQuickActions.length) {
    mainWindow.webContents.send('pulsefx:quick-action', pendingQuickActions.shift());
  }
}

function dispatchQuickAction(message) {
  if (!message || typeof message !== 'object') return;
  if (rendererCanReceiveQuickActions()) {
    mainWindow.webContents.send('pulsefx:quick-action', message);
    return;
  }
  pendingQuickActions.push(message);
}

function showWindow(tab) {
  if (!mainWindow || mainWindow.isDestroyed()) createWindow();
  if (tab) dispatchQuickAction({ action: 'tab', tab });
  mainWindow.show();
  mainWindow.restore();
  mainWindow.focus();
}

function forwardMediaLaunch(action) {
  if (!action?.files?.length) return false;
  showWindow('player');
  dispatchQuickAction(action);
  return true;
}

function updateQuickState(name, args) {
  if (name === 'enabled' && args.length === 1) quickState.enabled = String(args[0]) === 'true' || args[0] === true || args[0] === 1;
  if (name === 'surround' && args.length === 1) quickState.surround = Number(args[0]) > 0.001;
  refreshTrayMenu();
}

function client() {
  if (!backgroundClient) backgroundClient=new BackgroundClient(findHostExecutable());
  return backgroundClient;
}
async function startHost() {
  const status=await commandNative('status');
  broadcast('pulsefx:event',status);
  broadcast('pulsefx:host-state',{running:true,error:''});
}
async function commandNative(name,args=[]) {
  validateNativeCommand(name,args);
  if(appQuitting||stoppingEngine)throw new Error('PulseFX controller is closing');
  const result=await client().command(name,args);
  updateQuickState(name,args);
  if(name==='status') {
    quickState.enabled=result.controls?.enabled??quickState.enabled;
    quickState.surround=(result.controls?.surround??0)>0.001;
    refreshTrayMenu();
  }
  return result;
}
async function stopBackgroundEngine() {
  if(stoppingEngine||appQuitting)return;
  const result=await dialog.showMessageBox(mainWindow??undefined,{
    type:'warning',buttons:['Cancel','Stop engine and close'],defaultId:0,cancelId:0,
    message:'Stop system-wide audio processing?',
    detail:'First choose your physical playback device for all Windows default audio roles. To keep sound flowing, use the normal audio processing toggle instead.'
  });
  if(result.response!==1)return;
  stoppingEngine=true;
  try {
    await client().command('quit');
    app.quit();
  }catch(error){
    stoppingEngine=false;
    await dialog.showMessageBox(mainWindow??undefined,{type:'error',message:'Engine was not stopped',detail:error.message});
  }
}

function quickToggleProcessing() {
  commandNative('enabled', [!quickState.enabled]).catch((error) => broadcast('pulsefx:host-state', { running: false, error: error.message }));
}

function quickToggleSurround() {
  const enabled = !quickState.surround;
  const action = { action: 'effect', id: 'surround', enabled };
  if (mainWindow && !mainWindow.isDestroyed()) {
    dispatchQuickAction(action);
  } else {
    pendingQuickActions.push(action);
    commandNative('surround', [enabled ? 0.48 : 0]).catch((error) => broadcast('pulsefx:host-state', { running: false, error: error.message }));
  }
}

function registerShortcuts(value) {
  if (!app.isReady()) return;
  globalShortcut.unregisterAll();
  const shortcuts = normalizeShortcuts(value);
  const actions = {
    toggleProcessing: quickToggleProcessing,
    toggleSurround: quickToggleSurround,
    showEqualizer: () => showWindow('equalizer'),
    showPlayer: () => showWindow('player'),
  };
  for (const [action, accelerator] of Object.entries(shortcuts)) {
    try {
      globalShortcut.register(accelerator, actions[action]);
    } catch {
      // Invalid/OS-reserved accelerators fail closed. Settings UI can replace it.
    }
  }
}

function trayTemplate() {
  return [
    { label: 'Open PulseFX', click: () => showWindow() },
    { type: 'separator' },
    { label: 'Audio Processing', type: 'checkbox', checked: quickState.enabled, click: quickToggleProcessing },
    { label: '3D Surround', type: 'checkbox', checked: quickState.surround, click: quickToggleSurround },
    {
      label: 'Equalizer Presets', submenu: ['Flat','Pop','Loud','Classical','Party','Reggae','Movie','Hip-hop','Jazz','Deep','Dubstep','Trap']
        .map((preset) => ({
          label: preset,
          click: () => {
            showWindow('equalizer');
            dispatchQuickAction({ action: 'preset', preset });
          },
        })),
    },
    { type: 'separator' },
    { label: 'Apps Volume Controller', click: () => showWindow('apps') },
    { label: 'Audio Player', click: () => showWindow('player') },
    { label: 'Internet Radio', click: () => showWindow('radio') },
    { type: 'separator' },
    { label: 'Close interface (keep audio running)', click: () => app.quit() },
    { label: 'Stop background engine and close', click: () => stopBackgroundEngine() },
  ];
}

function refreshTrayMenu() {
  if (tray) tray.setContextMenu(Menu.buildFromTemplate(trayTemplate()));
}

async function createTray() {
  if (tray) return;
  const icon = await app.getFileIcon(process.execPath, { size: 'small' });
  tray = new Tray(icon);
  tray.setToolTip('PulseFX');
  tray.on('double-click', () => showWindow());
  refreshTrayMenu();
}

function createWindow(startHidden = false) {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 1000,
    minHeight: 700,
    show: false,
    backgroundColor: '#08090d',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged,
    },
  });

  const createdWindow = mainWindow;
  createdWindow.webContents.once('did-finish-load', () => {
    if (mainWindow === createdWindow) flushQuickActions();
  });
  if (!startHidden) createdWindow.once('ready-to-show', () => createdWindow.show());
  if (process.argv.includes('--dev')) {
    createdWindow.loadURL('http://127.0.0.1:5173');
  } else {
    createdWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
  createdWindow.on('closed', () => {
    if (mainWindow === createdWindow) mainWindow = null;
    if (!appQuitting) app.quit();
  });
}

ipcMain.handle('pulsefx:command', (_event, request) => {
  if (!request || typeof request.name !== 'string') throw new Error('invalid command request');
  if(request.name==='quit'||request.name==='daemon_state')throw new Error('Internal engine command');
  return commandNative(request.name, request.args || []);
});
ipcMain.handle('pulsefx:settings:load', async () => {
  const saved=loadSettings();
  const settings={...saved,shortcuts:normalizeShortcuts(saved.shortcuts)};
  try {
    const journal=await client().command('daemon_state');
    const status=await client().command('status');
    return mergeEngineSettings(settings,journal.commands,status);
  }catch(error){
    broadcast('pulsefx:host-state',{running:false,error:error.message});
    // Do not overwrite a potentially running engine if its state cannot be read.
    return {...settings,engineUnavailable:true};
  }
});
ipcMain.handle('pulsefx:engine:stop',()=>stopBackgroundEngine());
ipcMain.handle('pulsefx:settings:save', (_event, value) => saveSettings(value));
ipcMain.handle('pulsefx:autoeq:list', async () => ({
  revision: autoeq.REVISION,
  models: await autoeq.loadIndex(app.getPath('userData')),
}));
ipcMain.handle('pulsefx:autoeq:apply', async (_event, modelPath) => {
  if (typeof modelPath !== 'string' || modelPath.length === 0 || modelPath.length > 1024) {
    throw new Error('invalid AutoEq model path');
  }
  const profile = await autoeq.loadProfile(app.getPath('userData'), modelPath);
  await commandNative('headphone_profile_named', [profile.model.path,profile.model.name,autoeq.REVISION,...autoeq.nativeArgs(profile)]);
  return {
    ok: true,
    revision: autoeq.REVISION,
    model: profile.model,
    preampDb: profile.preampDb,
    filters: profile.filters.length,
  };
});
ipcMain.handle('pulsefx:media:open', async () => {
  const result = await dialog.showOpenDialog(mainWindow ?? undefined, {
    title: 'Add audio to PulseFX',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Audio', extensions: ['mp3','wav','flac','m4a','aac','ogg','opus','webm'] },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  if (result.canceled) return [];
  return result.filePaths
    .filter((file) => audioExtensions.has(path.extname(file).toLowerCase()))
    .slice(0, 500)
    .map((file) => ({
      id: file,
      name: path.basename(file, path.extname(file)),
      fileUrl: pathToFileURL(file).href,
    }));
});
ipcMain.handle('pulsefx:radio:search', async (_event, query) => {
  if (typeof query !== 'string' || query.length > 100) throw new Error('invalid radio search');
  return radio.searchStations(query);
});
ipcMain.handle('pulsefx:radio:browse', async (_event, request) => {
  if (!request || typeof request !== 'object' || Array.isArray(request)) throw new Error('invalid radio browse request');
  const mode = request.mode;
  if (!['popular', 'local', 'country'].includes(mode)) throw new Error('invalid radio browse mode');
  let countryCode = typeof request.countryCode === 'string' ? request.countryCode : '';
  if (mode === 'local') countryCode = app.getLocaleCountryCode();
  return radio.browseStations(mode, countryCode);
});
ipcMain.handle('pulsefx:radio:countries', async () => radio.listCountryCodes());
ipcMain.handle('pulsefx:system:country-code', () => app.getLocaleCountryCode());
ipcMain.handle('pulsefx:system:default-apps', async () => {
  try {
    await shell.openExternal('ms-settings:defaultapps');
    return true;
  } catch {
    return false;
  }
});
ipcMain.handle('pulsefx:system:sound-settings',()=>shell.openExternal('ms-settings:sound'));
ipcMain.handle('pulsefx:radio:click', async (_event, stationuuid) => radio.recordClick(stationuuid));

const initialMediaAction = mediaLaunch.openFilesAction(process.argv, process.cwd());
const initialMediaFiles = initialMediaAction?.files?.map((file) => file.id) ?? [];
const gotSingleInstanceLock = app.requestSingleInstanceLock({ mediaFiles: initialMediaFiles });

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv, workingDirectory, additionalData) => {
    const forwardedFiles = Array.isArray(additionalData?.mediaFiles) ? additionalData.mediaFiles : [];
    const action = mediaLaunch.openFilesAction(
      forwardedFiles.length > 0 ? forwardedFiles : argv,
      workingDirectory || process.cwd(),
    );
    if (!forwardMediaLaunch(action)) showWindow();
  });

  app.whenReady().then(async () => {
    if(process.platform==='win32' && app.isPackaged) migrateStartup(app,process.execPath,loginOptions());
    const background=process.argv.includes('--pulsefx-background')&&!initialMediaAction;
    try { await createTray(); } catch { /* No tray: show the controller. */ }
    createWindow(background&&Boolean(tray));
    if (initialMediaAction) forwardMediaLaunch(initialMediaAction);
    registerShortcuts(loadSettings().shortcuts);
    try { await startHost(); } catch (error) {
      broadcast('pulsefx:host-state', { running: false, error: error.message });
    }
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });

  app.on('window-all-closed', () => {
    // The independent engine survives a complete Electron exit.
    app.quit();
  });

  app.on('before-quit', () => {
    appQuitting = true;
    globalShortcut.unregisterAll();
    backgroundClient?.close();
    tray?.destroy();
    tray = null;
  });
}
