'use strict';
const {_electron:electron,expect}=require('@playwright/test');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const fs=require('node:fs');const path=require('node:path');
const {request}=require('./backgroundClient.cjs');
const execute=promisify(execFile);
const root=path.resolve(__dirname,'../..');
const unpacked=path.join(root,'app/release-user-mode/win-unpacked');
const binary=path.join(unpacked,'PulseFX.exe');
const host=path.join(unpacked,'resources/native/pulsefx_audio_host.exe');
(async()=>{
  await execute(host,['--check-stopped'],{windowsHide:true});
  const run=fs.mkdtempSync(path.join(root,'artifacts/packaged-'));
  const env={...process.env,PULSEFX_DESKTOP_STATE_DIR:path.join(run,'desktop'),PULSEFX_ENGINE_STATE_FILE:path.join(run,'engine.commands')};
  delete env.PULSEFX_AUDIO_HOST;delete env.PULSEFX_EXTERNAL_SOURCE;delete env.ELECTRON_RUN_AS_NODE;
  const {stdout}=await execute(host,['--endpoint'],{windowsHide:true,env});const endpoint=stdout.trim();
  let desktop;
  try{
    desktop=await electron.launch({executablePath:binary,args:['--pulsefx-validation'],env});
    const window=await desktop.firstWindow();await window.locator('#adaptive-tools-root').waitFor();
    await window.getByRole('button',{name:'Settings',exact:true}).click();
    await window.getByLabel('Virtual playback source').selectOption('CABLE Input (VB-Audio Virtual Cable)');
    await expect.poll(async()=> (await request(endpoint,'status')).running).toBe(true);
    const status=await request(endpoint,'status');
    const devices=(await request(endpoint,'devices')).devices;
    const output=devices.find(d=>d.id===status.destinationId);
    if(!output?.name.includes('AB13X'))throw new Error('Unexpected physical sink');
    const options=await window.getByLabel('Physical audio output').locator('option').allTextContents();
    if(options.some(x=>x.includes('CABLE')))throw new Error('Virtual endpoint exposed as physical sink');
    await expect(window.getByRole('button',{name:'Enable startup'})).toBeEnabled();
    await window.screenshot({path:path.join(run,'packaged-settings.png')});
    const result={passed:true,scope:'Real packaged executable, native bridge, persisted source and physical output selection; no generated test audio',status,output,physicalOptions:options};
    fs.writeFileSync(path.join(run,'results.json'),JSON.stringify(result,null,2));
    console.log(JSON.stringify({run,...result},null,2));
  }finally{
    if(desktop)await Promise.race([desktop.close().catch(()=>{}),new Promise(resolve=>setTimeout(resolve,5000))]);
    const reply=await request(endpoint,'quit');if(reply.ok!==true)throw new Error(reply.error);
    let stopped=false;
    for(let i=0;i<100;i++) {
      try{await execute(host,['--check-stopped'],{windowsHide:true,env});stopped=true;break;}
      catch{await new Promise(r=>setTimeout(r,100));}
    }
    if(!stopped)throw new Error('Packaged engine did not stop after the safe shutdown acknowledgement');
  }
})().then(()=>process.exit(0)).catch(error=>{console.error(error);process.exit(1);});
