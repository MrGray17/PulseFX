'use strict';
// Native acknowledged settings win over a delayed renderer settings write.
function mergeEngineSettings(saved,commands,status) {
  if(!Array.isArray(commands)||commands.length===0)return saved;
  const complete=commands.some(c=>c.name==='engine_ready' && String(c.args[0])==='1');
  const next={...saved,engineRestored:complete,engineCommands:commands,mode:status?.controls?.mode||saved.mode,
    effectEnabled:{...saved.effectEnabled},effectAmounts:{...saved.effectAmounts},
    eq:Array.isArray(saved.eq)&&saved.eq.length===31?[...saved.eq]:Array(31).fill(0)};
  const bool=v=>v==='true'||v==='1'||v==='on';
  for(const {name,args} of commands){
    const v=args[0],n=Number(v);
    if(name==='enabled')next.enabled=bool(v);
    if(name==='preamp')next.preamp=n;
    if(name==='pitch')next.pitch=n;
    if(name==='output')next.outputId=v==='auto'?'':v;
    if(name==='headphone_enable')next.headphoneEq=bool(v);
    if(name==='headphone_profile'||name==='headphone_profile_named'){
      next.nativeHeadphoneRestored=true;
      if(name==='headphone_profile_named') {
        [next.headphoneModelPath,next.headphoneModelName,next.headphoneRevision]=args;
        next.headphoneIdentityUnknown=false;
      } else {
        next.headphoneModelPath='';next.headphoneModelName='';next.headphoneRevision='';
        next.headphoneIdentityUnknown=Number(args[1])>0;
        if(Number(args[1])===0) next.headphoneEq=false;
      }
    }
    if(name==='eq'){
      const band=Number(v);
      if(Number.isInteger(band)&&band>=0&&band<31){
        if(next.eq[band]!==Number(args[1]))next.preset='Custom';
        next.eq[band]=Number(args[1]);
      }
    }
    if(['bass','clarity','fidelity','surround','ambience','spatial'].includes(name)){
      next.effectEnabled[name]=n>0;
      if(n>0)next.effectAmounts[name]=n*100;
    }
    if(name==='night')next.effectEnabled.night=bool(v);
    if(name==='dynamics'&&n>0)next.effectAmounts.night=n*100;
    if(name==='speaker_gains')next.speakerGains=args.map(Number);
    if(name==='content_intent'||name==='content')next.contentIntent=v;
    if(name==='interactive'||name==='low_latency')next.interactive=bool(v);
    if(name==='spatial_tuning'){next.listenerItd=n;next.listenerCrossfeed=Number(args[1]);}
  }
  return next;
}
module.exports={mergeEngineSettings};
