# Compare Boom 3D and PulseFX

## Capture

Use your own legal music files or the deterministic probes. Record the **same** excerpt from the physical playback endpoint using a trusted WASAPI loopback recorder, with matching sample rate, channel layout, device, and Windows volume. Disable other enhancements. Save stereo PCM WAV (not MP3 or floating-point WAV). Do not normalize or resample the captures. Keep the listening volume comfortable. Restore your normal physical default playback device if routing fails.

Capture Boom alone, then PulseFX alone, then clean bypass. Record the software versions, exact PulseFX commit, headphone model, settings and hardware. Try vocals, bass-heavy music, acoustic instruments and transient-heavy tracks. Use more than one clip.

## Measure and listen

From the repository root:

```powershell
python tools/audio_lab.py boom.wav pulsefx.wav --json
python tools/listening_ab.py boom.wav pulsefx.wav listen-01 --key key-01.json
```

The tool aligns the recordings and attenuates both to the quieter RMS with shared sample-peak headroom. This is not a perceptual loudness standard or a true-peak guarantee. Check the automatic alignment and listen for residual level differences before judging. Play only the anonymously labeled A.wav and B.wav with all audio enhancements disabled. Do not inspect the key until after writing down a preference, confidence, and reason (bass, vocal clarity, spatial image, fatigue, or no preference). Repeat with new clips and randomized keys. Do not infer statistical significance from one trial.

For effect-level characterization:

```powershell
python tools/boom_probe.py reference/probes
python tools/boom_characterize.py characterize reference/probes reference/boom --output boom.json
python tools/boom_characterize.py characterize reference/probes reference/pulsefx --output pulsefx.json
python tools/boom_characterize.py compare boom.json pulsefx.json --output comparison.json
```

Place the corresponding stereo captures with the same probe filenames into each capture directory. If a virtual endpoint does not accept 5.1/7.1, record that limitation; do not substitute a stereo file and claim multichannel parity.

Use the measurements to identify tuning targets, not as a standalone preference score. Measure hardware stability separately using WINDOWS_VALIDATION.md.
