module.exports = {
  extends: null,
  appId:'dev.pulsefx.desktop',
  productName:'PulseFX',
  asar:true,
  afterPack:require('./build/edit-user-mode-resources.cjs'),
  directories:{output:'release-user-mode',buildResources:'build'},
  files:['dist/**/*','electron/**/*','package.json'],
  extraResources:[{from:'../build/Release/pulsefx_audio_host.exe',to:'native/pulsefx_audio_host.exe'}],
  win:{target:['zip','nsis'],artifactName:'PulseFX-UserMode-${version}-${arch}.${ext}',icon:'build/pulsefx.ico',signAndEditExecutable:false},
  nsis:{oneClick:false,perMachine:false,allowElevation:false,allowToChangeInstallationDirectory:true,
    deleteAppDataOnUninstall:false,include:'build/user-mode-installer.nsh'},
};
