"""The reporter's voice. Reads lines.json with Kokoro, an open speech model (Apache 2.0), and packs the lines
into src/voice/a.bin and b.bin: a line of JSON that lists them with their sizes in bytes, then the lines as Ogg Opus.

  pip install kokoro-onnx soundfile        (and ffmpeg with libopus)
  Model files: github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0
  python make.py <folder with kokoro-v1.0.onnx and voices-v1.0.bin>
"""
import json, pathlib, subprocess, sys, tempfile
import soundfile as sf
from kokoro_onnx import Kokoro

HERE = pathlib.Path(__file__).resolve().parent.parent / "src" / "voice"
VOICE, SPEED, BITS = "af_heart", {"funny": 1.04, "serious": 1.0}, "16k"
# Without rumble, a little nearer and more even, as a hand microphone sounds, and as loud as speech on television.
SOUND = "silenceremove=start_periods=1:start_threshold=-50dB,highpass=f=85,equalizer=f=3200:t=q:w=1:g=2,acompressor=threshold=-22dB:ratio=3:attack=8:release=140:makeup=2,loudnorm=I=-17:TP=-2:LRA=7,aresample=48000"

model = pathlib.Path(sys.argv[1])
kokoro = Kokoro(str(model / "kokoro-v1.0.onnx"), str(model / "voices-v1.0.bin"))
parts, seconds = [([], bytearray())], 0
with tempfile.TemporaryDirectory() as tmp:
    for tone, lines in json.loads(pathlib.Path(__file__).with_name("lines.json").read_text()).items():
        for key, texts in lines.items():
            for i, text in enumerate(texts):
                sound, rate = kokoro.create(text, voice=VOICE, speed=SPEED[tone], lang="en-us")
                sf.write(f"{tmp}/a.wav", sound, rate)
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f"{tmp}/a.wav", "-af", SOUND, "-ac", "1", "-c:a", "libopus", "-b:a", BITS, "-application", "voip", "-frame_duration", "60", "-map_metadata", "-1", "-fflags", "+bitexact", f"{tmp}/a.ogg"], check=True)
                ogg = pathlib.Path(f"{tmp}/a.ogg").read_bytes()
                if len(parts[-1][1]) + len(ogg) > 185_000: parts.append(([], bytearray()))  # a file in the repository is at most 200,000 bytes
                parts[-1][0].append([f"{tone}/{key}{i}", len(ogg)]); parts[-1][1].extend(ogg); seconds += len(sound) / rate
for name, (index, body) in zip("ab", parts, strict=True):
    out = json.dumps(index, separators=(",", ":")).encode() + b"\n" + body
    (HERE / f"{name}.bin").write_bytes(out)
    print(name, len(index), "lines", len(out), "bytes")
print(round(seconds), "seconds of speech")
