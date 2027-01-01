#!/usr/bin/env python3
"""Plays and mixes the radio's songs: songs.json -> assets/radio/*.mp3

usage: render.py <General MIDI soundfont> <out dir> [song name ...]
needs fluidsynth, ffmpeg, and numpy scipy soundfile mido pyloudnorm
"""
import json, os, random, subprocess, sys, tempfile, zlib
import mido, numpy as np, pyloudnorm, soundfile as sf
from scipy import signal
SR = 44100
Q = {'m9': [3, 7, 10, 14], 'M9': [4, 7, 11, 14], '13': [4, 9, 10, 14], 'b9': [4, 8, 10, 13], 'h7': [3, 6, 10, 12], 'm7': [3, 7, 10, 12], '69': [4, 7, 9, 14]}
TRI = {'m9': [0, 3, 7, 10], 'M9': [0, 4, 7, 9], '13': [0, 4, 7, 10], 'b9': [0, 4, 7, 10], 'h7': [0, 3, 6, 10], 'm7': [0, 3, 7, 10], '69': [0, 4, 7, 9]}
SCALE = {'m9': [0, 2, 3, 5, 7, 9, 10], 'M9': [0, 2, 4, 6, 7, 9, 11], '13': [0, 2, 4, 5, 7, 9, 10], 'b9': [0, 1, 4, 5, 7, 8, 10], 'h7': [0, 2, 3, 5, 6, 8, 10], 'm7': [0, 2, 3, 5, 7, 9, 10], '69': [0, 2, 4, 7, 9]}
# instrument: program, level, pan, highpass, lowpass, reverb send, feel (seconds behind the beat)
I = {'sax': (66, -17.5, .08, 110, 9000, .22, .018), 'mtp': (59, -18.5, .10, 200, 9500, .26, .016), 'pnl': (0, -19, -.18, 90, 12000, .18, .006), 'pno': (0, -25, -.24, 120, 9000, .16, .004), 'ep': (4, -23, -.16, 110, 7000, .16, .006),
     'vibe': (11, -22, .26, 180, 9000, .26, .010), 'str': (48, -26, .0, 180, 8000, .34, 0), 'hst': (48, -21.5, .0, 250, 12000, .32, 0), 'brs': (61, -21, .18, 150, 9500, .22, .004), 'org': (17, -24, -.26, 110, 7000, .16, .004),
     'gtr': (27, -27, .38, 220, 8000, .10, .002), 'syn': (81, -24, .14, 200, 7500, .14, 0), 'clav': (7, -28, -.38, 250, 8000, .08, 0), 'ub': (32, -18, 0, 38, 4500, .05, .004), 'eb': (33, -17.5, 0, 36, 3800, .02, .004)}
DR = {'kick': (-18.5, 0, 32, 9000, .015), 'snare': (-20, .03, 110, 13000, .12), 'hat': (-32, .22, 3000, 16000, .05), 'ride': (-29.5, .28, 700, 15000, .10), 'perc': (-29, -.34, 250, 14000, .14), 'crash': (-32, -.2, 500, 15000, .2)}


