# PulseFX ↔ Boom 3D Windows parity matrix

Reference target: Boom 3D 3.0.0 for Windows, released December 8, 2026. Reviewed December 14, 2026 against the [official Windows release notes](https://www.globaldelight.com/whatsnew/?productid=boom3d_win) and [feature page](https://www.globaldelight.com/boom/features/).

This document deliberately separates **feature availability** from **verified equivalence**. PulseFX must not claim exact Boom 3D parity merely because a similarly named control exists. Proprietary Boom DSP curves/algorithms must be matched from repeatable black-box captures and volume-matched listening.

Legend:

- ✅ implemented in PulseFX
- 🧪 automated validation exists
- 🖥️ physical Windows validation required
- 🎧 Boom reference capture / listening comparison required
- 🚧 implementation still incomplete
- 🔐 external production credential/service required
- N/A not part of the current Boom 3D Windows surface

| Surface | Implementation | Automated | Remaining release proof |
|---|---|---|---|
| System-wide virtual playback endpoint | ✅ | 🧪 x64/ARM64 WDK build matrix | 🖥️ install, default-device, reboot, sleep, hot-plug |
| Physical output selection / anti-feedback | ✅ | 🧪 native tests | 🖥️ USB/Bluetooth/HDMI matrix |
| 31-band graphic EQ | ✅ | 🧪 DSP response tests | 🎧 match Boom flat/preset curves |
| Flat preset | ✅ | 🧪 renderer/DSP path | 🎧 capture/null against Boom |
| Pop preset | ✅ | 🧪 renderer/DSP path | 🎧 exact curve capture |
| Loud preset | ✅ | 🧪 renderer/DSP path | 🎧 exact curve capture |
| Classical preset | ✅ | 🧪 renderer/DSP path | 🎧 exact curve capture |
| Party preset | ✅ | 🧪 renderer/DSP path | 🎧 exact curve capture |
| Reggae preset | ✅ | 🧪 renderer/DSP path | 🎧 exact curve capture |
| Movie preset | ✅ | 🧪 renderer/DSP path | 🎧 exact curve capture |
| Hip-hop preset | ✅ | 🧪 renderer/DSP path | 🎧 exact curve capture |
| Jazz preset | ✅ | 🧪 renderer/DSP path | 🎧 exact curve capture |
| Deep preset | ✅ | 🧪 renderer/DSP path | 🎧 exact curve capture |
| Dubstep preset | ✅ | 🧪 renderer/DSP path | 🎧 exact curve capture |
| Trap preset | ✅ | 🧪 renderer/DSP path | 🎧 exact curve capture |
| Headphone EQ engine | ✅ typed PK/LSC/HSC + preamp | 🧪 parser + DSP stability | 🎧 correction-result validation |
| Searchable headphone catalog | ✅ pinned AutoEq recommended catalog (6,033 models at pinned revision) | 🧪 catalog/profile parser bounds | 🎧 not Boom's proprietary database; model-by-model equivalence cannot be assumed |
| Fidelity | ✅ | 🧪 finite/output/detail tests | 🎧 black-box tuning against Boom |
| Spatial Stereo | ✅ | 🧪 mono-centre / stability tests | 🎧 black-box width/phase matching |
| Ambience | ✅ | 🧪 reflection/cross-channel tests | 🎧 impulse/decay matching |
| Night Mode | ✅ adjustable intensity; compatible with spatial renderers | 🧪 compatibility + intensity + DSP safety | 🎧 threshold/ratio/envelope matching |
| Bass and clarity controls | ✅ independent manual controls | 🧪 desktop wiring + DSP tests | 🎧 perceptual comparison |
| 3D Surround / binaural virtualization | ✅ | 🧪 HRTF/cross-ear tests | 🎧 measured transfer-function matching |
| 5.1 input virtualization | ✅ | 🧪 channel localization tests | 🖥️ real 5.1 application/game/movie sources + 🎧 Boom capture |
| 7.1 input virtualization | ✅ PulseFX extension | 🧪 channel localization tests | 🖥️ source/device matrix |
| Spatial/effect compatibility restrictions | ✅ | 🧪 explicit compatibility tests | 🎧 confirm current Boom behavior on every combination |
| Pitch ±5 semitones | ✅ Signalsmith spectral shifter | 🧪 limits, latency, pitch-frequency test | 🎧 transient/formant/artifact A/B against Boom |
| App Volume Controller | ✅ Windows audio sessions | 🧪 host/session logic | 🖥️ Chrome/Spotify/game/call multi-session validation |
| Persistent settings | ✅ | 🧪 desktop build + bounded native protocol | 🖥️ restart/update/uninstall behavior |
| System tray Quick Controls | ✅ | 🧪 desktop syntax/build | 🖥️ tray lifecycle and fresh-window action delivery |
| Assignable global hotkeys | ✅ | 🧪 desktop syntax/build | 🖥️ OS-reserved/conflicting accelerator behavior |
| Local audio player | ✅ | 🧪 desktop build/CSP | 🖥️ codec matrix |
| Named playlists | ✅ persisted | 🧪 desktop build | 🖥️ large-library/restart behavior |
| Internet radio playback | ✅ Radio Browser-backed | 🧪 URL/station sanitization | 🖥️ live stream codec/drop/reconnect matrix |
| Radio search | ✅ | 🧪 sanitizer/service + renderer | 🖥️ international search behavior |
| Radio Local / Country / Popular browsing | ✅ OS-locale Local + ISO Country + top-voted Popular | 🧪 API-path validation + renderer interaction test | 🖥️ live network/country behavior |
| Register as Windows audio-file handler | ✅ installer associations + cold/warm single-instance file handoff | 🧪 parser + cold hydration/autoplay browser regression + NSIS build gate | 🖥️ Explorer/default-app handoff on clean Windows install |
| Set as Windows default player UX | ✅ opens the official Windows Default Apps settings surface for user choice | 🧪 desktop bridge + renderer interaction test | 🖥️ choose PulseFX in Windows Settings and verify associations |
| x64 native app + driver installer | ✅ pipeline defined | 🧪 CI package job | 🔐 production driver trust + 🖥️ clean-machine install |
| ARM64 native app + driver installer | ✅ pipeline defined | 🧪 CI package job | 🔐 production driver trust + 🖥️ ARM64 hardware install |
| Virtual-driver install from NSIS | ✅ SetupAPI devnode creation + PnPUtil binding + bounded health verification | 🧪 helper/native tests + installer compilation | 🔐 release-signed driver package required; setup intentionally aborts if Windows rejects it |
| Kernel-policy release signature verification | ✅ `verify-release-signature.ps1` | — | 🔐 Microsoft/production signing process must supply trusted package |
| True-peak output protection | ✅ | 🧪 inter-sample peak tests | 🎧 compare Boom headroom/limiter character |
| Audio host crash recovery/watchdog | ✅ | 🧪 native/desktop build | 🖥️ forced-kill and long-run recovery |
| Clock-drift correction / relay telemetry | ✅ | 🧪 controller/native tests | 🖥️ 60+ minute drift/dropout test |
| Reference A/B analyzer | ✅ alignment, RMS matching, spectral/dynamics/stereo/null metrics | 🧪 Python test suite | 🎧 collect real Boom captures for every reference configuration |
| Mac-only system-wide Volume Booster | N/A | — | Current target is Windows Boom parity |
| Mac remote-control surface | N/A | — | Current target is Windows Boom parity |

## Definition of “100% identical”

PulseFX may only use that phrase for a tested configuration when all of the following are true:

1. The same source is captured losslessly through Boom 3D and PulseFX.
2. Captures are time-aligned and loudness/RMS matched before judging quality.
3. The PulseFX analyzer reports sufficiently small spectral, dynamics, stereo, and residual/null differences for an agreed tolerance.
4. Volume-matched blind listening cannot reliably distinguish the target configuration in the validation set.
5. The corresponding system/device lifecycle tests pass without dropouts, dead routing, unsafe peaks, or recovery failures.
6. The Windows release driver passes kernel-policy signature verification and installs on a normal Secure-Boot-enabled machine without weakening OS security.

The project remains an **integration candidate with remaining feature gaps and release proof pending**. Code and passing unit tests do not establish full feature parity or sound-quality superiority.

## December 2026 reference refresh

The [official feature page](https://www.globaldelight.com/boom/features/) and [product FAQ](https://www.globaldelight.com/boom/) describe newer features and combined effects. Preserve the mutually exclusive spatial renderers (3D Surround, Spatial Stereo, Ambience), but allow Night Mode, Fidelity and pitch alongside them. Bass and clarity now have independent desktop controls. Verify Windows-specific availability and behavior before claiming parity with newer releases, particularly saved complete audio profiles, a 10-band EQ surface, individual virtual-speaker/LFE controls and Transcend. Do not copy proprietary presets, algorithms or assets; characterize audible behavior using controlled captures.


## Verified integration state ? December 14, 2026

The Windows 3.0.0 release adds controls beyond the older 2.3 target. Independent
PulseFX implementations are reviewed individually; this is not a claim that the
proprietary algorithms are identical.

| Windows 3.0 surface | Current PulseFX status |
|---|---|
| Saved complete sound profiles | Implemented; UI loading/rollback/competing-action checks. Unknown restored headphone identity cannot be saved as a misleading model. |
| Individual virtual speaker control | Implemented for wet 5.1/7.1 rendering; native isolated-channel regression. Physical multichannel proof pending. |
| Bass Boost and combined effects | Implemented; Night intensity and smooth release covered at 44.1/48/96 kHz. Listening comparison pending. |
| 10/31-band EQ | Implemented as two editing views over one 31-band engine. |
| L/R balance remembered per output | **Missing.** |
| Strict output device lock | **Missing.** Preferred output currently permits fallback to keep audio flowing. |
| Instant latency adjustment | **Missing.** Interactive Signature policy suspends pitch; it is not a live WASAPI buffer-size control. |
| Default communications-device setup | Manual Windows configuration and safe-stop protection; automated role assignment is not implemented. |
| Cleaner sound / bypass duplicate device enhancements | Physical device enhancement bypass is not verified or claimed. |
| Quick Help | Existing effect descriptions; richer contextual help remains to be reviewed. |
| Automatic audio recovery | Native worker/supervisor and relay failure recovery implemented. Forced process recovery verified; sleep/Bluetooth/long playback remain physical proof gates. |
| Normal Windows installation | User-mode installer/ZIP built without a PulseFX kernel driver. Uses a separately installed signed VB-CABLE endpoint; source is configured and persisted in-app. Production PulseFX kernel-driver signing remains a separate blocker. |

A quiet live probe was interrupted when the user requested care around hearing.
Its physical loopback also included unrelated playback, so no level-matched
quality or latency comparison is accepted from that run. Further generated audio
is paused until the user confirms earphones are removed. Boom 3D comparison,
physical listening preference, and the uninstall-Boom acceptance criterion remain open.
