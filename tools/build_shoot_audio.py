"""Synthesizes sample-accurate full-auto spray and tail sounds for Simple Arsenal guns.

For every gun in packs/data/guns/ that can fire in Auto (combat.firingMode == "Auto", or a
SwitchFiringMode ability whose alternateFiringMode == "Auto") this writes:

  packs/RP/sounds/shoot/<id>_spray_v<n>.ogg  maxAmmo + 4 shots laid out at the exact auto RPM, SPRAY_VARIANTS of them
                                             with different per-shot pitch and gain; Bedrock picks one at random
                                             each time the spray starts, so no two bursts sound the same
  packs/RP/sounds/shoot/<id>_end_<k>.ogg     how the spray goes on after it is cut <age k> ms after its latest shot,
                                             one per age the cut can land on (see end_ages), cut from a steady spray
                                             so the earlier shots' reverb is in it too

The script stops the spray on a server tick, so the cut always lands a whole number of ticks (50 ms) after the
spray started: the age of the latest shot at the cut is one of a few values per gun. SoundsUtil counts the shots
it fired and the ticks since the spray started, and plays the end sound of that age (the nearest one when a gun
has more reachable ages than MAX_END_SLICES). Age 0 is a shot fired on the very tick of the cut, its end sound
starts with that shot's crack.

All files bake in the base pitch of the gun's shoot sound (the middle variant's pitch in
sound_definitions.json), so they are meant to be played at pitch 1.0 to keep the RPM exact.

A gun is up to date when all its files exist and are newer than <id>_shoot.ogg, packs/data/guns/<id>.json
and this script, and no end file of an older layout is left. sound_definitions.json is not compared,
tools/build_guns.mjs rewrites it (and packs/BP/scripts/3Lists/SprayEndList.js) from --plan on every run.

Usage:
  python tools/build_shoot_audio.py              build the files of auto guns that are missing or stale
  python tools/build_shoot_audio.py ak47 p90     the same, only for these guns
  python tools/build_shoot_audio.py --force      rebuild the files of every (selected) auto gun
  python tools/build_shoot_audio.py --check      exit 1 if any auto gun's files are missing or stale
  python tools/build_shoot_audio.py --plan       print {id: {periodMs, endAgesMs}} as JSON, builds nothing

Requires numpy, scipy, av (PyAV, decoding) and imageio_ffmpeg (bundled ffmpeg, Vorbis encoding).
"""

import argparse
import hashlib
import json
import math
import re
import subprocess
import sys
from fractions import Fraction
from pathlib import Path

import av
import imageio_ffmpeg
import numpy as np
from scipy.signal import resample_poly

ROOT = Path(__file__).resolve().parent.parent
GUNS_DIR = ROOT / "packs" / "data" / "guns"
SOUND_DEFINITIONS = ROOT / "packs" / "RP" / "sounds" / "sound_definitions.json"
SHOOT_DIR = ROOT / "packs" / "RP" / "sounds" / "shoot"

SR = 48000
CHANNELS = 2
VORBIS_QUALITY = "5"

EXTRA_SHOTS = 4                  # headroom so a full mag dump plus 1-2 ticks of lag never runs dry
ONSET_THRESHOLD = 0.02           # fraction of the peak that counts as the shot's onset
LEAD_IN_SECONDS = 0.0005         # kept before the onset, faded in to avoid a DC pop
SPRAY_VARIANTS = 4               # spray files per gun (~70 KB each), listed in one sound definition
PITCH_JITTER = (0.95, 1.05)      # per-shot humanization (the steady spray the end sounds are cut from keeps shot 0 at 1.0)
PITCH_JITTER_STEPS = 200         # jitter pitches are n / 200, so resampling ratios stay small
GAIN_JITTER = (0.96, 1.04)
TAIL_KNEE_PERIODS = 1.5          # overlapping shots start decaying this many periods after their onset
TAIL_DECAY_PERIODS = 1.0         # time constant of that decay, in periods
TAIL_CUTOFF = 1e-4               # decayed shots are truncated once their envelope drops below this
LIMIT_KNEE = 0.95
LIMIT_CEILING = 0.99
TICK_MS = 50                     # the server tick the spray is started and stopped on
STEADY_SHOTS = 8                 # end sounds are cut after the last of this many shots, with the reverb of the others
MAX_END_SLICES = 24              # at most this many end sounds per gun (~12 KB each), the nearest age is played for the others
END_FADE_SECONDS = 0.002         # anti-click fade-in of an end sound; longer ones are heard as a gap after the cut


