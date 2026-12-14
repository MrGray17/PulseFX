'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {NtExecutable,NtExecutableResource,Resource,Data}=require('resedit');
// Resource editing uses atomic replacement with bounded retries. Some Windows
// scanners temporarily hold a newly extracted executable open against writing.
module.exports=async context=>{
  const file=path.join(context.appOutDir,'PulseFX.exe');
  const executable=NtExecutable.from(await fs.readFile(file));
  const resource=NtExecutableResource.from(executable);
  const version=Resource.VersionInfo.fromEntries(resource.entries)[0]||Resource.VersionInfo.createEmpty();
  version.setFileVersion(context.packager.appInfo.version);
  version.setProductVersion(context.packager.appInfo.version);
  version.setStringValues({lang:1033,codepage:1200},{ProductName:'PulseFX',FileDescription:'PulseFX audio enhancement',CompanyName:'PulseFX',OriginalFilename:'PulseFX.exe'});
  version.outputToResourceEntries(resource.entries);
  const icon=Data.IconFile.from(await fs.readFile(path.join(context.packager.projectDir,'build/pulsefx.ico')));
  Resource.IconGroupEntry.replaceIconsForResource(resource.entries,1,1033,icon.icons.map(i=>i.data));
  resource.outputResource(executable);
  const temporary=file+'.resources.tmp';
  await fs.writeFile(temporary,Buffer.from(executable.generate()));
  for(let attempt=0;;attempt++) {
    try{await fs.rename(temporary,file);break;}
    catch(error){if(!['EBUSY','EPERM','EACCES'].includes(error.code)||attempt>=20)throw error;await new Promise(r=>setTimeout(r,250));}
  }
};
