# Development checkpoint — 2026-12-14

Working branch: `integration/windows-runtime-baseline`.

User is restarting Windows after installing VB-CABLE. Resume by fetching this
branch and enumerating endpoints. The vendor package was downloaded from
https://download.vb-audio.com/Download_CABLE/VBCABLE_Driver_Pack46.zip.
SHA256: `BC44E8974191A5A2427D6C979E2DAB08DBB09925F3F435DFA2F0BA3E45B6EB90`.
Windows SDK SignTool `/kp /c` verification of the Windows 10/11 x64 SYS and INF
against its Microsoft-signed catalog passed, with zero warnings/errors.
The user could not access the development artifact path and was guided to
download the official ZIP in their own Windows Downloads folder instead.
Do not assume installation or reboot success until endpoint enumeration confirms it.

## Integrated locally

- PRs #9/#10 via PR #11 candidate, PR #7 adaptive tools, and PR #12 independent
  background supervisor/worker. Reviewed existing branches before integration.
- Night Mode release discontinuity fixed; regression at 44.1/48/96 kHz.
- Profile transaction blocks competing tray presets/effects.
- One set of scene/interactive preferences; advanced calibration uses the
  selected headphone directly. Auditions require live routing and Surround,
  acknowledged calibration, and restore saved state. Failed playback cannot
  authorize an ABX answer. Listener preference is not measured personal HRTF.
- Native journal now persists scene rules, Signature strength and calibration;
  handles rule deletion/clear and legacy command aliases. Restore capacity
  covers 128 rules plus controls. Restore completes before opening audio.
- Native restore remains authoritative when Electron reconnects. Removed the
  obsolete Electron control journal after integrating PR #12.
- Relay failures stop the stream for watchdog recovery; lifetime dropout and
  capture-discontinuity counters, QPC DSP timing, process CPU time and memory
  telemetry added. Live audio validation remains pending.
- Release regression assertions kept enabled.
- Added offline DSP benchmark and compact nonzero FIR taps. Dense-reference
  equivalence regression added; compact tap offsets use uint8_t to limit storage.
- Latest UI edits align titlebar tools in flex layout, keep controls available
  during master bypass, and reconcile master/mode state from native status.

## Actual checks completed

- Windows MSVC x64 Release build and 13 native CTest suites passed after compact
  FIR storage was bounded. The earlier size_t offset version overflowed the
  combined bridge-test stack; that version was corrected before checkpoint.
- Python reference lab: 21 tests passed (588.679 seconds), no competitor captures.
- Renderer/node build checks and 18 Playwright UI tests passed before the latest
  header/status reconciliation edits. Rerun after resume.
- Existing native background lifecycle smoke passed.
- Real Electron test `npm run test:desktop-runtime` passed with intentionally
  absent source, no mocks. Every PulseFX Electron executable was forcibly
  terminated; native PID 9864 survived unchanged. UI reopened without replaying
  stale controls. Worker crash restored state under PID 7580. Cold supervisor
  launch without Electron restored state under PID 17048. All test processes
  were stopped afterward. Results: `artifacts/desktop-runtime/run-ML7JiH/`.
  This proves lifecycle/state, **not continuous enhanced playback or actual login**.
- Offline benchmarks in `artifacts/dsp-before.json`,
  `artifacts/dsp-baseline-repeat.json`, `artifacts/dsp-after.json`.
  Compare captured results; do not claim audio superiority or actual dropouts
  from offline deadline observations. Repeat before publishing speed claims.

## Resume work

1. Check local git status, fetch latest main/candidate/PR #12 and new review/CI
   findings. Do not overwrite concurrent upstream work.
2. Enumerate devices using `build/Release/pulsefx_audio_host.exe`; previous
   endpoints were AB13X USB Audio and Realtek, with no virtual endpoint.
3. Build Release, renderer; run CTest, host/background smoke and UI/runtime tests
   sequentially where running host binaries would otherwise block relinking.
4. Run actual Electron lifecycle test against the new build. It deliberately
   uses a missing source, refuses an existing engine, and isolates settings.
5. Establish trusted virtual routing. Preserve physical Windows defaults until
   configuration is ready. User-only admin install/reboot and physical listening
   are allowed manual gates. No OS security changes.