# ---------------------------------------------------------------------------------------------
# Data

def load_json(path):
	"""Loads JSON, tolerating // and /* */ comments and trailing commas like Bedrock does."""
	text = path.read_text(encoding="utf-8-sig")
	try:
		return json.loads(text)
	except json.JSONDecodeError:
		pass
	out = []
	i, n = 0, len(text)
	in_string = False
	while i < n:
		c = text[i]
		if in_string:
			out.append(c)
			if c == "\\" and i + 1 < n:
				out.append(text[i + 1])
				i += 1
			elif c == '"':
				in_string = False
		elif c == '"':
			in_string = True
			out.append(c)
		elif text.startswith("//", i):
			while i < n and text[i] != "\n":
				i += 1
			continue
		elif text.startswith("/*", i):
			end = text.find("*/", i + 2)
			i = n if end < 0 else end + 2
			continue
		else:
			out.append(c)
		i += 1
	return json.loads(re.sub(r",(\s*[}\]])", r"\1", "".join(out)))


def auto_rpm(gun):
	combat = gun.get("combat", {})
	if combat.get("firingMode") == "Auto":
		return combat.get("firingRate")
	ability = gun.get("ability") or {}
	if ability.get("type") == "SwitchFiringMode" and ability.get("alternateFiringMode") == "Auto":
		return ability.get("alternateFiringRate")
	return None


