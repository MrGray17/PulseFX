const { app, BrowserWindow, ipcMain, dialog, globalShortcut, Menu, Tray, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { pathToFileURL } = require('node:url');
const autoeq = require('./autoeq.cjs');
const mediaLaunch = require('./mediaLaunch.cjs');
const radio = require('./radio.cjs');
const { validateNativeCommand } = require('./nativeCommandPolicy.cjs');
const { HostControlJournal } = require('./hostControlJournal.cjs');
const hostControls = new HostControlJournal();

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
let hostProcess = null;
let hostReadline = null;
let hostStartup = null;
let hostReady = null;
let hostGeneration = 0;
let restarting = null;
let appQuitting = false;
const pending = [];
const pendingQuickActions = [];

// Opt-in startup keeps the explicitly selected virtual endpoint when the
// portable build is relaunched at Windows login.
const externalArg=process.argv.find(arg=>arg.startsWith('--pulsefx-external-source='));
if (externalArg) process.env.PULSEFX_EXTERNAL_SOURCE=externalArg.slice('--pulsefx-external-source='.length);
function loginOptions() {
  const args=['--pulsefx-background'];
  if(process.env.PULSEFX_EXTERNAL_SOURCE) args.push('--pulsefx-external-source='+process.env.PULSEFX_EXTERNAL_SOURCE);
  return {path:process.execPath,args};
}
function loginState() {
  if(process.platform!=='win32'||!app.isPackaged) return {available:false,enabled:false};
  return {available:true,enabled:app.getLoginItemSettings(loginOptions()).openAtLogin===true};
}
ipcMain.handle('pulsefx:login:get',()=>loginState());
ipcMain.handle('pulsefx:login:set',(_event,enabled)=>{
  if(typeof enabled!=='boolean'||!loginState().available) throw new Error('Windows startup unavailable');
  app.setLoginItemSettings({...loginOptions(),openAtLogin:enabled});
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
  const persisted = { ...value, shortcuts: normalizeShortcuts(value.shortcuts) };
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

function rejectPending(error) {
  while (pending.length) {
    const request = pending.shift();
    clearTimeout(request.timer);
    request.reject(error);
  }
}

function rejectStartup(error) {
  if (!hostStartup) return;
  clearTimeout(hostStartup.timer);
  const reject = hostStartup.reject;
  hostStartup = null;
  reject(error);
}

function invalidateHostProtocol(error) {
  rejectStartup(error);
  rejectPending(error);

  const staleProcess = hostProcess;
  hostProcess = null;
  hostReady = null;
  hostGeneration += 1;
  hostReadline?.close();
  hostReadline = null;

  if (staleProcess && !staleProcess.killed) staleProcess.kill();
  broadcast('pulsefx:host-state', { running: false, error: error.message });
  scheduleRestart();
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

function scheduleRestart() {
  if (appQuitting || restarting) return;
  restarting = setTimeout(() => {
    restarting = null;
    startHost().catch((error) => {
      broadcast('pulsefx:host-state', { running: false, error: error.message });
      scheduleRestart();
    });
  }, 1000);
}

async function startHost() {
  if (hostProcess && !hostProcess.killed) {
    if (hostReady) await hostReady;
    return;
  }

  const executable = findHostExecutable();
  if (!fs.existsSync(executable)) {
    throw new Error(`PulseFX native host was not found: ${executable}`);
  }

  let startupResolve;
  let startupReject;
  const startupPromise = new Promise((resolve, reject) => {
    startupResolve = resolve;
    startupReject = reject;
  });
  const startupTimer = setTimeout(() => {
    invalidateHostProtocol(new Error('PulseFX native host did not become ready in time'));
  }, 5000);
  hostStartup = { promise: startupPromise, resolve: startupResolve, reject: startupReject, timer: startupTimer };

  const generation = ++hostGeneration;
  const spawnedProcess = spawn(executable, [], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  hostProcess = spawnedProcess;

  spawnedProcess.stdin.setDefaultEncoding('utf8');
  const spawnedReadline = readline.createInterface({ input: spawnedProcess.stdout });
  hostReadline = spawnedReadline;
  spawnedReadline.on('line', (line) => {
    if (hostProcess !== spawnedProcess || hostGeneration !== generation) return;

    let message;
    try {
      message = JSON.parse(line);
    } catch {
      broadcast('pulsefx:host-log', { stream: 'stdout', message: line });
      return;
    }

    if (hostStartup && message?.type === 'status') {
      clearTimeout(hostStartup.timer);
      const resolve = hostStartup.resolve;
      hostStartup = null;
      broadcast('pulsefx:event', message);
      resolve();
      return;
    }

    if (pending.length) {
      const request = pending.shift();
      clearTimeout(request.timer);
      if (message && message.ok === false) request.reject(new Error(message.error || 'native host command failed'));
      else {
        if (request.record && message?.ok === true) hostControls.remember(request.name, request.args);
        updateQuickState(request.name, request.args);
        request.resolve(message);
      }
    } else {
      broadcast('pulsefx:event', message);
    }
  });

  spawnedProcess.stdin.on('error', (error) => {
    if (appQuitting || hostProcess !== spawnedProcess || hostGeneration !== generation) return;
    invalidateHostProtocol(error);
  });

  spawnedProcess.stderr.on('data', (chunk) => {
    if (hostProcess !== spawnedProcess || hostGeneration !== generation) return;
    broadcast('pulsefx:host-log', { stream: 'stderr', message: chunk.toString('utf8') });
  });

  spawnedProcess.once('error', (error) => {
    if (hostProcess !== spawnedProcess || hostGeneration !== generation) return;
    // Spawn failures do not necessarily emit exit. Invalidate the generation
    // immediately so subsequent commands cannot reuse a dead process handle.
    invalidateHostProtocol(error);
  });

  spawnedProcess.once('exit', (code, signal) => {
    spawnedReadline.close();
    if (hostProcess !== spawnedProcess || hostGeneration !== generation) return;

    const error = new Error(`PulseFX native host exited (${code ?? signal ?? 'unknown'})`);
    rejectStartup(error);
    rejectPending(error);
    if (hostReadline === spawnedReadline) hostReadline = null;
    hostProcess = null;
    hostReady = null;
    broadcast('pulsefx:host-state', { running: false, error: error.message });
    scheduleRestart();
  });

  // The host's initial status only proves its protocol is responsive. Restore
  // acknowledged controls before admitting fresh renderer commands; otherwise
  // crash recovery silently resets the sound and can change master bypass.
  const ready = startupPromise.then(async () => {
    for (const { name, args } of hostControls.snapshot()) {
      if (hostProcess !== spawnedProcess || hostGeneration !== generation || appQuitting) {
        throw new Error('PulseFX native host changed during control recovery');
      }
      try {
        await sendNative(name, args, false);
      } catch (error) {
        // An unplugged preferred sink must not prevent recovery on another
        // available output. Keep its journal entry for a later restart.
        if (name === 'output' && error.message === 'requested physical output is unavailable') {
          broadcast('pulsefx:host-log', { stream: 'stderr', message: error.message });
          continue;
        }
        throw error;
      }
    }
    if (hostProcess !== spawnedProcess || hostGeneration !== generation || appQuitting) {
      throw new Error('PulseFX native host changed during startup');
    }
    broadcast('pulsefx:host-state', { running: true, error: '' });
  });
  hostReady = ready;
  try {
    await ready;
  } catch (error) {
    if (!appQuitting && hostProcess === spawnedProcess && hostGeneration === generation) invalidateHostProtocol(error);
    throw error;
  } finally {
    if (hostReady === ready) hostReady = null;
  }
}

function quoteHostArg(value) {
  const text = String(value);
  return `"${text
    .replaceAll('\\', '\\\\')
    .replaceAll('"', '\\"')
    .replaceAll('\n', '\\n')
    .replaceAll('\r', '\\r')
    .replaceAll('\t', '\\t')}"`;
}

async function commandNative(name, args = []) {
  validateNativeCommand(name, args);

  await startHost();
  return sendNative(name, args, true);
}

function sendNative(name, args, record) {
  if (!hostProcess?.stdin?.writable) throw new Error('PulseFX native host is unavailable');
  const line = [name, ...args.map(quoteHostArg)].join(' ');
  const commandProcess = hostProcess;
  const commandGeneration = hostGeneration;

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (hostProcess === commandProcess && hostGeneration === commandGeneration) {
        invalidateHostProtocol(new Error(`native host timed out handling ${name}`));
      } else {
        const index = pending.findIndex((entry) => entry.resolve === resolve);
        if (index >= 0) pending.splice(index, 1);
        reject(new Error(`native host generation changed while handling ${name}`));
      }
    }, 4000);
    pending.push({ name, args, resolve, reject, timer, generation: commandGeneration, record });
    commandProcess.stdin.write(`${line}\n`, 'utf8', (error) => {
      if (!error) return;
      if (hostProcess === commandProcess && hostGeneration === commandGeneration) {
        invalidateHostProtocol(error);
        return;
      }
      const index = pending.findIndex((entry) => entry.resolve === resolve);
      if (index >= 0) pending.splice(index, 1);
      clearTimeout(timer);
      reject(error);
    });
  });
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
    { label: 'Quit PulseFX', click: () => app.quit() },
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
  });
}

