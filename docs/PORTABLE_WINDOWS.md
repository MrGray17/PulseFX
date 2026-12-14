# PulseFX portable Windows setup (experimental)

This package contains the desktop controller and native DSP host, not a kernel
driver. It can use an existing trusted, signed virtual **playback** endpoint that
supports WASAPI loopback and does not itself produce audible physical output.
It does not install, download, sign, or configure third-party drivers. Use only
a trusted vendor's official signed package. Do not disable Secure Boot or
driver-signature enforcement. External endpoint compatibility is unverified on
physical Windows hardware.

## Try the package

1. Download the architecture-matched `pulsefx-portable-x64` or
   `pulsefx-portable-arm64` artifact from a successful PulseFX CI run. Extract
   both the artifact wrapper and the contained ZIP into a folder.
2. Install a trusted virtual playback endpoint separately, if you do not
   already have one. Leave your normal physical device selected as default
   while configuring PulseFX.
3. Open PowerShell in the extracted folder. List active render endpoint names:

   ```powershell
   'devices', 'quit' | & .\resources\native\pulsefx_audio_host.exe
   ```

4. Set the exact friendly name from the JSON list and launch the app:

   ```powershell
   $env:PULSEFX_EXTERNAL_SOURCE = 'EXACT virtual playback endpoint name'
   Start-Process -FilePath (Resolve-Path .\PulseFX.exe)
   ```

   Quit any already-running PulseFX instance first. The setting is inherited
   by the native host and remains in effect for that process only. Reuse this
   command for future launches. Only select a silent virtual render endpoint,
   never physical speakers, headphones, or a capture endpoint.
5. Select real headphones/speakers in the PulseFX output selector. In Windows
   Sound settings, switch the default playback endpoint to the virtual source.
   Start at a low physical listening volume. Verify the app reports live
   processing and that master on/off changes the sound.

If the source is absent or its name matches multiple endpoints, PulseFX
reports an error rather than guessing. Source endpoints are excluded from the
output selector and native sink selection. If there is no audio, restore your
physical Windows default playback device immediately. Do this before quitting
PulseFX or removing the virtual endpoint. The app cannot restore Windows
routing automatically in this experimental mode.

## Acceptance

Complete the applicable checks in [WINDOWS_VALIDATION.md](WINDOWS_VALIDATION.md).
Check actual playback, no feedback/duplicate audio, device switching,
sleep/resume, latency, 60-minute continuity, and volume-matched Boom 3D A/B
listening before relying on the setup. A green build alone does not establish
these results.