def base_pitch(definitions, sound_id):
	"""Pitch of the middle variant of a sound definition (sorted by pitch), 1.0 if unset."""
	entry = definitions.get(sound_id)
	if not entry:
		return 1.0
	pitches = []
	for sound in entry.get("sounds", []):
		pitches.append(float(sound.get("pitch", 1.0)) if isinstance(sound, dict) else 1.0)
	if not pitches:
		return 1.0
	pitches.sort()
	return pitches[len(pitches) // 2]


def auto_guns():
	order = load_json(GUNS_DIR / "_order.json")
	sound_defs = load_json(SOUND_DEFINITIONS)
	definitions = sound_defs.get("sound_definitions", sound_defs)

	guns = []
	for gun_id in order:
		gun = load_json(GUNS_DIR / f"{gun_id}.json")
		rpm = auto_rpm(gun)
		if not rpm:
			continue
		sound_id = (gun.get("shoot") or {}).get("sound", f"firearm.{gun_id}_shoot")
		guns.append({
			"id": gun_id,
			"rpm": float(rpm),
			"max_ammo": int(gun["magazine"]["maxAmmo"]),
			"pitch": base_pitch(definitions, sound_id),
			"source": SHOOT_DIR / f"{gun_id}_shoot.ogg",
			"definition": GUNS_DIR / f"{gun_id}.json",
			"sprays": [SHOOT_DIR / f"{gun_id}_spray_v{v}.ogg" for v in range(SPRAY_VARIANTS)],
		})
		g = guns[-1]
		g["end_ages"] = end_ages(g["rpm"])
		g["ends"] = [SHOOT_DIR / f"{gun_id}_end_{k}.ogg" for k in range(len(g["end_ages"]))]
	return guns


def period_ms(rpm):
	"""Exact time between shots in ms."""
	return Fraction(60000) / Fraction(rpm).limit_denominator(1000)


def end_ages(rpm):
	"""The ages (ms, exact) the latest shot can have when the spray is cut on a tick, at most MAX_END_SLICES of them.

	Shot k plays k periods after the spray started, the cut lands t ticks after it. When t * 50 ms is a whole
	number of periods the cut lands on a shot: age 0 if the script fired that tick's bullet before stopping,
	a whole period if it stopped first. Both are kept.
	"""
	period = period_ms(rpm)
	ages, t = set(), 1
	while t <= 1000:
		age = Fraction(TICK_MS * t) % period
		if age in ages:
			break
		ages.add(age)
		t += 1
	if 0 in ages:
		ages.add(period)
	return pick_ages(sorted(ages), MAX_END_SLICES)


def pick_ages(ages, limit):
	"""`limit` of the sorted ages, so every age is as close as can be to a picked one. 0 and the last are always kept."""
	if len(ages) <= limit:
		return ages
	values = [float(a) for a in ages]

	def picks(radius):
		out, i = [], 0
		while i < len(values):
			j = i
			while j + 1 < len(values) and values[j + 1] - values[i] <= radius:
				j += 1
			out.append(j)
			centre = values[j]
			while i < len(values) and values[i] - centre <= radius:
				i += 1
		return out

	low, high = 0.0, values[-1] - values[0]
	for _ in range(60):
		mid = (low + high) / 2
		chosen = set(picks(mid)) | {0, len(values) - 1}
		if len(chosen) <= limit:
			high = mid
		else:
			low = mid
	return [ages[i] for i in sorted(set(picks(high)) | {0, len(values) - 1})]


def outputs(g):
	return (*g["sprays"], *g["ends"])


def leftovers(g):
	"""Files of this gun from an older layout: the old tails, end sounds past the current count."""
	keep = set(outputs(g))
	old = [SHOOT_DIR / f"{g['id']}_spray.ogg", SHOOT_DIR / f"{g['id']}_tail.ogg", SHOOT_DIR / f"{g['id']}_tail_shot.ogg",
		*SHOOT_DIR.glob(f"{g['id']}_end_*.ogg"), *SHOOT_DIR.glob(f"{g['id']}_spray_v*.ogg")]
	return sorted({path for path in old if path.exists() and path not in keep})


def stale_outputs(g):
	"""The outputs of a gun that are missing or older than any of its inputs, and leftovers of an older layout."""
	inputs = (g["source"], g["definition"], Path(__file__).resolve())
	if not all(path.exists() for path in inputs):
		return list(outputs(g)) + leftovers(g)
	newest = max(path.stat().st_mtime for path in inputs)
	return [path for path in outputs(g) if not path.exists() or path.stat().st_mtime < newest] + leftovers(g)


# ---------------------------------------------------------------------------------------------
# Audio I/O

def decode(path):
	"""Decodes an audio file to float64 (channels, samples) at SR, stereo."""
	resampler = av.AudioResampler(format="fltp", layout="stereo", rate=SR)
	chunks = []

	def collect(frames):
		if frames is None:
			return
		if not isinstance(frames, list):
			frames = [frames]
		for frame in frames:
			chunks.append(frame.to_ndarray().reshape(CHANNELS, -1))

	with av.open(str(path)) as container:
		stream = container.streams.audio[0]
		for frame in container.decode(stream):
			frame.pts = None
			collect(resampler.resample(frame))
	collect(resampler.resample(None))

	if not chunks:
		raise RuntimeError(f"{path} decoded to no audio")
	return np.concatenate(chunks, axis=1).astype(np.float64)


def encode(path, audio):
	"""Encodes (channels, samples) float audio to an Ogg Vorbis file at SR."""
	pcm = np.ascontiguousarray(audio.T.astype("<f4")).tobytes()
	cmd = [
		imageio_ffmpeg.get_ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y",
		"-f", "f32le", "-ar", str(SR), "-ac", str(CHANNELS), "-i", "pipe:0",
		"-c:a", "libvorbis", "-q:a", VORBIS_QUALITY, str(path),
	]
	result = subprocess.run(cmd, input=pcm, capture_output=True)
	if result.returncode != 0:
		raise RuntimeError(f"ffmpeg failed writing {path}:\n{result.stderr.decode(errors='replace')}")


# ---------------------------------------------------------------------------------------------
# Signal processing

def raised_cosine(n):
	"""n gains rising smoothly from 0 towards 1."""
	if n <= 0:
		return np.ones(0)
	return 0.5 - 0.5 * np.cos(np.pi * np.arange(n) / n)


def trim_leading_silence(audio):
	envelope = np.max(np.abs(audio), axis=0)
	peak = envelope.max()
	if peak <= 0:
		raise RuntimeError("source shot is silent")
	onset = int(np.argmax(envelope > ONSET_THRESHOLD * peak))
	lead = int(round(LEAD_IN_SECONDS * SR))
	start = max(0, onset - lead)
	audio = audio[:, start:].copy()
	fade = min(lead, audio.shape[1])
	audio[:, :fade] *= raised_cosine(fade)
	return audio


def repitch(audio, ratio):
	"""Plays audio `ratio` times faster (shorter and higher), like Bedrock's pitch."""
	if abs(ratio - 1.0) <= 1e-4:
		return audio
	frac = Fraction(ratio).limit_denominator(1000)
	# Output length is input * up / down = input / ratio.
	return resample_poly(audio, frac.denominator, frac.numerator, axis=1)


def soft_limit(audio):
	"""Leaves everything up to LIMIT_KNEE untouched and bends the rest smoothly towards LIMIT_CEILING."""
	magnitude = np.abs(audio)
	over = magnitude > LIMIT_KNEE
	if not over.any():
		return audio
	room = LIMIT_CEILING - LIMIT_KNEE
	limited = audio.copy()
	limited[over] = np.sign(audio[over]) * (LIMIT_KNEE + room * np.tanh((magnitude[over] - LIMIT_KNEE) / room))
	return limited


def rng_for(seed_text):
	seed = int.from_bytes(hashlib.sha256(seed_text.encode("utf-8")).digest()[:8], "little")
	return np.random.default_rng(seed)


def build_spray(shot, gun_id, rpm, count, variant=None):
	"""`count` shots at the exact rate. variant=None is the steady reference (shot 0 at pitch 1), a number one of the sprays."""
	period = 60.0 / rpm
	rng = rng_for(gun_id if variant is None else f"{gun_id}#spray{variant}")

	low = math.ceil(PITCH_JITTER[0] * PITCH_JITTER_STEPS)
	high = math.floor(PITCH_JITTER[1] * PITCH_JITTER_STEPS)
	variants = {}

	knee = int(round(TAIL_KNEE_PERIODS * period * SR))
	tau = TAIL_DECAY_PERIODS * period * SR
	cutoff = knee + int(math.ceil(tau * math.log(1.0 / TAIL_CUTOFF)))

	layout = []
	for i in range(count):
		if i == 0 and variant is None:
			step, gain = PITCH_JITTER_STEPS, 1.0
		else:
			step = int(rng.integers(low, high + 1))
			gain = float(rng.uniform(*GAIN_JITTER))
		if step not in variants:
			variants[step] = repitch(shot, step / PITCH_JITTER_STEPS)
		sound = variants[step]

		if i < count - 1 and sound.shape[1] > knee:
			sound = sound[:, :min(sound.shape[1], cutoff)].copy()
			sound[:, knee:] *= np.exp(-np.arange(sound.shape[1] - knee) / tau)

		layout.append((int(round(i * period * SR)), gain, sound))

	length = max(start + sound.shape[1] for start, _, sound in layout)
	mix = np.zeros((CHANNELS, length))
	for start, gain, sound in layout:
		mix[:, start:start + sound.shape[1]] += gain * sound
	return soft_limit(mix)


def build_ends(shot, gun_id, rpm, ages):
	"""For each age, a steady spray of STEADY_SHOTS from `age` ms after its last shot on, faded in.

	The spray is made like the real one (same humanization and tail decay), so the end sound carries on the reverb
	of the shots before it. Age 0 starts on the last shot's lead-in, which is faded in already, and keeps its crack.
	"""
	steady = build_spray(shot, gun_id, rpm, STEADY_SHOTS)
	last = int(round((STEADY_SHOTS - 1) * 60.0 / rpm * SR))
	ends = []
	for age in ages:
		end = steady[:, last + int(round(float(age) * SR / 1000)):].copy()
		fade = min(int(round((END_FADE_SECONDS if age > 0 else LEAD_IN_SECONDS) * SR)), end.shape[1])
		end[:, :fade] *= raised_cosine(fade)
		ends.append(end)
	return ends


# ---------------------------------------------------------------------------------------------
# Main

def print_table(rows):
	headers = ["gun", "file", "RPM", "period ms", "shots", "duration s", "peak"]
	widths = [max(len(h), *(len(r[i]) for r in rows)) for i, h in enumerate(headers)]
	line = lambda cells: "  ".join(c.ljust(w) if i < 2 else c.rjust(w) for i, (c, w) in enumerate(zip(cells, widths)))
	print(line(headers))
	print("  ".join("-" * w for w in widths))
	for row in rows:
		print(line(row))


def check(guns):
	bad = [path for g in guns for path in stale_outputs(g)]
	for path in bad:
		print(f"{'stale' if path.exists() else 'missing'}: {path.relative_to(ROOT).as_posix()}", file=sys.stderr)
	if bad:
		print(f"{len(bad)} spray/end file(s) missing or stale; run python tools/build_shoot_audio.py", file=sys.stderr)
		return 1
	print(f"All spray/end files up to date for {len(guns)} auto gun(s): {', '.join(g['id'] for g in guns)}")
	return 0


def plan(guns):
	"""What tools/build_guns.mjs needs to write sound_definitions.json and SprayEndList.js."""
	print(json.dumps({g["id"]: {
		"periodMs": float(period_ms(g["rpm"])),
		"sprays": [path.stem for path in g["sprays"]],
		"endAgesMs": [round(float(age), 4) for age in g["end_ages"]],
	} for g in guns}))
	return 0


def build(guns, force):
	todo = guns if force else [g for g in guns if stale_outputs(g)]
	if not todo:
		print(f"All {len(guns)} auto gun(s) already up to date")
		return 0
	rows = []
	for g in todo:
		if not g["source"].exists():
			raise FileNotFoundError(f"missing source shot {g['source'].relative_to(ROOT).as_posix()}")
		shot = repitch(trim_leading_silence(decode(g["source"])), g["pitch"])
		count = g["max_ammo"] + EXTRA_SHOTS
		period_ms = f"{60000.0 / g['rpm']:.2f}"
		rpm = f"{g['rpm']:g}"

		for v, path in enumerate(g["sprays"]):
			spray = build_spray(shot, g["id"], g["rpm"], count, variant=v)
			encode(path, spray)
			rows.append([g["id"], path.name, rpm, period_ms, str(count),
				f"{spray.shape[1] / SR:.3f}", f"{np.abs(spray).max():.3f}"])

		for path, age, end in zip(g["ends"], g["end_ages"], build_ends(shot, g["id"], g["rpm"], g["end_ages"])):
			encode(path, end)
			rows.append([g["id"], path.name, rpm, period_ms, f"age {float(age):.1f}",
				f"{end.shape[1] / SR:.3f}", f"{np.abs(end).max():.3f}"])
		for path in leftovers(g):
			path.unlink()
			print(f"removed {path.relative_to(ROOT).as_posix()}", file=sys.stderr)

		print(f"built {g['id']} (base pitch {g['pitch']:g})", file=sys.stderr)

	print_table(rows)
	print(f"Built {len(todo)} of {len(guns)} auto gun(s): {', '.join(g['id'] for g in todo)}")
	return 0


def main():
	parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
	parser.add_argument("guns", nargs="*", help="only these auto guns (default: all)")
	parser.add_argument("--check", action="store_true", help="exit 1 if any auto gun's spray/end files are missing or stale")
	parser.add_argument("--force", action="store_true", help="rebuild even if the files are up to date")
	parser.add_argument("--plan", action="store_true", help="print the period and end ages of every (selected) auto gun as JSON")
	args = parser.parse_args()

	guns = auto_guns()
	if not guns:
		print("No auto-capable guns found in packs/data/guns/", file=sys.stderr)
		return 1
	if args.guns:
		known = {g["id"] for g in guns}
		unknown = [gun_id for gun_id in args.guns if gun_id not in known]
		if unknown:
			print(f"Not auto-capable guns in packs/data/guns/: {', '.join(unknown)}. Known: {', '.join(sorted(known))}", file=sys.stderr)
			return 1
		guns = [g for g in guns if g["id"] in args.guns]
	if args.plan:
		return plan(guns)
	return check(guns) if args.check else build(guns, args.force)


if __name__ == "__main__":
	sys.exit(main())