ipcMain.handle('pulsefx:command', (_event, request) => {
  if (!request || typeof request.name !== 'string') throw new Error('invalid command request');
  return commandNative(request.name, request.args || []);
});
ipcMain.handle('pulsefx:settings:load', () => ({ ...loadSettings(), shortcuts: normalizeShortcuts(loadSettings().shortcuts) }));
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
  await commandNative('headphone_profile', autoeq.nativeArgs(profile));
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
    const background=process.argv.includes('--pulsefx-background')&&!initialMediaAction;
    try { await createTray(); } catch { /* No tray: show the controller. */ }
    createWindow(background&&Boolean(tray));
    if (initialMediaAction) forwardMediaLaunch(initialMediaAction);
    registerShortcuts(loadSettings().shortcuts);
    try { await startHost(); } catch (error) {
      broadcast('pulsefx:host-state', { running: false, error: error.message });
      scheduleRestart();
    }
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });

  app.on('window-all-closed', () => {
    // Keep the system-wide engine and Quick Controls alive in the tray.
  });

  app.on('before-quit', () => {
    appQuitting = true;
    globalShortcut.unregisterAll();
    if (restarting) clearTimeout(restarting);
    rejectStartup(new Error('PulseFX is shutting down'));
    rejectPending(new Error('PulseFX is shutting down'));
    if (hostProcess?.stdin?.writable) hostProcess.stdin.write('quit\n');
    hostProcess?.kill();
    tray?.destroy();
    tray = null;
  });
}
