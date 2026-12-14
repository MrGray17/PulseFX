#!/usr/bin/env python3
"""Prepare aligned, RMS-matched blinded audio pairs. No quality claim is made."""
from __future__ import annotations
import argparse
import json
import math
import random
import wave
from pathlib import Path
import audio_lab

def matched_pair(reference: audio_lab.Audio, candidate: audio_lab.Audio, max_alignment_seconds: float = 0.75):
    a,b,lag=audio_lab.align_and_trim(reference,candidate,max_alignment_seconds)
    ar=audio_lab.rms(audio_lab.flatten(a))
    br=audio_lab.rms(audio_lab.flatten(b))
    if not math.isfinite(ar) or not math.isfinite(br) or min(ar,br)<1e-6:
        raise ValueError("Both captures must contain finite, audible audio.")
    # Attenuate to the quieter RMS, then reserve the same extra headroom for both.
    target=min(ar,br)
    a=audio_lab.gain(a,target/ar)
    b=audio_lab.gain(b,target/br)
    peak=max(max(abs(x) for frame in a.frames for x in frame),max(abs(x) for frame in b.frames for x in frame))
    safety=min(1.0,0.85/max(peak,1e-12))
    return audio_lab.gain(a,safety),audio_lab.gain(b,safety),lag

def write_pcm24(path: Path, audio: audio_lab.Audio):
    with wave.open(str(path),'wb') as wav:
        wav.setnchannels(audio.channels)
        wav.setsampwidth(3)
        wav.setframerate(audio.sample_rate)
        raw=bytearray()
        for frame in audio.frames:
            for sample in frame:
                value=round(max(-1.0,min(1.0,sample))*8388607)
                raw.extend(value.to_bytes(3,'little',signed=True))
        wav.writeframes(raw)

def prepare_pair(reference: Path,candidate: Path,output: Path,key: Path,rng=None):
    if output.exists() or key.exists():
        raise FileExistsError("Choose a new listening folder and a new answer-key path.")
    if output.resolve() in key.resolve().parents:
        raise ValueError("Store the answer key outside the listening folder.")
    a,b,lag=matched_pair(audio_lab.read_wav(reference),audio_lab.read_wav(candidate))
    rng=rng or random.SystemRandom()
    options=[('reference',a),('candidate',b)]
    rng.shuffle(options)
    output.mkdir(parents=True)
    for label,(_,audio) in zip(('A','B'),options):
        write_pcm24(output/(label+'.wav'),audio)
    with key.open('x',encoding='utf-8') as file:
        json.dump({'A':options[0][0],'B':options[1][0],'alignment_lag_frames':lag,
                   'sample_rate':a.sample_rate,'frames':len(a.frames),
                   'matching':'RMS attenuation only; not a perceptual loudness model'},file,indent=2)
    print('Prepared A.wav and B.wav. Record your preference before opening the answer key.')

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('reference',type=Path);p.add_argument('candidate',type=Path)
    p.add_argument('output',type=Path);p.add_argument('--key',type=Path,required=True)
    args=p.parse_args()
    prepare_pair(args.reference,args.candidate,args.output,args.key)
if __name__=='__main__':main()
