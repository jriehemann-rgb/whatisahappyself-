#!/usr/bin/env python3
"""Cuts the street recordings into loops and single sounds: usage: street.py <samples dir> <out dir>

Loops carry .15 s of themselves on both ends; js/audio.js loops between .15 s and end - .15 s, so codec padding never clicks.
"""
import os, subprocess, sys, tempfile
import numpy as np, soundfile as sf
from scipy import signal
SR, SRC, OUT = 44100, sys.argv[1], sys.argv[2]; A = SRC + '/s_sounds-for-focus/package/audio/'; B = SRC + '/s_media-cut-workbench-sounds-sfx/package/audio/'; os.makedirs(OUT, exist_ok=True); rng = np.random.default_rng(5)
cut = lambda x, k, f, n=2: signal.sosfilt(signal.butter(n, f, k, fs=SR, output='sos'), x, axis=0)
rms = lambda x: np.sqrt((x ** 2).mean()) + 1e-9


def rd(f, a=0, b=None):
    with tempfile.NamedTemporaryFile(suffix='.wav') as t: subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f, '-ac', '2', '-ar', str(SR), '-c:a', 'pcm_f32le', t.name], check=True); x, _ = sf.read(t.name, always_2d=True)
    return x[int(a * SR):int(b * SR) if b else None]


def wr(n, x, lv, kb=64, mono=False):
    x = x / (rms(x) if lv < 0 else np.abs(x).max()) * (10 ** (lv / 20) if lv < 0 else lv); x = np.tanh(x * .95) if np.abs(x).max() > .97 else x; p = f'{OUT}/{n}'; sf.write(p + '.wav', x, SR); subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', p + '.wav', '-c:a', 'libmp3lame', '-b:a', f'{kb}k', *(['-ac', '1'] if mono else []), '-map_metadata', '-1', p + '.mp3'], check=True); os.remove(p + '.wav'); print(f'{n:9s} {len(x) / SR:5.1f}s {os.path.getsize(p + ".mp3") / 1e3:.0f}kB')


def loop(x, L, xf=1.5):
    """seamless: the end is cross-faded into what comes before the start"""
    n, f = int(L * SR), int(xf * SR); y = x[f:f + n].copy(); w = np.linspace(0, 1, f)[:, None]; y[-f:] = y[-f:] * np.cos(w * np.pi / 2) + x[:f] * np.sin(w * np.pi / 2); e = int(.15 * SR); return np.concatenate([y[-e:], y, y[:e]])


def level(x, t=1.2):
    """ride the fader so that no single car sticks out of a bed"""
    e = signal.fftconvolve((x ** 2).mean(1), np.ones(int(t * SR)) / t / SR, 'same') ** .5 + 1e-4; return x * (np.median(e) / e)[:, None] ** .75


def canyon(x, sec=2.6, far=.75, seed=1):
    """between tall fronts: a flutter of hard echoes and a long dark tail"""
    r = np.random.default_rng(seed); n = int(sec * SR); t = np.arange(n) / SR; ir = cut(r.standard_normal((n, 2)), 'low', 2200) * np.exp(-t * 2.6)[:, None] * np.minimum(1, t / .05)[:, None]; ir /= np.sqrt((ir ** 2).sum(0))
    for k in range(1, 9): ir[int((k * .061 + r.uniform(0, .012)) * SR), k % 2] += .55 * .72 ** k
    w = np.stack([signal.fftconvolve(x[:, k], ir[:, k]) for k in (0, 1)], 1); d = np.zeros_like(w); d[:len(x)] = x; return d * (1 - far) + w * far


