# microRacer 3

A fast, top-down formula racing game for the browser. It keeps the tiny-car arcade spirit of microRacer 2, but replaces drift scoring with high-grip formula handling, late braking, drafting, and ERS deployment. Race six detailed open-wheel cars across Garden Ring, Harbour Loop, and Alpine Rush.

**Play online:** https://szabadkai.github.io/microRacer3/

## Play locally

```bash
npm install
npm run dev
```

Then open the URL shown by Vite.

## Controls

- `WASD` or arrow keys — accelerate, brake, and steer
- `Space` — deploy ERS
- `Esc` — pause
- `M` — mute or unmute the procedural soundtrack and sound effects
- Touch controls appear automatically on touch devices

The soundtrack, engine layers, tire noise, impacts, ERS, countdown, and finish cues are generated in real time with the Web Audio API, so no external audio downloads are required.

## Build

```bash
npm run build
```
