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

## Follow-up: user's missing enhancement, dropout banner and AutoEq failure

- Windows multimedia playback is now CABLE Input and routingActive is true.
  Read-only session enumeration found Brave on CABLE Input and only the native
  worker on AB13X, with active peak meters. No generated sound or recording was
  used. This supports the expected routing but does not prove audible benefit.
- The user's On/Off comparison still produced **no perceived difference** after
  Signature was enabled. Keep this issue open. Later state reads showed Manual
  and master bypass again while the user explored controls; do not treat setting
  Signature once as validation of the full user experience.
- Eleven cumulative underruns and three capture discontinuities stayed unchanged
  during the initial sampling window. The header incorrectly reported historical
  counts forever. New health tracking baselines reconnects, warns for ten seconds
  after observed increases, and keeps cumulative totals visible. Unit and actual
  browser regression tests pass.
- The old drift target used four times allocated render capacity: 2238 * 4 frames
  on AB13X, targeting about 186.5 ms of queue. Live queue readings grew toward
  that value. The update uses three scheduling periods (30 ms minimum), primes
  its reserve immediately and prevents controller windup. Hardware behavior of
  this change must be verified after upgrading the active native worker.
- Added allocation-free input/output/difference RMS telemetry and Diagnostics
  meters, validated with offline multitone samples at 44.1/48/96 kHz. These are
  signal-path diagnostics, not listening scores or evidence of superiority.
- AutoEq's parser rejected literal parentheses in ANC/pad variant paths. Fixed
  delimiter handling; the actual pinned upstream index now parses all 6033
  entries. The catalog contains no AB13X name match. No unrelated correction has
  been selected. Parser regressions include nested parentheses and duplicates.
- Version 0.2.1 software checks: 13 native suites and all 20 previous UI tests
  passed; the added recent-vs-historical dropout UI regression also passed.
  User-mode installer and ZIP are built. The actual packaged 0.2.1 UI/IPC loaded
  all 6033 catalog entries and correctly found no AB13X match without changing
  the active installed worker or its controls (`artifacts/autoeq-runtime-NwS6Pq`).
  Installing requires the existing
  guarded stop: physical Windows playback defaults before stopping the native
  engine. Preserve that guard and the user's volume; do not kill the active
  worker to bypass it. Runtime meters and audible behavior remain unverified.

## Installed 0.2.1 and reported surround distortion

- User selected physical AB13X defaults. Verified all three Windows roles were
  physical, closed only Electron processes, requested guarded native quit, and
  confirmed `--check-stopped`. Per-user 0.2.1 installation exited 0. Installed
  native SHA256 matches the packaged/source binary; application reopened.
- User restored regular CABLE Input as media playback default. Native worker
  1748 reported routing active, AB13X sink, physical volume scalar 0.1. Real music
  produced nonzero input, output and aligned processing-difference RMS readings.
- A 20.763-second observational window had no *new* underruns, overruns or capture
  discontinuities. Queue range 27.90–40.46 ms, DSP declared latency 5 ms, working
  set 15,978,496 bytes, private bytes 4,329,472. Process CPU was 11.06% of one core
  over that window. The user changed Signature/Manual controls during sampling;
  this is neither a stable comparative benchmark nor end-to-end latency proof.
  One initial underrun and one capture discontinuity remain in lifetime totals.
- User reported static with Manual 3D Surround at 50%. Immediately bypassed the
  master; the user confirmed the static stopped. Keep processing Off. No tones
  or recording were used. The user's weak/no parameter response remains open.
- Offline investigation reproduced surround intermodulation: instantaneous
  mid/side image ratios modulated the wet mix at audio frequencies. Replaced
  them with 35 ms level envelopes. At 44.1 kHz, a coherent independent stereo
  carrier test's left-output residual RMS ratio fell from 0.0194924 to 0.000134446.
  Corrected residuals at 48/96 kHz are 0.000135304/0.000138448. This is an offline
  distortion regression, not validation that the user's static is fixed.
- 13 native suites and 21 UI tests pass after the surround correction. Version
  0.2.2 adds an explicit bypass notice and labels saved Manual controls while
  Signature is selected. New installer preparation and physical listening remain
  pending. Do not re-enable surround or master processing without communicating
  with the user after installing the corrected engine.

- Installed 0.2.2 through the guarded physical-default shutdown, installer exit
  0. Corrected native worker 18408 restored Manual/bypassed/Surround 0. Installed
  native SHA256 `100ecba146b69552c3406da6cbac495b6f1d3bced4ca37977528aff502f2a4ff`
  matches the corrected build. Windows remains on AB13X during software work.
- Further UI inspection found that selecting an enabled effect toggled it Off;
  dragging its intensity afterward only changed the saved value. Version 0.2.3
  separates effect selection from its explicit power button. Native commands
  were also moved out of replayable React state updaters. A new regression proves
  selection preserves power and slider input sends exactly one native command.
  All 22 UI tests pass. The packaged 0.2.2 bypass display was also verified live
  with the existing native worker, without changing audio state.

- Actual packaged 0.2.3 renderer/IPC/native control check passed while bypassed:
  selecting Bass preserved its enabled state; slider 30 -> 42 -> 30 reached the
  native controls and restored the starting value. Worker remained 18408 and
  processing stayed Off (`artifacts/control-runtime-ohWbyU`). Installed 0.2.3
  exited 0 and reopened using the user's already-selected physical defaults.
- Enabling login startup uncovered an actual Electron reporting mismatch:
  correct `HKCU/Software/Microsoft/Windows/CurrentVersion/Run/PulseFXAudioEngine`
  command was written and launchItems/executableWillLaunchAtLogin report it
  enabled, but openAtLogin is false. The former UI consequently threw an error.
  New state detection matches the owned user entry's exact name, native path
  and StartupApproved enabled state. Unit cases reject disabled, stale-path,
  other-name and machine entries. Actual Windows API check passes
  (`artifacts/startup-native-state-1yjy1Q`).
- Native-engine login startup was enabled for this user's requested persistent
  setup, using the installed native executable with --supervise, without an
  Electron startup entry. A real sign-out/sign-in has **not** been performed.
  Version 0.2.4 is being packaged for the startup-state correction; Windows
  remains on physical AB13X and processing remains bypassed during this work.