fade = lambda x, a, b: x * np.minimum(1, np.minimum(np.arange(len(x)) / (a * SR), (len(x) - np.arange(len(x))) / (b * SR)))[:, None]
# --- beds
st, cr = level(rd(A + 'urban/busy-street.mp3', 20, 68)), level(rd(A + 'urban/crowd.mp3', 8, 56)); m = min(len(st), len(cr)); bed = st[:m] / rms(st) + .16 * cut(cr[:m], 'low', 2500) / rms(cr); wr('city', loop(cut(bed, 'high', 55), 42, 3), -21, 72)
wr('roll', loop(level(rd(A + 'urban/highway.mp3', 30, 48), .8), 14), -18, 48, True)
wr('rain', loop(level(rd(A + 'rain/light-rain.mp3', 20, 44)), 20), -20, 72); wr('roof', loop(rd(A + 'rain/rain-on-car-roof.mp3'), 8.2, 1.2), -19, 80)
# --- single sounds
s = rd(A + 'urban/ambulance-siren.mp3', 0, 20.5); wr('siren', fade(canyon(cut(cut(s, 'high', 350), 'low', 3200), far=.7), 1.5, 3), -22, 56); wr('siren2', fade(cut(rd(A + 'urban/ambulance-siren.mp3', 7.2, 13), 'high', 300), .05, 1.2), -17, 56, True)
sub = rd(A + 'places/subway-station.mp3'); e = np.array([rms(sub[i:i + SR]) for i in range(0, len(sub) - SR, SR // 2)]); k = int(e.argmax() * SR / 2); wr('subway', fade(cut(cut(sub[max(0, k - 6 * SR):k + 7 * SR], 'low', 420, 3), 'high', 32), 3, 4), -17, 40, True)
th = rd(A + 'rain/thunder.mp3'); e = np.array([rms(cut(th, 'low', 300)[i:i + SR // 2]) for i in range(0, len(th) - SR, SR // 4)]); got = []
for i in np.argsort(-e):
    t = i / 4
    if all(abs(t - g) > 9 for g in got) and t < len(th) / SR - 7: got.append(t)
    if len(got) == 2: break
for i, t in enumerate(got): wr(f'thunder{i + 1}', fade(rd(A + 'rain/thunder.mp3', max(0, t - .8), t + 8), .08, 3), -18, 56)
# wipers: one stroke out, one stroke back
w = cut(rd(A + 'things/windshield-wipers.mp3'), 'high', 90); e = np.array([rms(w[i:i + 2205]) for i in range(0, len(w) - 2205, 2205)]); pk = signal.find_peaks(e, distance=9, prominence=.008)[0]; print('wiper peaks', (pk * .05).round(2)); d = np.diff(pk); c = pk[1:-2][np.argsort(-e[pk[1:-2]])[:1]][0]; nx = pk[list(pk).index(c) + 1]
for n, q in (('wipe1', c), ('wipe2', nx)): wr(n, fade(w[int((q * .05 - .30) * SR):int((q * .05 + .42) * SR)], .05, .12), .6, 56, True)
# old steel door: latch and hinge from the recordings, the weight of the door underneath
def thud(f, t, k=18): u = np.arange(int(t * SR)) / SR; return (np.sin(2 * np.pi * (f * u + f * .5 * .02 * (1 - np.exp(-u / .02)))) * np.exp(-u * k))[:, None] * [1, 1]
def put(y, x, at, g=1): a = int(at * SR); y[a:a + len(x)] += x[:max(0, len(y) - a)] * g
y = np.zeros((int(.9 * SR), 2)); put(y, rd(B + '149-door-open.wav'), .02, .9); put(y, cut(rd(B + '147-door-open.wav'), 'high', 300), .12, .45); wr('dooro', y, .6, 56, True)
y = np.zeros((int(.9 * SR), 2)); put(y, rd(B + '152-door-close.wav'), .05, 1); put(y, cut(rd(B + '150-door-close.wav'), 'low', 2500), .05, .7); put(y, thud(74, .35), .055, .55); nz = cut(rng.standard_normal((int(.25 * SR), 2)), 'band', [1400, 5200]) * np.exp(-np.arange(int(.25 * SR)) / SR * 22)[:, None]; put(y, nz, .09, .10); wr('doorc', canyon(y, .8, .25), .85, 64, True)
sk = rd(B + '175-tire-screech.wav', .25, 2.2); wr('skid', loop(level(cut(sk, 'high', 350), .3), 1.3, .35), -18, 56, True)
# --- made here: horns of the time (two notes, buzzing diaphragm, sheet-metal trumpet), suspension, relay
def horn(fs, t, lo, hi, dr):
    u = np.arange(int(t * SR)) / SR; y = 0
    for i, f in enumerate(fs): p = f * (1 + .012 * np.exp(-u * 30)) * (1 + .0012 * np.sin(2 * np.pi * 5.3 * u + i)); ph = np.cumsum(p) / SR; b = np.tanh(dr * (np.sin(2 * np.pi * ph) + .45 * np.sin(4 * np.pi * ph + .6)) + .3 * rng.standard_normal(len(u)) * .2); y = y + b
    y = cut(cut(y, 'high', lo), 'low', hi); b, a = signal.iirpeak(1150, 1.2, SR); y = y + 1.6 * signal.lfilter(b, a, y); b, a = signal.iirpeak(2450, 2, SR); y = y + .9 * signal.lfilter(b, a, y); y *= np.minimum(1, u / .018) * np.minimum(1, (t - u) / .05); return (y / np.abs(y).max())[:, None] * [1, 1]
for n, f, t, lo, hi, dr in (('horn1', (349, 440), .62, 260, 5200, 3), ('horn2', (415, 523), .34, 300, 5600, 3.4), ('horn3', (392, 494), 1.5, 260, 5000, 3.2), ('hornt', (147, 185, 220), 1.1, 110, 3600, 4)): wr(n, canyon(horn(f, t, lo, hi, dr), 1.6, .30, 3), .8, 64)
wr('honk', loop(horn((392, 494), 2.2, 260, 4600, 3), 1.2, .3), -14, 64, True)
def creak(seed, f0, t):
    """stick and slip of a dry leaf spring: a train of ticks that speeds up, ringing in the metal"""
    r = np.random.default_rng(seed); n = int(t * SR); x = np.zeros(n); p = 0.
    while p < n: u = p / n; x[int(p)] = r.uniform(.5, 1) * np.sin(np.pi * u) ** .7; p += SR / (f0 * (1 + .5 * np.sin(np.pi * u)) * r.uniform(.93, 1.07))
    y = 0
    for f, q, g in ((430, 14, 1), (910, 18, .8), (1480, 20, .45), (2350, 16, .25)): b, a = signal.iirpeak(f * r.uniform(.9, 1.1), q, SR); y = y + g * signal.lfilter(b, a, x)
    return (y / np.abs(y).max())[:, None] * [1, 1]
for i, (f, t) in enumerate(((58, .34), (83, .26), (47, .5))): wr(f'creak{i + 1}', creak(i + 2, f, t), .6, 48, True)
for i, f in enumerate((62, 78)): y = np.zeros((int(.4 * SR), 2)); put(y, thud(f, .38, 16), 0, .8); put(y, cut(rng.standard_normal((int(.12 * SR), 2)), 'low', 900) * np.exp(-np.arange(int(.12 * SR)) / SR * 45)[:, None], 0, .5); wr(f'bump{i + 1}', y, .8, 48, True)
for i, g in enumerate((1, .75)): y = np.zeros((int(.09 * SR), 2)); u = np.arange(len(y)) / SR; y += (np.sin(2 * np.pi * (2100 - 500 * i) * u) * np.exp(-u * 260) + .6 * np.sin(2 * np.pi * 860 * u) * np.exp(-u * 150))[:, None]; y[:200] += rng.standard_normal((200, 2)) * .5; wr(f'relay{i + 1}', y, .5 * g, 48, True)