class Song:
    def __init__(s, t):
        s.t, s.r = t, random.Random(zlib.crc32(t['n'].encode())); s.step = 60 / t['bpm'] / 4; s.jazz = bool(t.get('jz')); s.ev, s.ctl, s.dr, s.duck = {}, {}, {}, []
        s.sec = 64 * s.step; s.form = t['form2']; s.dur = s.sec * len(s.form)

    def at(s, x):
        f = int(x // 1); return (x + ((s.t['sw'] - .5) * 2 if f % 2 and x < f + .5 else 0)) * s.step

    def note(s, ins, t, n, d, v):
        if d > .02: s.ev.setdefault(ins, []).append((max(0, t), int(n), d, max(8, min(124, int(v)))))

    def hit(s, grp, t, n, v, kit=0):
        s.dr.setdefault((grp, kit), []).append((max(0, t + s.r.gauss(0, .0035)), n, .25, max(6, min(124, int(v * s.r.uniform(.9, 1.08))))))
        if grp == 'kick': s.duck.append((t, v / 110))

    # --- lead lines: phrases breathe, long notes swell, the first note of a phrase is scooped
    def lead(s, ins, L, o, vel=1, chorus=0):
        P = span(L); I_ = I[ins]; wind = ins in ('sax', 'mtp'); last = -9
        for k in range(0, 64, P):
            for e in L:
                st, N, d = e[0] + k, e[1], e[2]; v = e[3] if len(e) > 3 else 1; t = o + s.at(st) + I_[6] + s.r.gauss(0, .007); D = min(d * s.step * (1.04 if wind and d < 2 else .97), 64 * s.step - s.at(st)); top = max(N)
                vel_ = (74 + (top - 70) * .7 + (7 if int(st) % 8 == 0 else 0) + (5 if int(st) % 2 else 0) * s.jazz + s.r.gauss(0, 4)) * vel * (.75 + .25 * v)
                for i, n in enumerate(sorted(N)): s.note(ins, t + i * s.r.uniform(0, .006), n, D, vel_ - (0 if n == top else 7))
                if wind and len(N) == 1:
                    C = s.ctl.setdefault(ins, [])
                    if st - last > 2.5 or (d >= 3 and s.r.random() < .5): C += [(t - .004 + x * .012, 'b', -int((1 - x / 7) ** 1.4 * 3300)) for x in range(8)]
                    elif s.r.random() < .16 and d >= 2: s.note(ins, t - .055, N[0] - 1, .06, vel_ * .7)
                    if D > .45: C += [(t, 'c', 1, 0), (t, 'c', 11, 100)] + [(t + D * (.25 + .7 * x / 6), 'c', 1, int(14 + 46 * (x / 6))) for x in range(7)] + [(t + D * x / 6, 'c', 11, int(96 + 27 * np.sin(np.pi * x / 6 * .8))) for x in range(7)]
                    else: C += [(t, 'c', 1, 0), (t, 'c', 11, 112)]
                last = st + d

    def improvise(s, ch, lo, hi):
        """eighth-note lines: chord tones on the beat, scale or chromatic steps between, phrases with air"""
        r = s.r; out, x, cur, di = [], r.choice([1, 2]), (lo + hi) // 2, 1
        while x < 60:
            n = r.choice([5, 6, 7, 9, 10, 12]); n = min(n, 62 - x); di = r.choice([1, -1]) if lo + 5 < cur < hi - 5 else (1 if cur <= lo + 5 else -1)
            for k in range(n):
                root, q = ch[int(x // 8) % len(ch)]; tones = [p for p in range(lo, hi + 1) if (p - root) % 12 in (TRI[q] + [Q[q][3] % 12])]; sc = [p for p in range(lo, hi + 1) if (p - root) % 12 in SCALE[q]]
                if cur > hi - 3: di = -1
                elif cur < lo + 3: di = 1
                elif r.random() < .22: di = -di
                pool = tones if x % 2 == 0 else sc; want = cur + di * r.choice([1, 2, 2, 3, 4] if x % 2 == 0 else [1, 2, 2]); c = [p for p in pool if p != cur] or pool; cur = min(c, key=lambda p: abs(p - want) + r.random() * .3)
                if k == n - 1: cur = min(tones, key=lambda p: abs(p - cur)); out.append([x, [cur], r.choice([2, 2.5, 3])])
                else: out.append([x, [cur], 1, .8 if x % 2 == 0 else 1])
                x += 1
            x += r.choice([2, 3, 3, 4])
        return [e for e in out if e[0] < 63]

    def walk(s, ch, o, two=False):
        r, cur = s.r, None
        for i, (root, q) in enumerate(ch):
            nxt = ch[(i + 1) % len(ch)][0]; R = [p for p in range(28, 50) if (p - root) % 12 == 0]; a = min(R, key=lambda p: abs(p - (cur or 36)) + r.random() * 3); T = [p for p in range(28, 53) if (p - root) % 12 in TRI[q]]
            n = min([p for p in range(28, 50) if (p - nxt) % 12 == 0], key=lambda p: abs(p - a) + r.random() * 4); dr = 1 if n >= a else -1
            b2 = min([p for p in T if p != a], key=lambda p: abs(p - (a + dr * r.choice([3, 4, 7])))); b3 = min([p for p in T if p not in (b2,)], key=lambda p: abs(p - ((b2 + n) / 2 + r.choice([-3, 0, 3])))); b4 = n + r.choice([-1, 1, 1, -2, 2 if q != 'b9' else 1])
            if two: L = [(0, a, 3.7), (4, b3, 3.5)]
            else: L = [(0, a, 1.95), (2, b2, 1.9), (4, b3, 1.95), (6, b4, 1.9)]
            for st, p, d in L:
                x = i * 8 + st; s.note('ub', o + s.at(x) + .003 + r.gauss(0, .006), p, d * s.step, 84 + (6 if st in (2, 6) else 0) + r.gauss(0, 5))
                if not two and r.random() < .10: s.note('ub', o + s.at(x + 1), p, .09, 46)
            cur = b4 if not two else b3

    def comp(s, ins, ch, o, vel=1, busy=.5):
        r, prev = s.r, None
        pat = [[(0, 1.5), (3, .8)], [(3, 3)], [(1, .8), (4, 2.5)], [(0, 3.2)], [(2, .7), (5, 2)], [(3, .7), (6, 1.5)], [(0, .7), (3, .7), (6, 1.4)]] if s.t['bpm'] > 50 else [[(0, 5.5)], [(0, 3.4), (4, 3)], [(1, 5)], [(0, 3.4), (5, 2.2)]]
        for i, (root, q) in enumerate(ch):
            if r.random() > .82 + busy * .2 and i: continue
            V = [sorted(lo + (root + x - lo) % 12 for x in Q[q]) for lo in range(50, 60)]; v = min(V, key=lambda c: abs(np.mean(c) - 60) * .4 + (sum(abs(a - b) for a, b in zip(c, prev)) if prev else 0)); prev = v
            for st, d in r.choice(pat[:4] if busy < .4 else pat):
                t = o + s.at(i * 8 + st) + I[ins][6] + r.gauss(0, .007); vv = (54 + (8 if st % 2 else 0) + r.gauss(0, 5)) * vel
                for k, n in enumerate(v): s.note(ins, t + k * r.uniform(.001, .007), n, d * s.step, vv + (5 if k == 3 else 0))

    def chords(s, c, o, vel=1):
        ins, L = c; P = span(L)
        for k in range(0, 64, P):
            for e in L:
                t = o + s.at(e[0] + k) + I[ins][6] + s.r.gauss(0, .005); v = (66 + (6 if e[0] % 8 == 0 else 0) + s.r.gauss(0, 4)) * vel * (.6 + .4 * (e[3] if len(e) > 3 and e[3] else 1)); up = ins == 'gtr' and e[0] % 4 == 2; N = sorted(e[1], reverse=up)
                for i, n in enumerate(N): s.note(ins, t + i * ((.007 if ins == 'gtr' else .003) + s.r.random() * .003), n, min(e[2] * s.step, 64 * s.step - s.at(e[0] + k)), v)

    def drums(s, o, sec, first, last):
        t, r = s.t, s.r; full = sec not in 'di'
        if s.jazz:
            slow = t['bpm'] < 50; kit = 40 if slow else 32
            for b in range(8):
                for q in range(4):
                    x = b * 8 + q * 2; w = o + s.at(x)
                    s.hit('ride', w, 51, 62 + (13 if q % 2 else 0), 32)
                    if (q % 2 and r.random() < .93) or r.random() < .06: s.hit('ride', o + s.at(x + 1), 51, 50, 32)
                    if q % 2: s.hit('hat', w - .004, 44, 74, 32)
                    if slow and q % 2 == 0: s.hit('snare', w - .03, 40, 46, 40)
                    elif slow: s.hit('snare', w, 38, 56, 40)
                    if r.random() < .5: s.hit('kick', w, 36, 34, 32)
                    if full and r.random() < (.10 if slow else .24): s.hit('snare', o + s.at(x + 1), 38, r.choice([30, 38, 52]), kit)
                    if full and not slow and r.random() < .07: s.hit('kick', o + s.at(x + 1), 36, 62, 32)
            if last:
                for k, (x, n, v) in enumerate([(58, 38, 54), (59, 38, 66), (60, 48, 70), (61, 38, 60), (62, 45, 76), (63, 41, 82)][0 if r.random() < .6 else 3:]): s.hit('snare', o + s.at(x), n, v * (.75 if slow else 1), 32)
            if first: s.hit('crash', o, 49, 56, 32); s.hit('kick', o, 36, 62, 32)
            return
        elec, soft = t.get('e8'), .84 if t.get('soft') else 1; kit = 8 if elec else 16 if t['st'] == 0 else 0
        for b in range(4):
            K, Sn, H = t['k'][b % len(t['k'])], t['s'][b % len(t['s'])], t['h'][b % len(t['h'])]; lastb = last and b == 3
            for i in range(16):
                w = o + s.at(b * 16 + i)
                if K[i] != '.' and not (lastb and i > 11): s.hit('kick', w, 36, (112 if K[i] == 'x' else 70) * soft, kit)
                if Sn[i] != '.':
                    a = Sn[i] != '-'; s.hit('snare', w + (.006 if t['st'] in (0, 2) and a else 0), 38 if t['st'] != 2 or not a else 37, (108 if a else 38) * soft, kit)
                    if a and elec: s.hit('snare', w, 39, 92, 25 if t['st'] == 1 else 0)
                oh = i in (t.get('oh') or []) and (t['st'] == 5 or b % 2)
                if oh: s.hit('hat', w, 46, 84 * soft, kit)
                elif H[i] != '.': s.hit('hat', w, 42, ((84 if i % 4 == 0 else 72) if H[i] == 'x' else 50) * soft, kit)
                elif full and r.random() < .05 and i % 2: s.hit('hat', w, 42, 34, kit)
                if t.get('tb') and i % 8 == 4: s.hit('perc', w, 54, 92)
                elif t.get('tb') and i % 2 == 0: s.hit('perc', w, 54, 42)
                if t.get('conga') and i in t['conga']: s.hit('perc', w, r.choice([62, 63]) if i % 2 else 64, 80 + 14 * (i % 4 == 2))
                if t.get('cow') and i in t['cow'] and b % 2: s.hit('perc', w, 56, 62)
                if t['st'] == 5 and i % 2 and r.random() < .8: s.hit('perc', w, 70, 50)
                if lastb and i > 11 and full: s.hit('snare', w, [38, 38, 45, 41][i - 12] if t['st'] != 0 else 38, 62 + (i - 12) * 13, kit)
        if first and full: s.hit('crash', o, 49, 84 * soft, kit)

    def compose(s):
        t = s.t; n = len(s.form); passes = 0
        for i, c in enumerate(s.form):
            o = i * s.sec; last = i + 1 < n and s.form[i + 1] != c or i + 1 == n; first = i > 0 and s.form[i - 1] != c
            if s.jazz:
                ch = t['Br'] if c in 'gG' else t['A']; slow = t['bpm'] < 50; solo = c in 'mGsS'
                s.walk(ch, o, two=slow or (c in 'hg' and i < 3)); s.drums(o, c, first, last)
                if c == 'i': s.lead('pnl', [[e[0], e[1], e[2]] for e in s.improvise(ch, 65, 82) if e[0] >= 16], o, .72)
                s.comp('pno', ch, o, .9 if solo else 1, .7 if solo else .3)
                if c == 'h': s.lead(*t['l'], o, 1, passes); passes += 1
                elif c == 'g': s.lead(*t['B']['l'], o)
                elif c == 'm': s.lead(*t['l2'], o, 1.03)
                elif c in 'sG': s.lead('pnl', s.improvise(ch, 64, 86), o, .98)
                elif c == 'S': s.lead(t['l'][0], s.improvise(ch, 58, 77), o, 1.02)
                continue
            if c != 'i': s.drums(o, c, first, last)
            if c not in 'ie' or c == 'e':
                if c != 'i':
                    P = span(t['b'])
                    for k in range(0, 64, P):
                        for e in t['b']: s.note('eb', o + s.at(e[0] + k) + .003 + s.r.gauss(0, .004), e[1], e[2] * s.step * .93, 92 + (8 if e[0] % 16 == 0 else 0) + s.r.gauss(0, 4))
            if c != 'd': s.chords(t['c'], o, .9 if c == 'i' else 1)
            elif t['st'] >= 3 and t.get('c2'): pass
            if t.get('c2') and c not in 'i': s.chords(t['c2'], o)
            if t['st'] == 1 and t['c'][0] == 'syn' and c != 'i': s.chords(['clav', [[x, [e[1][0] - 12 if len(e[1]) else 57], .5] for e in t['c'][1] for x in (e[0] + 1, e[0] + 3)]], o)
            if c in 'behH': s.lead(*t['l'], o)
            if c == 'H' and t.get('l2'): s.lead(*t['l2'], o, .9)
            if c == 'm': s.lead(*t['l2'], o)
        # last chord rings
        end = n * s.sec; ch = (t['A'][0] if s.jazz else None)
        if ch:
            for k, x in enumerate(Q[ch[1]]): s.note('pno', end + k * .03, 54 + (ch[0] + x - 54) % 12, 3.2, 58)
            s.note('ub', end, 24 + (ch[0] - 24) % 12 + (12 if (ch[0] - 24) % 12 < 4 else 0), 3.2, 84); s.hit('ride', end, 51, 60, 32); s.hit('kick', end, 36, 50, 32)
            s.lead(t['l'][0], [[0, [66 + (ch[0] + Q[ch[1]][1] - 66) % 12], 3 / s.step]], end, .8)
        else:
            e0 = t['c'][1][0]
            for x in e0[1]: s.note(t['c'][0], end, x, 2.6, 66)
            s.note('eb', end, t['b'][0][1], 2.6, 92); s.hit('kick', end, 36, 100, 0); s.hit('crash', end, 49, 70, 0)
        s.total = end + 4.2


def span(L):
    return 64 if max(e[0] for e in L) >= 32 else 32


def play(font, ev, ctl, total, prog, drum):
    m = mido.MidiFile(ticks_per_beat=960); tr = mido.MidiTrack(); m.tracks.append(tr); c = 9 if drum else 0; T = lambda t: int(round(t * 1920)); M = [(0, 0, mido.Message('program_change', channel=c, program=prog))]
    for t, n, d, v in ev: M += [(T(t), 2, mido.Message('note_on', channel=c, note=n, velocity=v)), (T(t + d), 1, mido.Message('note_off', channel=c, note=n))]
    for e in ctl: M.append((max(0, T(e[0])), 1, mido.Message('pitchwheel', channel=c, pitch=max(-8192, min(8191, e[2]))) if e[1] == 'b' else mido.Message('control_change', channel=c, control=e[2], value=e[3])))
    M.sort(key=lambda x: x[:2]); now = 0
    for t, _, msg in M: tr.append(msg.copy(time=t - now)); now = t
    with tempfile.TemporaryDirectory() as d:
        m.save(d + '/a.mid'); subprocess.run(['fluidsynth', '-ni', '-q', '-R', '0', '-C', '0', '-g', '0.8', '-r', str(SR), '-O', 'float', '-T', 'wav', '-F', d + '/a.wav', font, d + '/a.mid'], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        x, _ = sf.read(d + '/a.wav', always_2d=True)
    n = int(total * SR); return np.pad(x, ((0, max(0, n - len(x))), (0, 0)))[:n]


def bq(x, kind, f, q=.7, g=0):
    w = 2 * np.pi * f / SR; a = np.sin(w) / 2 / q; A = 10 ** (g / 40); c = np.cos(w)
    if kind == 'pk': b, d = [1 + a * A, -2 * c, 1 - a * A], [1 + a / A, -2 * c, 1 - a / A]
    elif kind == 'ls': s = 2 * np.sqrt(A) * a; b, d = [A * (A + 1 - (A - 1) * c + s), 2 * A * (A - 1 - (A + 1) * c), A * (A + 1 - (A - 1) * c - s)], [A + 1 + (A - 1) * c + s, -2 * (A - 1 + (A + 1) * c), A + 1 + (A - 1) * c - s]
    else: s = 2 * np.sqrt(A) * a; b, d = [A * (A + 1 + (A - 1) * c + s), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - s)], [A + 1 - (A - 1) * c + s, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - s]
    return signal.lfilter(np.array(b) / d[0], np.array(d) / d[0], x, axis=0)


cut = lambda x, kind, f, n=2: signal.sosfilt(signal.butter(n, f, kind, fs=SR, output='sos'), x, axis=0)
db = lambda g: 10 ** (g / 20)


def loud(x):
    f = x[:len(x) // 4410 * 4410].reshape(-1, 4410, 2); e = np.sqrt((f ** 2).mean((1, 2))); return np.sqrt((e[e > e.max() * .08] ** 2).mean()) + 1e-9


def room(sec, bright, seed, pre=.012):
    r = np.random.default_rng(seed); n = int(sec * 1.4 * SR); t = np.arange(n) / SR; out = np.zeros((n, 2))
    for lo, hi, k in [(150, 700, 1.1), (700, 2500, 1), (2500, 8000, bright)]: out += cut(r.standard_normal((n, 2)), 'band', [lo, hi]) * np.exp(-6.9 * t / (sec * k))[:, None] * (1 if hi < 3000 else bright)
    out *= np.minimum(1, t / .02)[:, None]
    for k in range(9): out[int(r.uniform(.004, .05) * SR), k % 2] += r.choice([-1, 1]) * .6 * np.abs(out).max() * .8 ** k
    return np.pad(out / np.sqrt((out ** 2).sum(0)), ((int(pre * SR), 0), (0, 0)))


def comp(x, thr, ratio, att=.01, rel=.15, makeup=0):
    e = np.abs(x).max(1); k = 64; e = e[:len(e) // k * k].reshape(-1, k).max(1); a, b = np.exp(-k / SR / att), np.exp(-k / SR / rel); g = np.empty(len(e)); y = 0.
    for i, v in enumerate(e): y = v + (a if v > y else b) * (y - v); g[i] = y
    gr = np.minimum(0, (thr - 20 * np.log10(g + 1e-9)) * (1 - 1 / ratio)); return x * db(np.interp(np.arange(len(x)), np.arange(len(gr)) * k, gr) + makeup)[:, None]


def scratch(src, s):
    """a record pushed back and forth under the needle: the stab replayed at changing speed"""
    out = np.zeros((int(s.total * SR), 2)); stab = src
    for i, c in enumerate(s.form):
        if c not in 'c': continue
        for b in range(4):
            for st, d, kind in s.r.sample([(2, 1, 'f'), (3, 1, 'b'), (6, 1, 'f'), (7, .5, 'b'), (7.5, .5, 'f'), (10, 2, 'w'), (13, .5, 'f'), (13.5, .5, 'f'), (14, 1, 'b'), (15, 1, 'w')], 7):
                n = int(d * s.step * SR); u = np.linspace(0, 1, n); pos = {'f': u ** 1.3, 'b': 1 - u ** .8, 'w': .5 - .5 * np.cos(u * np.pi * 4)}[kind] * .16 * SR + 300; w = np.minimum(1, np.minimum(u, 1 - u) * 14)
                y = np.stack([np.interp(pos, np.arange(len(stab)), stab[:, k]) for k in (0, 1)], 1) * w[:, None]; a = int((i * s.sec + s.at(b * 16 + int(st)) + (st % 1) * s.step) * SR); out[a:a + n] += y[:len(out) - a]
    return out


def mix(font, t, out):
    s = Song(t); s.compose(); n = int(s.total * SR); dry, wet = np.zeros((n, 2)), np.zeros((n, 2)); dust = t['st'] in (0, 2); rn = np.random.default_rng(3)
    duck = np.ones(n); amt = {0: .35, 1: .32, 2: .25, 4: .12, 5: .38}.get(t['st'], 0)
    for w, v in s.duck:
        a = int(w * SR); L = min(int(.17 * SR), n - a)
        if L > 0: duck[a:a + L] = np.minimum(duck[a:a + L], 1 - amt * v * (1 - np.linspace(0, 1, L) ** .7))
    def add(x, lv, pan, hp, lp, rv, w=1.0):
        x = cut(cut(x, 'high', hp), 'low', min(lp, 18000)); x = x / loud(x) * db(lv); m = x.mean(1, keepdims=True); x = m + (x - m) * w; x = x * [np.cos((pan + 1) * np.pi / 4) * 1.414, np.sin((pan + 1) * np.pi / 4) * 1.414]; dry[:] += x; wet[:] += x * rv
    brass = None
    for ins, ev in s.ev.items():
        pr, lv, pan, hp, lp, rv, _ = I[ins]; x = play(font, ev, s.ctl.get(ins, []), s.total, pr, False)
        if ins == 'gtr' and t['st'] == 5: lv += 2
        if ins == 'ep': lfo = .16 * np.sin(2 * np.pi * 4.6 * np.arange(n) / SR); x = np.tanh(x / loud(x) * .35) * np.stack([1 + lfo, 1 - lfo], 1)
        if ins in ('sax',): x = bq(bq(x, 'pk', 1400, .9, 2), 'hs', 5000, .7, -3)
        if ins == 'org': ph = 2 * np.pi * np.cumsum(5.8 + 1.0 * np.sin(np.arange(n) / SR * .3)) / SR; x = np.tanh(x / loud(x) * .5) * np.stack([1 + .22 * np.sin(ph), 1 + .22 * np.sin(ph + 1.9)], 1)
        if ins == 'eb':
            x = np.tanh(x / loud(x) * .55)
            if dust or t['st'] == 1:  # a sub underneath
                sub = np.zeros(n)
                for w, p, d, v in ev: a = int(w * SR); L = min(int(d * SR), n - a); tt = np.arange(max(L, 0)) / SR; sub[a:a + L] += np.sin(2 * np.pi * 440 * 2 ** ((p - 69) / 12) * tt) * np.minimum(1, tt / .008) * np.minimum(1, (d - tt) / .03).clip(0) * v / 100
                x = x / loud(x) + .7 * (sub / (np.sqrt((sub ** 2).mean()) + 1e-9))[:, None]
        if ins == 'ub': x = bq(bq(x, 'pk', 800, .8, 3), 'pk', 250, 1, -2)
        if dust and ins in ('ep', 'pno', 'str', 'brs', 'vibe'):  # sampled from a worn record into an old sampler: slow pitch drift, 13 kHz, 12 bit
            idx = np.arange(n) + 26 * np.sin(2 * np.pi * .55 * np.arange(n) / SR) + 5 * np.sin(2 * np.pi * 3.1 * np.arange(n) / SR); x = np.stack([np.interp(idx, np.arange(n), x[:, k]) for k in (0, 1)], 1); x = cut(x, 'low', 5200, 4); pk = np.abs(x).max(); x = np.round(x / pk * 2047) / 2047 * pk
        if ins == 'brs' and brass is None: a = int(ev[0][0] * SR); brass = x[a:a + int(.5 * SR)] / (np.abs(x).max() + 1e-9)
        if ins not in ('sax', 'mtp', 'pnl'): x = x * duck[:, None]
        add(x, lv - (1.5 if len(s.form) and ins == 'str' and t['st'] == 0 else 0), pan, hp, lp, rv, 1.15 if ins in ('str', 'hst', 'ep') else .9)
    grp = {}
    for (g, kit), ev in s.dr.items(): x = play(font, ev, [], s.total, kit, True); grp[g] = grp.get(g, 0) + (x if kit != 25 else x * .5)
    for g, x in grp.items():
        lv, pan, hp, lp, rv = DR[g]
        if s.jazz: lv += {'kick': -8, 'snare': -7.5, 'ride': 1, 'hat': -1, 'crash': -2}.get(g, 0); rv += .05
        elif g == 'kick':
            sub = np.zeros(n)
            for w, v in s.duck: a = int(w * SR); L = min(int((.30 if t.get('e8') else .22) * SR), n - a); tt = np.arange(max(0, L)) / SR; sub[a:a + L] += np.sin(2 * np.pi * (48 * tt + 62 * .035 * (1 - np.exp(-tt / .035)))) * np.exp(-tt * (11 if t.get('e8') else 14)) * np.minimum(1, tt / .002) * v
            x = np.tanh(x / loud(x) * .8) + .75 * (sub / loud(np.stack([sub, sub], 1)))[:, None]
        elif g == 'snare' and dust: x = np.tanh(x / loud(x) * .7); x = bq(bq(x, 'pk', 200, 1, 3), 'pk', 3200, .8, 2)
        if t['st'] == 2: lv -= 1.5
        add(x, lv, pan, hp, lp if not dust else min(lp, 11000), rv)
    if 'c' in s.form:
        src = brass if brass is not None else play(font, [(0, x, .5, 110) for x in (62, 65, 69, 72)], [], .6, 61, False); add(cut(scratch(src / np.abs(src).max(), s), 'high', 300), -24, .12, 300, 9000, .08)
    R = {0: (.9, .5), 1: (.7, .6), 2: (1.5, .45), 3: (1.25, .55), 4: (1.3, .6), 5: (1.6, .75)}[t['st']]; ir = room(*R, 11 + t['st']); w = cut(np.stack([signal.fftconvolve(wet[:, k], ir[:, k])[:n] for k in (0, 1)], 1), 'high', 220)
    x = dry + w * (1.5 if s.jazz else 1.25)
    if dust:
        nz = cut(rn.standard_normal((n, 2)), 'band', [400, 7000]) * .0011; cr = np.zeros(n); k = rn.integers(0, n, int(s.total * 7)); cr[k] = rn.standard_normal(len(k)) * rn.random(len(k)) ** 3; nz += cut(cr, 'band', [900, 7500])[:, None] * .12; x = x + nz
    m = x.mean(1, keepdims=True); side = x - m; x = m + cut(side, 'high', 140) * 1.1  # bass in the middle
    x = comp(x, -17, 1.8 if s.jazz else 2.4, .025, .18); x = bq(bq(x, 'ls', 90, .7, 1.0), 'hs', 8000, .7, 1.5); pk = np.abs(x).max()
    g = db(-15.5 - pyloudnorm.Meter(SR).integrated_loudness(x)); x = np.tanh(x * g * .9) / .9; x *= db(-15.5 - pyloudnorm.Meter(SR).integrated_loudness(x)); x = comp(x, -2.2, 20, .0008, .06); x = np.clip(x, -.92, .92)
    fi, fo = int(.01 * SR), int(1.2 * SR); x[:fi] *= np.linspace(0, 1, fi)[:, None]; x[-fo:] *= np.linspace(1, 0, fo)[:, None] ** 1.5
    sf.write(out + '.wav', x, SR, subtype='PCM_16'); subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', out + '.wav', '-c:a', 'libmp3lame', '-abr', '1', '-b:a', '80k', '-cutoff', '15500', '-map_metadata', '-1', out + '.mp3'], check=True)
    o = np.abs(np.fft.rfft(x.mean(1))) ** 2; f = np.fft.rfftfreq(n, 1 / SR); B = [10 * np.log10(o[(f >= a) & (f < b)].sum() / o.sum()) for a, b in [(20, 60), (60, 120), (120, 250), (250, 500), (500, 1000), (1000, 2000), (2000, 4000), (4000, 8000), (8000, 16000)]]
    print(f"{t['n']:20s} {s.total:5.0f}s {os.path.getsize(out + '.mp3') / 1e6:.2f}MB lufs {pyloudnorm.Meter(SR).integrated_loudness(x):.1f} peak {np.abs(x).max():.2f} crest {20 * np.log10(np.abs(x).max() / np.sqrt((x ** 2).mean())):.1f} bands", ' '.join(f'{b:.0f}' for b in B), flush=True)


if __name__ == '__main__':
    font, out, want = sys.argv[1], sys.argv[2], sys.argv[3:]; os.makedirs(out, exist_ok=True)
    F = {0: 'iababcebdbci', 1: 'iabcabebdbai', 2: 'iababebdbi', 4: 'iahmahHdmHhi', 5: 'iahmahHdmHHi'}
    for t in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'songs.json'))):
        if want and t['n'] not in want: continue
        t['form2'] = t.get('form2') or ('ihghsgh' if t['st'] == 3 and t['bpm'] < 50 else 'ihhghmsGSgh' if t['st'] == 3 else F[t['st']]); mix(font, t, os.path.join(out, t['n'].lower().replace(' ', '-').replace('.', '')))
