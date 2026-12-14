# Background engine lifecycle (Windows)

The interface is a client, not the parent owner of DSP. A native supervisor launches a native worker; the worker owns the existing WASAPI relay and control state. Closing or crashing Electron does not signal either native process. Reopening the UI reconnects over a per-session named pipe and reconciles acknowledged controls. The worker stores a bounded, atomically replaced command journal in `%LOCALAPPDATA%\PulseFX\engine-v1.commands`. Audio session PIDs are not persisted. The journal contains native filter coefficients, not just a reference to an online headphone catalog.

The pipe uses a protected DACL granting access only to the current Windows user and SYSTEM; remote clients are rejected. Other same-user applications are within the trust boundary. The pipe is not a sandbox or defense against malware running as that user. One supervisor and worker per Windows user are allowed; concurrent logon sessions for the same account are not supported. No elevated service, firewall exception, or unsigned-driver bypass is used.

- Normal close: Electron exits; audio engine stays running. Global Electron hotkeys and tray controls are unavailable until the UI is reopened.
- Master processing off: the native relay remains active and passes dry audio through.
- Explicit Stop engine and close: the worker refuses shutdown if any Windows default playback role is still routed to a PulseFX virtual endpoint. Select a real playback device first, including communications default. This avoids silently dropping routed audio; it does not silently rewrite Windows defaults. An application with explicit per-app virtual routing may also need to be switched manually.
- Opt-in Windows startup: from Settings, enable native login startup. This launches the supervisor only, using the configured virtual endpoint name if present. Disable startup before uninstalling or moving a portable build. A stopped engine restarts at the next enabled login or when you open the controller again.
- Worker crash: supervisor restarts it with bounded backoff and reloads the last persisted controls. Audio may be briefly interrupted during recovery. A supervisor crash is not automatically repaired without a new controller launch or next login.
- Uninstall/upgrade: select physical output, disable startup, explicitly stop the engine and close the UI before running setup. The installer refuses removal when it detects the current user's engine; other logged-on users must stop their own engine first.

## Verification

Run the Windows CI smoke test `windows/host/background_host_smoke.ps1` with the built host. It checks reconnect across client disconnection, duplicate supervisor prevention, forced worker termination and state restoration, and explicit stop. It uses an intentionally absent virtual endpoint, so it does **not** establish uninterrupted physical audio.

On real Windows hardware with a trusted compatible endpoint: play a familiar local audio file, enable processing, close the interface, verify no Electron processes remain, and confirm the processed sound continues. Reopen the UI and confirm the controls. Repeat after a forced worker crash, logoff/login, sleep/resume, Bluetooth switching and physical-device fallback. Test explicit stop after switching defaults. Do not infer actual sound quality or seamless recovery from protocol tests.
