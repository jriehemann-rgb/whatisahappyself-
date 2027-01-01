// Graphics presets and persisted user settings.
export const PRESETS = {
  low:    { msaa: 0, shadow: 1024, ao: 0, gi: 0, ssr: 0, ssrSteps: 0, vol: 0, mb: 0, dof: 0, ca: 0, cube: 0, cubeEvery: 4, near: 150, far: 700, tex: 512, maxL: 4, traffic: .55, peds: .4, interior: 0, mirror: 192, scale: .8 },
  medium: { msaa: 2, shadow: 2048, ao: 8, gi: 0, ssr: 0, ssrSteps: 0, vol: 0, mb: 6, dof: 0, ca: 1, cube: 128, cubeEvery: 2, near: 190, far: 1000, tex: 1024, maxL: 6, traffic: .8, peds: .7, interior: 1, mirror: 256, scale: .9 },
  high:   { msaa: 4, shadow: 2048, ao: 12, gi: 1, ssr: .5, ssrSteps: 26, vol: 12, mb: 8, dof: 12, ca: 1, cube: 256, cubeEvery: 1, near: 230, far: 1350, tex: 1024, maxL: 8, traffic: 1, peds: 1, interior: 1, mirror: 384, scale: 1 },
  ultra:  { msaa: 4, shadow: 4096, ao: 18, gi: 1, ssr: 1, ssrSteps: 40, vol: 20, mb: 12, dof: 20, ca: 1, cube: 512, cubeEvery: 1, near: 270, far: 1700, tex: 1024, maxL: 8, traffic: 1.2, peds: 1.3, interior: 1, mirror: 512, scale: 1 },
  // only by hand: twice the pixels, longer reflections, farther detail; never chosen automatically
  cinema: { msaa: 4, shadow: 4096, ao: 24, gi: 1, ssr: 1, ssrSteps: 64, vol: 32, mb: 16, dof: 32, ca: 1, cube: 1024, cubeEvery: 1, near: 330, far: 2200, tex: 1024, maxL: 8, traffic: 1.2, peds: 1.3, interior: 1, mirror: 768, scale: 1, px: 2 },
};
const DEF = { quality: 'auto', assist: 2, units: 'kmh', volume: .8, radio: .8, station: 0, sky: 'rain', traffic: 1, mb: 1, dof: true, shake: 1, fov: 72, dynres: true, fps: false, times: {} };
export const S = { ...DEF };
try { Object.assign(S, JSON.parse(localStorage.getItem('night-fare') || localStorage.getItem('steam-chrome') || '{}')); } catch { /* private mode */ }
export const save = () => { try { localStorage.setItem('night-fare', JSON.stringify(S)); } catch { /* private mode */ } };
/** pick a starting preset from the GPU name; refined at runtime by the resolution scaler */
export function detect(gl) {
  const x = gl.getExtension('WEBGL_debug_renderer_info'), n = (x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || '';
  if (/swiftshader|llvmpipe|basic render|software/i.test(n)) return 'low'; if (/RTX\s?(30[789]0|40[6789]0|50\d0)|RX\s?(6[89]|7[789]|9\d)\d0|M[2-9] (Max|Ultra)|M1 (Max|Ultra)/i.test(n)) return 'ultra'; if (/RTX|GTX\s?1(07|08|66)0|RX\s?(5[67]|6|7)\d+|M\d( Pro)?\b|Arc/i.test(n)) return 'high'; if (/Intel|UHD|Iris|Mali|Adreno 6|Radeon\(TM\)|Vega 8/i.test(n)) return 'low'; return 'medium';
}
