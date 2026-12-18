const assert=require('node:assert/strict');
const net=require('node:net');
const {BackgroundClient,request,quote}=require('./backgroundClient.cjs');
const {mergeEngineSettings}=require('./engineSettings.cjs');
assert.equal(quote('a"b\\c'),'\"a\\"b\\\\c\"');
const state=mergeEngineSettings({eq:Array(31).fill(0),mode:'signature',outputId:'old'},
 [{name:'enabled',args:['false']},{name:'eq',args:['5','3']},{name:'output',args:['auto']}],
 {controls:{mode:'manual'}});
assert.equal(state.engineRestored,false);
assert.equal(state.mode,'manual');assert.equal(state.enabled,false);
assert.equal(state.eq[5],3);assert.equal(state.outputId,'');assert.equal(state.preset,'Custom');
assert.deepEqual(mergeEngineSettings({pitch:2},[],{}),{pitch:2});
assert.equal(mergeEngineSettings({},[{name:'engine_ready',args:['1']}],{}).engineRestored,true);
const stale={headphoneModelPath:'old',headphoneModelName:'Old model',headphoneEq:true};
const named=mergeEngineSettings(stale,[{name:'headphone_profile_named',args:['new','New model','revision','-4','1','PK','1000','1','-2']}],{});
assert.equal(named.headphoneModelPath,'new');assert.equal(named.headphoneModelName,'New model');
const unknown=mergeEngineSettings(stale,[{name:'headphone_profile',args:['-4','1','PK','1000','1','-2']}],{});
assert.equal(unknown.headphoneModelPath,'');assert.equal(unknown.headphoneIdentityUnknown,true);
(async()=>{
  const client=new BackgroundClient('unused');
  let resolveEndpoint, launches=0;
  client.endpoint=()=>new Promise(resolve=>{resolveEndpoint=resolve;});
  client.launch=()=>{launches++;};
  const pending=client.command('status');
  await Promise.resolve();
  client.close();
  resolveEndpoint('unused');
  await assert.rejects(pending,/controller is closing/);
  assert.equal(launches,0);
  const server=net.createServer(socket=>{
    socket.once('data',data=>{
      assert.equal(data.toString(),'status\n');
      socket.write('{"type":"status",');
      socket.write('"ok":true}\n');
    });
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    const port=server.address().port;
    const reply=await request({host:'127.0.0.1',port},'status');
    assert.equal(reply.ok,true);
  }finally{await new Promise(resolve=>server.close(resolve));}
  console.log('Background client and native state reconciliation tests passed');
})().catch(error=>{console.error(error);process.exitCode=1;});
