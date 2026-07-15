# Fathom

A bioluminescent deep-sea maze chase that runs entirely in the browser.

You are a small glowing forager threading the flooded corridors of a pitch-dark
trench, grazing drifting plankton while three very different predators hunt you.
The trench is dark: you only know what your own light has touched or what a sonar
pulse has revealed.

**The dive is Kindle** — you carry a circular window of vision that widens as you
feed, and you must read the tells each predator gives off to survive.

## How to run

### Development

```bash
npm ci
npx vite
```

Opens a dev server (default `http://localhost:5173`). Hot-reloads on save.

### Production build

```bash
npm ci
npm run build
```

Outputs a static site into `dist/`. Serve that directory with any static file
server and open `index.html`.

The build is self-contained and runs at any base path (it uses page-relative
URLs, so it works when mounted under a sub-path like `/runs/<id>/build/`).

## Controls

| Key | Action |
| --- | --- |
| Arrow keys / WASD | Move the forager |
| Space | Emit a sonar pulse (reveals corridors and marks predators around corners) |
| Shift | Release an ink cloud (blinds sight-based predators) |
| Esc / P | Pause |
| M | Toggle mute |

Menus: Arrow keys or W/S to navigate, Enter or Space to confirm, Esc to go back.

## The predators

- **Lanternjaw** (amber) — hunts your light. Its always-visible amber bulb
  drifts through the dark exactly like a harmless bonus drifter. Go dim or drop
  ink to lose it.
- **Gloamfin** (violet) — hunts your sound. Emits its own sonar pings and
  homes in on yours. A touch faster than you on the straight, but loses speed
  when cornering. Ink does nothing — you must out-maneuver it.
- **Flarefish** (orange) — silent between flares. Its blooms light the trench
  through walls and lock onto you at long range. Stay outside the bloom or ink
  it to break its fix.

## Scoring

- Plankton: 10 points each
- Bonus drifter: 200 points
- Clearing all plankton: 500 point bonus (and descend to a deeper, faster trench)

You have 3 lives. Losing all ends the game.