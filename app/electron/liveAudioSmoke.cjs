'use strict';
const { _electron: electron }=require('@playwright/test');
const {execFile,spawn}=require('node:child_process');
const {promisify}=require('node:util');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {BackgroundClient,request,quote}=require('./backgroundClient.cjs');
const execute=promisify(execFile);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const appRoot=path.resolve(__dirname,'..'),root=path.resolve(appRoot,'..');
const host=path.join(root,'build/Release/pulsefx_audio_host.exe');
const probe=path.join(root,'build/Release/pulsefx_wasapi_probe.exe');

(async()=>{
  if(process.env.PULSEFX_AUDIBLE_TEST_APPROVED!=='1')
    throw new Error('Audible testing paused. Remove earphones and confirm the listening setup before explicitly enabling this lab run.');
  await execute(host,['--check-stopped'],{windowsHide:true});
  const directory=path.join(root,'artifacts/live-audio');fs.mkdirSync(directory,{recursive:true});
  const run=fs.mkdtempSync(path.join(directory,'run-'));
  const env={...process.env,PULSEFX_AUDIO_HOST:host,PULSEFX_ENGINE_STATE_FILE:path.join(run,'engine.commands'),PULSEFX_DESKTOP_STATE_DIR:path.join(run,'desktop')};
  delete env.PULSEFX_EXTERNAL_SOURCE;delete env.ELECTRON_RUN_AS_NODE;
  const client=new BackgroundClient(host,{env});
  const endpoint=await client.endpoint();
  const send=(name,...args)=>request(endpoint,[name,...args.map(quote)].join(' '));
  let desktop;
  const results={scope:'Physical-device digital loopback; shared Windows mix, no microphone or acoustic measurement',run,phases:[],samples:[]};
  const wait=async predicate=>{
    const end=Date.now()+30000;
    while(Date.now()<end){try{const s=await send('status');if(s.ok&&predicate(s))return s;}catch{}await pause(100);}
    throw new Error('Native recovery timed out');
  };
  try {
    await client.command('status');
    const devices=(await send('devices')).devices;
    const source=devices.find(d=>d.name==='CABLE Input (VB-Audio Virtual Cable)');
    const sink=devices.find(d=>d.default&&!d.pulsefx);
    assert.ok(source&&sink,'A trusted cable and physical default are required');
    assert.ok(sink.name.includes('AB13X'),'This run is intended for the user-confirmed AB13X output');
    results.source=source;results.output=sink;
    assert.equal((await send('source',source.name)).ok,true);
    const controls=[['enabled',false],['preamp',0],['pitch',0],['headphone_profile',0,0],['headphone_enable',false],
      ['bass',0],['clarity',0],['fidelity',0],['spatial',0],['surround',0],['ambience',0],['night',false],['dynamics',0],
      ['content_intent','general'],['interactive',false],['spatial_tuning',1,1],['signature_strength',1],['scene_clear'],['scene_enable',true],
      ['spatial_calibration',false,1,1,1,0],['speaker_gains',1,1,1,1,1,1,1,1]];
    for(let i=0;i<31;i++)controls.push(['eq',i,0]);
    controls.push(['mode','manual'],['engine_ready',1]);
    for(const [name,...args]of controls)assert.equal((await send(name,...args)).ok,true,name);
    assert.equal((await wait(s=>s.running)).destinationId,sink.id);
    const phase=async(name,renderId)=>{
      const before=await send('status');
      const {stdout}=await execute(probe,[renderId,sink.id,'8',path.join(run,name),'--allow-test-sound'],{windowsHide:true,timeout:20000});
      const measured=JSON.parse(stdout);assert.ok(measured.captureRms>1e-6,'Captured silence');
      assert.equal(measured.nonfiniteSamples,0);assert.equal(measured.clippedSamples,0);
      const after=await send('status');
      const value={name,measured,before,after};results.phases.push(value);
      console.log(JSON.stringify({phase:name,...measured}));
    };
    await phase('direct',sink.id);
    await phase('bypass',source.id);
    assert.equal((await send('enabled',true)).ok,true);assert.equal((await send('mode','signature')).ok,true);
    await phase('signature',source.id);
    const journal=await send('daemon_state');
    const before=await send('status');
    const begin=Date.now();
    const continuity=execute(probe,[source.id,sink.id,'45','-','--allow-test-sound'],{windowsHide:true,timeout:60000});
    // Real desktop attaches to the active native engine and is then force-killed.
    desktop=await electron.launch({args:[appRoot],env,cwd:appRoot});
    const window=await desktop.firstWindow();await window.locator('#adaptive-tools-root').waitFor();
    await window.screenshot({path:path.join(run,'desktop.png')});
    const electronPath=require('electron');
    await execute('powershell.exe',['-NoProfile','-Command',
      "Get-CimInstance Win32_Process -Filter \"Name='electron.exe'\" | Where-Object {$_.ExecutablePath -eq $env:PULSEFX_LIVE_ELECTRON} | ForEach-Object {Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue}"],
      {windowsHide:true,env:{...env,PULSEFX_LIVE_ELECTRON:electronPath}});
    desktop=null;
    const independent=await send('status');assert.equal(independent.enginePid,before.enginePid);assert.equal(independent.running,true);
    results.afterElectronTermination=independent;
    for(let i=0;i<4;i++){await pause(2000);results.samples.push({elapsedMs:Date.now()-begin,status:await send('status')});}
    assert.ok(results.samples.at(-1).status.stats.renderedFrames>independent.stats.renderedFrames,'Audio frames stopped after Electron termination');
    const crashedAt=Date.now();
    await execute('taskkill',['/PID',String(before.enginePid),'/F'],{windowsHide:true});
    const recovered=await wait(s=>s.enginePid!==before.enginePid&&s.running);
    assert.deepEqual((await send('daemon_state')).commands,journal.commands);
    results.workerRecovery={elapsedMs:Date.now()-crashedAt,status:recovered};
    const {stdout}=await continuity;results.continuity=JSON.parse(stdout);
    const after=await send('status');results.finalStatus=after;
    assert.ok(after.stats.renderedFrames>0);assert.equal(after.controls.mode,'signature');assert.equal(after.controls.enabled,true);
    fs.writeFileSync(path.join(run,'results.json'),JSON.stringify(results,null,2));
    console.log(JSON.stringify({passed:true,run,workerRecoveryMs:results.workerRecovery.elapsedMs,finalStatus:after,continuity:results.continuity},null,2));
  }finally{
    if(desktop)await desktop.close().catch(()=>{});
    const reply=await send('quit').catch(()=>null);
    client.close();
    if(!reply?.ok)throw new Error('Could not stop live validation engine safely; select physical defaults before stopping it');
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
