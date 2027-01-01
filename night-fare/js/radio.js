// Car radio: six stations of original New York music, composed as patterns and played, mixed and mastered
// with recorded instruments by tools/radio/render.py; plus the player's own files.
export const STATIONS = [{ n: 'Boogie Down', f: '98.1' }, { n: 'Block Party', f: '103.5' }, { n: 'Night Shift', f: '89.9' }, { n: 'Blue Hour', f: '88.3' }, { n: 'Stoop Soul', f: '101.1' }, { n: 'Mirror Ball', f: '106.3' }];
/** the station that goes with each weather */
export const MOOD = { rain: 3, night: 3, clear: 0, overcast: 4, sunset: 5, storm: 2 };
// station, file, title, seconds
const DIR = './assets/radio/', SONGS = [
  [0, 'concourse', 'Concourse', 130.8],
  [0, 'third-rail', 'Third Rail', 126.8],
  [0, 'fordham-brass', 'Fordham Brass', 123.0],
  [1, 'cedar-park', 'Cedar Park', 110.9],
  [1, 'lamppost-power', 'Lamppost Power', 117.2],
  [2, 'off-duty', 'Off Duty', 118.5],
  [2, 'wet-asphalt', 'Wet Asphalt', 124.2],
  [3, 'rain-on-lenox', 'Rain on Lenox', 159.5],
  [3, 'village-basement', 'Village Basement', 136.2],
  [3, 'last-set', 'Last Set', 172.3],
  [4, 'stoop-sunday', 'Stoop Sunday', 129.5],
  [4, 'fire-escape', 'Fire Escape', 115.0],
  [5, 'fifty-fourth-street', 'Fifty-Fourth Street', 101.9],
  [5, 'rooftop-sunset', 'Rooftop Sunset', 105.3]
];

export class Radio {
  constructor() { this.i = 0; this.t0 = Math.random() * 3000; this.dt = 0; this.own = []; this.oi = 0; this.pos = {}; this.label = ''; this.sub = ''; }
  attach(audio) { if (this.c || !audio.ctx) return; const c = this.c = audio.ctx, f = this.f = (t, v, q = .5) => { const b = c.createBiquadFilter(); b.type = t; b.frequency.value = v; b.Q.value = q; return b; }; this.in = c.createGain(); this.hp = f('highpass', 42); this.lp = f('lowpass', 9000); const mid = f('peaking', 1300, .6); mid.gain.value = 1.2; this.g = c.createGain(); this.g.gain.value = 0; this.in.connect(this.hp); this.hp.connect(mid); mid.connect(this.lp); this.lp.connect(this.g); this.g.connect(audio.sfx); this.el = document.createElement('audio'); this.el.onended = () => { this.oi++; this.playOwn(); }; c.createMediaElementSource(this.el).connect(this.in); this.audio = audio; }
  get list() { return [...STATIONS, ...(this.own.length ? [{ n: 'Your Music', f: 'AUX' }] : []), { n: 'Radio off', f: '––' }]; }
  load(files) { for (const u of this.own) URL.revokeObjectURL(u.u); this.own = [...files].filter(f => /^audio|\.(mp3|m4a|ogg|wav|flac|aac)$/i.test(f.type + f.name)).map(f => ({ u: URL.createObjectURL(f), n: f.name.replace(/\.\w+$/, '') })); this.oi = 0; if (this.own.length) this.tune(STATIONS.length); return this.own.length; }
  off() { return this.i >= this.list.length - 1; }
  tune(i) { const L = this.list; this.i = ((i % L.length) + L.length) % L.length; this.label = L[this.i].n; this.freq = L[this.i].f; this.stop(); if (this.c && !this.off()) { this.static_(); if (this.i < STATIONS.length) this.begin(); else this.playOwn(); } else this.sub = ''; return L[this.i]; }
  next() { return this.tune(this.i + 1); }
  /** new weather: over to the station that goes with it; a switched-off radio and the player's own music stay as they are */
  fit(w) { if (w === this.mood || !this.c) return; this.mood = w; if (this.i < STATIONS.length && this.i !== MOOD[w]) this.tune(MOOD[w]); }
  static_() { const a = this.audio, c = this.c, s = c.createBufferSource(), g = c.createGain(), b = this.f('bandpass', 1400, .6); s.buffer = a.noise; s.connect(b); b.connect(g); g.connect(this.in); g.gain.setValueAtTime(.35, c.currentTime); g.gain.exponentialRampToValueAtTime(.001, c.currentTime + .45); s.start(0, Math.random()); s.stop(c.currentTime + .5); }
  stop() { this.tok = (this.tok || 0) + 1; for (const s of this.q || []) try { s.stop(); } catch { /* not started */ } this.q = []; this.el?.pause(); }
  playOwn() { if (!this.own.length) return; const t = this.own[this.oi % this.own.length]; this.el.src = t.u; this.el.play().catch(() => {}); this.sub = t.n; }
  /** every station is on the air all the time: tuning in lands wherever the programme is by now */
  async begin() { const tok = this.tok, L = SONGS.filter(s => s[0] === this.i), sum = L.reduce((a, s) => a + s[3], 0), c = this.c; let at = (performance.now() / 1000 + this.t0 * (1 + this.i)) % sum, n = 0, when = 0; while (at > L[n][3]) at -= L[n++][3]; if (at > L[n][3] - 12) { at = 0; n = (n + 1) % L.length; }
    for (;;) { const s = L[n]; let b; try { b = await this.song(s[1]); } catch { if (tok === this.tok) this.sub = ''; return; } if (tok !== this.tok) return; const src = c.createBufferSource(), g = c.createGain(); src.buffer = b; src.connect(g); g.connect(this.in); when = Math.max(when, c.currentTime + .05); if (at) { g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(1, when + .5); } src.start(when, at); this.q = [...this.q.slice(-1), src]; this.sub = s[2]; when += b.duration - at - .5; at = 0; n = (n + 1) % L.length;
      while (when - c.currentTime > 6) { await new Promise(r => setTimeout(r, 700)); if (tok !== this.tok) return; } } }
  async song(f) { if (this.last?.[0] === f) return this.last[1]; const r = await fetch(DIR + f + '.mp3'); if (!r.ok) throw new Error(f); const b = await this.c.decodeAudioData(await r.arrayBuffer()); this.last = [f, b]; return b; }
  /** the music steps back for a voice or a crash */
  dip(s, to = .34) { this.dt = Math.max(this.dt, s); this.dv = to; }
  update(vol, cockpit, live, dt = .016) { if (!this.c) return; const t = this.c.currentTime, d = (this.dt -= dt) > 0 ? this.dv : 1; this.g.gain.setTargetAtTime(live ? vol * d * (cockpit ? .62 : .24) : 0, t, d < 1 ? .09 : .35); this.lp.frequency.setTargetAtTime(cockpit ? 13500 : 850, t, .1); }
}
