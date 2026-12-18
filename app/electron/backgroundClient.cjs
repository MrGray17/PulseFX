'use strict';
const net = require('node:net');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { validateNativeCommand } = require('./nativeCommandPolicy.cjs');
const execute = promisify(execFile);
const { performance } = require('node:perf_hooks');
const sleep = ms => new Promise(resolve=>setTimeout(resolve,ms));
function quote(value) {
  return '"' + String(value).replaceAll('\\','\\\\').replaceAll('"','\\"')
    .replaceAll('\n','\\n').replaceAll('\r','\\r').replaceAll('\t','\\t') + '"';
}
function request(endpoint, line, timeout=15000) {
  return new Promise((resolve,reject)=>{
    let sent=false, settled=false, chunks=[], length=0;
    const socket=net.createConnection(endpoint);
    const finish=(error,value)=>{
      if(settled)return;
      settled=true;
      clearTimeout(timer);
      socket.destroy();
      if(error){error.beforeSend=!sent;reject(error);}else resolve(value);
    };
    const timer=setTimeout(()=>finish(new Error('Background engine request timed out')),timeout);
    socket.once('connect',()=>{sent=true;socket.write(line+'\n');});
    socket.on('data',chunk=>{
      length+=chunk.length;
      if(length>512*1024+1){finish(new Error('Background reply exceeded limit'));return;}
      chunks.push(chunk);
      if(chunk.includes(10)){
        try{
          const response=Buffer.concat(chunks).toString('utf8');
          if(!response.endsWith('\n')||response.slice(0,-1).includes('\n'))throw new Error('Invalid response framing');
          finish(null,JSON.parse(response));
        }catch(e){finish(e);}
      }
    });
    socket.once('error',error=>finish(error));
    socket.once('close',()=>finish(new Error('Background engine disconnected')));
  });
}
class BackgroundClient {
  constructor(executable) {
    this.executable=executable;
    this.endpointPromise=null;
    this.queue=Promise.resolve();
    this.closed=false;
    this.supervisionRequested=false;
  }
  async endpoint() {
    if(!this.endpointPromise) {
      this.endpointPromise=execute(this.executable,['--endpoint'],{windowsHide:true,timeout:5000,maxBuffer:4096})
        .then(({stdout})=>{
          const endpoint=stdout.trim();
          if(!/^\\\\\.\\pipe\\PulseFX\.engine\.v1\.S-\d+(?:-\d+)+\.\d+$/.test(endpoint))
            throw new Error('Invalid native background endpoint');
          return endpoint;
        }).catch(error=>{this.endpointPromise=null;throw error;});
    }
    return this.endpointPromise;
  }
  launch() {
    const child=spawn(this.executable,['--supervise'],{detached:true,windowsHide:true,stdio:'ignore'});
    child.on('error',()=>{}); // connection deadline reports startup failure
    child.unref();
  }
  command(name,args=[]) {
    validateNativeCommand(name,args);
    const line=[name,...args.map(quote)].join(' ');
    if(Buffer.byteLength(line,'utf8')>=65536)throw new Error('Native command too large');
    const task=this.queue.then(async()=>{
      if(this.closed)throw new Error('Desktop controller is closing');
      const endpoint=await this.endpoint();
      if(this.closed)throw new Error('Desktop controller is closing');
      if(!this.supervisionRequested){this.launch();this.supervisionRequested=true;}
      let launched=false;
      const deadline=performance.now()+20000;
      for(;;) {
        try {
          if(this.closed)throw new Error('Desktop controller is closing');
          const remaining=deadline-performance.now();
          if(remaining<=0)throw new Error('Background engine startup deadline exceeded');
          const reply=await request(endpoint,line,Math.min(15000,Math.ceil(remaining)));
          if(reply?.ok!==true) {
            const error=new Error(reply?.error||'Native command failed');
            error.beforeSend=false;
            throw error;
          }
          return reply;
        }catch(error){
          // Never replay a possibly applied command after transport loss.
          if(!error.beforeSend||performance.now()>=deadline||this.closed)throw error;
          if(!launched){this.launch();launched=true;}
          await sleep(100);
        }
      }
    });
    this.queue=task.catch(()=>{});
    return task;
  }
  close(){this.closed=true;}
}
module.exports={BackgroundClient,request,quote};