6. Validate real playback with all Electron processes gone, native worker crash,
   actual Windows login restoration, device switching/sleep/Bluetooth/continuity,
   latency/CPU/memory/dropouts. Capture level-matched Boom/PulseFX audio when a
   licensed Boom installation is available. None was detected during this session.
7. Refresh Windows parity documentation to official Boom 3D 3.0.0 (Dec 8, 2026).
   L/R balance, live latency control, output locking and communications setup
   need accurate review; do not label full parity or quality superiority achieved.
8. Add real desktop runtime smoke to Windows CI and independent user-mode package
   path; finish package verification. Current portable CI still depends on the
   unsigned-driver packaging job, although the portable archive strips drivers.
9. Push tested integration to the release candidate after incorporating its latest
   selector-only commit `3b2f155`; verify CI before merging PR #11. PR #12 and #7
   are already ancestors of the integration branch; avoid duplicating their code.

The original acceptance goal remains open: a normal Windows installation and
daily listening that the user prefers to Boom 3D. No audio-superiority claim is made.


## Resumed after reboot

- VB-CABLE installation is confirmed by actual endpoint enumeration. User's
  current earphones appear as AB13X USB Audio; Realtek is the unplugged fallback.
  Do not select an unrelated measured AutoEq model for AB13X.
- User restored AB13X as communications default after VB-CABLE took that role.
  Preserve automatic physical output behavior; do not silently pin a stale sink.
- PR #12 review fixes added: initialization-complete journal marker, atomic named
  headphone correction, migration of legacy Windows startup entries, and adopting
  an orphaned native worker under a replacement supervisor.
- Real desktop lifecycle test passed again with supervisor termination, orphan
  adoption and subsequent worker-crash recovery. `artifacts/desktop-runtime/run-So6NtA`.
- 13 native suites and 20 UI tests pass. Source configuration is now a persisted
  native control available in Settings; known silent transports cannot be sinks.
- Per-user user-mode installer and ZIP built. Custom bounded resource replacement
  handles a persistent Windows EBUSY during electron-builder's in-place resource
  editing. Actual packaged-executable smoke is the next check.
- The audible live probe run was stopped immediately when the user said to be
  careful with their ears. No probe/native test/Electron processes remained.
  Captures were contaminated by unrelated playback and were removed. An
  interrupted-run record is under `artifacts/live-audio/run-qwBmpK/interrupted.json`.
  Do not make continuity, latency or superiority claims from it.
- **Further audible probes are paused.** Obtain explicit confirmation that
  earphones are removed before enabling lab sound. Native lab probe and live
  harness now refuse audible testing by default. Continue silent/offline checks.


## Installed testing build and integration result

- Exact runtime commit `1735ad9` passed all nine CI jobs:
  https://github.com/MrGray17/PulseFX/actions/runs/49330503927 .
- PRs #9, #10, #11 and #12 are all marked merged. Main merge commit:
  `d81dc35de40251d28512daafb4c5b1db96d0c8d2`.
- Tested Windows installer/ZIP are attached to the owner-visible draft release:
  https://github.com/MrGray17/PulseFX/releases/tag/untagged-ad7fda7a351340e713b2 .
  Desktop binary is unsigned; the external VB-CABLE kernel catalog was verified.
- Per-user installation exited 0 without elevation at
  `%LOCALAPPDATA%/Programs/PulseFX`. Actual packaged smoke passed including safe
  shutdown; results in `artifacts/packaged-BZIE5q/results.json`.
- User asked to open the app. It is installed and open in the user's interactive
  Windows session. Tool launches must clear inherited `ELECTRON_RUN_AS_NODE=1`.
  Native engine is running in Signature, enabled, source VB-CABLE, physical output
  AB13X, output preference Auto. Windows multimedia playback remains AB13X, so
  system-wide routing is **not yet active**. User must select CABLE Input in
  Windows media playback once ready; keep a physical communications default.
- No generated test sound is running or permitted while earphones are worn.
- Live harness environment isolation was corrected: BackgroundClient now accepts
  an explicit environment for lab process startup; the earlier live harness
  created an isolated environment but did not pass it into its native launcher.
  Do not rerun this audible harness without the explicit user confirmation.
- Remaining non-runtime helper fixes are on integration/windows-runtime-baseline;
  tested app binaries correspond to runtime commit 1735ad9, not later helper edits.
