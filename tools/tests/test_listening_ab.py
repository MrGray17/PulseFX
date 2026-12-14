import math
import random
import sys
import tempfile
import unittest
import json
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import audio_lab
import listening_ab

class ListeningTests(unittest.TestCase):
    def setUp(self):
        self.a=audio_lab.Audio(8000,2,[(0.7*math.sin(i*.1),0.5*math.sin(i*.1)) for i in range(8000)])
    def test_match(self):
        a,b,lag=listening_ab.matched_pair(self.a,audio_lab.gain(self.a,0.4),0)
        self.assertEqual(lag,0)
        self.assertAlmostEqual(audio_lab.rms(audio_lab.flatten(a)),audio_lab.rms(audio_lab.flatten(b)),places=8)
        self.assertLessEqual(max(abs(v) for frame in a.frames for v in frame),0.85)
    def test_silence(self):
        with self.assertRaises(ValueError):
            listening_ab.matched_pair(self.a,audio_lab.gain(self.a,0),0)
    def test_blind_files(self):
        with tempfile.TemporaryDirectory() as root:
            root=Path(root)
            listening_ab.write_pcm24(root/'reference.wav',self.a)
            listening_ab.write_pcm24(root/'candidate.wav',audio_lab.gain(self.a,0.5))
            listening_ab.prepare_pair(root/'reference.wav',root/'candidate.wav',root/'listen',root/'key.json',random.Random(1))
            self.assertEqual(sorted(x.name for x in (root/'listen').iterdir()),['A.wav','B.wav'])
            key=json.loads((root/'key.json').read_text())
            self.assertEqual({key['A'],key['B']},{'reference','candidate'})
            a=audio_lab.read_wav(root/'listen'/'A.wav')
            b=audio_lab.read_wav(root/'listen'/'B.wav')
            self.assertAlmostEqual(audio_lab.rms(audio_lab.flatten(a)),audio_lab.rms(audio_lab.flatten(b)),places=6)
if __name__=='__main__':unittest.main()
