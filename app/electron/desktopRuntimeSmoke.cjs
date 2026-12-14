'use strict';
// Run on Windows after building the real host and renderer. Uses no desktop,
// protocol or audio mocks. Refuses to interfere with an existing user engine.
const { _electron: electron, expect } = require('@playwright/test');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { request } = require('./backgroundClient.cjs');
const execute = promisify(execFile);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const root = path.resolve(__dirname, '..');
const output = path.resolve(root, '../artifacts/desktop-runtime');
const host = path.resolve(process.env.PULSEFX_AUDIO_HOST || path.join(root, '../build/Release/pulsefx_audio_host.exe'));

(async () => {
  if (process.platform !== 'win32') throw new Error('Windows required');
  await execute(host, ['--check-stopped'], {windowsHide:true});
  fs.mkdirSync(output, {recursive:true});
  const run = fs.mkdtempSync(path.join(output, 'run-'));
  const env = {...process.env, PULSEFX_AUDIO_HOST:host,
    PULSEFX_DESKTOP_STATE_DIR:path.join(run,'desktop'),
    PULSEFX_ENGINE_STATE_FILE:path.join(run, 'engine.commands'),
    PULSEFX_EXTERNAL_SOURCE:'PulseFX runtime smoke intentionally absent endpoint'};
  delete env.ELECTRON_RUN_AS_NODE;
  const {stdout} = await execute(host, ['--endpoint'], {env,windowsHide:true});
  const endpoint = stdout.trim();
  let desktop;
  const send = (name, ...args) => request(endpoint, [name, ...args.map(x=>JSON.stringify(String(x)))].join(' '));
  const waitStatus = async predicate => {
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      try { const s = await send('status'); if (s.ok && (!predicate || predicate(s))) return s; } catch {}
      await pause(100);
    }
    throw new Error('Native engine did not reach expected state');
  };
  const launch = async () => {
    desktop = await electron.launch({args:[root, '--user-data-dir='+path.join(run,'desktop')],env,cwd:root});
    const window = await desktop.firstWindow();
    await window.locator('#adaptive-tools-root').waitFor();
    return window;
  };
  const killDesktop = async () => {
    const executable = require('electron');
    const electronProcesses = async () => {
      const {stdout} = await execute('powershell.exe', ['-NoProfile','-Command',
        "@(Get-CimInstance Win32_Process -Filter \"Name='electron.exe'\" | Where-Object {$_.ExecutablePath -eq $env:PULSEFX_SMOKE_ELECTRON} | Select-Object ProcessId,ExecutablePath) | ConvertTo-Json -Compress"],
        {windowsHide:true,env:{...process.env,PULSEFX_SMOKE_ELECTRON:executable}});
      return stdout.trim() ? [].concat(JSON.parse(stdout)) : [];
    };
    // /T also kills native descendants regardless of detached process flags.
    // Terminate every PulseFX Electron executable, including all renderers,
    // while preserving the native processes whose independence is under test.
    for(const process of await electronProcesses())
      await execute('taskkill', ['/PID',String(process.ProcessId),'/F'], {windowsHide:true}).catch(()=>{});
    desktop = null;
    assert.equal((await electronProcesses()).length,0);
  };
  const waitStopped = async () => {
    const deadline = Date.now()+15000;
    while(Date.now()<deadline) {
      try { await execute(host,['--check-stopped'],{env,windowsHide:true}); return; } catch {await pause(100);}
    }
    throw new Error('Engine did not stop');
  };
  const results = {scope:'Real Electron/native lifecycle with intentionally absent audio source; no continuous-playback proof',host};
  try {
    const window = await launch();
    await expect(window.getByText('Audio issue',{exact:true})).toBeVisible();
    for (const [name,...args] of [
      ['preamp',-2.5],['eq',5,3],['enabled',false],['content_intent','music'],
      ['interactive',true],['signature_strength',.8],
      ['spatial_calibration',true,1.05,1,.9,-.5],['scene_set','game.exe','game',true,90],['mode','signature'],
    ]) {
      const reply=await window.evaluate(({name,args})=>window.pulsefx.command(name,...args),{name,args});
      assert.equal(reply.ok,true);
    }
    const before=await send('daemon_state');
    const first=await waitStatus();
    await window.screenshot({path:path.join(run,'desktop.png')});
    await killDesktop();
    const independent=await waitStatus(s=>s.enginePid===first.enginePid);
    assert.deepEqual((await send('daemon_state')).commands,before.commands);
    results.electronTreeTerminated={workerPid:independent.enginePid,unchanged:true};
    const {stdout:parentText}=await execute('powershell.exe',['-NoProfile','-Command',
      '(Get-CimInstance Win32_Process -Filter ("ProcessId="+$env:PULSEFX_TEST_WORKER)).ParentProcessId'],
      {windowsHide:true,env:{...env,PULSEFX_TEST_WORKER:String(first.enginePid)}});
    const originalSupervisor=Number(parentText.trim());
    assert.ok(Number.isInteger(originalSupervisor) && originalSupervisor>0);
    await execute('taskkill',['/PID',String(originalSupervisor),'/F'],{windowsHide:true});
    assert.equal((await waitStatus()).enginePid,first.enginePid);
    const reopened=await launch();
    await expect(reopened.locator('button.master')).toContainText('Off');
    await expect(reopened.getByRole('button',{name:'Signature mode'})).toHaveAttribute('aria-pressed','true');
    await pause(500);
    assert.deepEqual((await send('daemon_state')).commands,before.commands);
    await killDesktop();
    await execute('taskkill',['/PID',String(first.enginePid),'/F'],{windowsHide:true});
    const recovered=await waitStatus(s=>s.enginePid!==first.enginePid);
    assert.equal(recovered.controls.enabled,false);
    assert.equal(recovered.controls.signatureStrength,.8);
    assert.equal(recovered.calibration.enabled,true);
    assert.equal(recovered.scene.ruleCount,1);
    assert.deepEqual((await send('daemon_state')).commands,before.commands);
    results.workerCrash={oldPid:first.enginePid,newPid:recovered.enginePid,settingsRestored:true};
    results.supervisorCrash={oldSupervisorPid:originalSupervisor,orphanAdopted:true,subsequentWorkerRecovery:true};
    assert.equal((await send('quit')).ok,true);
    await waitStopped();
    const supervisor=spawn(host,['--supervise'],{env,detached:true,windowsHide:true,stdio:'ignore'});
    supervisor.unref();
    const cold=await waitStatus();
    assert.deepEqual((await send('daemon_state')).commands,before.commands);
    results.coldNativeLaunch={workerPid:cold.enginePid,settingsRestored:true,actualWindowsLoginTested:false};
    results.lastStatus=cold;
    fs.writeFileSync(path.join(run,'results.json'),JSON.stringify(results,null,2));
    console.log(JSON.stringify({passed:true,results:path.join(run,'results.json'),...results},null,2));
  } finally {
    if(desktop) await desktop.close().catch(()=>{});
    await send('quit').catch(()=>{});
    await waitStopped();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
