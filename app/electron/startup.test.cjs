const assert=require('node:assert/strict');
const {migrateStartup,removeLegacy}=require('./startup.cjs');
const updates=[];
const app={getLoginItemSettings:options=>options.path==='desktop.exe'?{launchItems:[
  {name:'legacy',path:'desktop.exe',args:['--pulsefx-background'],scope:'user',enabled:true},
  {name:'unrelated',path:'another.exe',args:['--pulsefx-background'],scope:'user',enabled:true},
]}:{openAtLogin:false},setLoginItemSettings:x=>updates.push(x)};
migrateStartup(app,'desktop.exe',{path:'native.exe',name:'PulseFXAudioEngine',args:['--supervise']});
assert.equal(updates.length,2);
assert.equal(updates[0].path,'native.exe');assert.equal(updates[0].openAtLogin,true);
assert.equal(updates[1].name,'legacy');assert.equal(updates[1].openAtLogin,false);
updates.length=0;removeLegacy(app,'desktop.exe');assert.equal(updates.length,1);
assert.equal(updates[0].openAtLogin,false);
console.log('Native startup migration tests passed');
