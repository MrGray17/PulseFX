!macro customInit
  ; A per-user upgrade must never overwrite the running independent engine.
  IfFileExists "$INSTDIR\resources\native\pulsefx_audio_host.exe" 0 pulsefx_user_install_ok
  nsExec::ExecToStack '"$INSTDIR\resources\native\pulsefx_audio_host.exe" --check-stopped'
  Pop $0
  Pop $1
  ${If} $0 != 0
    MessageBox MB_ICONSTOP|MB_OK "Close the PulseFX audio engine before updating: choose physical Windows playback defaults, then use Stop engine and close in Settings."
    Abort
  ${EndIf}
  pulsefx_user_install_ok:
!macroend

!macro customUnInstall
  nsExec::ExecToStack '"$INSTDIR\resources\native\pulsefx_audio_host.exe" --check-stopped'
  Pop $0
  Pop $1
  ${If} $0 != 0
    MessageBox MB_ICONSTOP|MB_OK "Select physical Windows playback defaults, disable PulseFX startup, then use Stop engine and close before uninstalling."
    Abort
  ${EndIf}
!macroend
