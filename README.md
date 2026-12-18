# SINAMICS G120 Commissioning Trainer

A browser-based **3D drive simulator** for training people on the commissioning, trial runs and troubleshooting of a
SINAMICS G120 low-voltage drive — CU240S control unit + PM240 power module + induction motor on a conveyor, pump or fan.

Behavior is modeled after the *SINAMICS G120/G120D Function Manual* (A5E01137279, firmware V3.2): quick-commissioning
flow (P0010 → motor nameplate data → P3900), motor identification (P1900), control modes (V/f, FCC, SLVC — P1300),
ramps, DC-link / braking behavior, fault numbers and remedies, automatic restart, PID technologist controller, and STO safety behavior.

![Screenshot](docs/screenshot.png)

## Why it exists

Commissioning mistakes are expensive: wrong nameplate data, hot motor identification, missing braking provisions for
high-inertia loads, no ride-through for mains dips, safety functions wired as everyday stop buttons. This simulator lets
trainees make those mistakes — and trip the corresponding faults — before they touch real hardware.

## What is inside

- **Interactive 3D rig** (three.js): CU240S + PM240 + 5.5 kW motor + driven load. Orbit, zoom, and click any component
  to inspect it. Equipment, LEDs and conveyor animation follow the live drive state.
- **Commissioning wizard** — a guided 7-step quick commissioning exactly like the real STARTER flow, with the safety
  notes a field engineer would flag (cold motor for P1900, no suspended load, nameplate first).
- **Parameter panel** — a curated catalog (P0003 access levels filter what you see, just like the real drive). Edit
  values through the panel and watch the drive react. Locked parameters tell you *why* they are locked.
- **6 training lessons** with objectives, field-savvy tips and star scoring:
  1. First commissioning (P0010 flow, P3900, P1900)
  2. Torque at low speed — V/f vs SLVC (boost P1310 / P1300 = 20)
  3. Stopping a high-inertia load (F0002 and the four ways out)
  4. Mains dip ride-through (F0003, P1240 kinetic buffering, P1210 automatic restart)
  5. PID technologist controller (pressure loop on the pump)
  6. Safe Torque Off (CU240S F, coast-down vs SS1)
- **Live drive model**: state machine (OFF / READY / RAMP / RUN / SAFE / FAULT), ramps, DC-link voltage, motor
  current, temperature, alarms and faults F0001 / F0002 / F0003 with realistic causes and remedies.
- **Fault injection** (trainer tools): mains dip, blocked conveyor, load step, valve step, STO — for exams and demos.
- **Oscilloscope-style diagnostics** (speed, current, DC link) plus a field event log.
- **Hardware variants**: CU240S / CU240S F (integrated safety) / CU240D, PM240 / PM250 / PM260, braking resistor,
  conveyor / pump / fan load.

The UI follows one rule: **no option flooding**. Everything lives in smart drawers that open only what the current
task needs; deeper parameters appear as you raise the access level (P0003).

## Run it locally

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

## Deploy on GitHub Pages

The repository ships with a **GitHub Actions workflow** (`.github/workflows/deploy-pages.yml`) that builds the app as a
static export and publishes it to GitHub Pages. The workflow auto-detects the repository name, so it works unchanged
whatever you call the repo.

1. Create a new GitHub repository (any name, lowercase recommended, e.g. `g120-drive-trainer`).
2. Push this code to the `main` branch.
3. Once: GitHub → **Settings → Pages → Source: GitHub Actions**.
4. Every push to `main` now redeploys automatically.

No other configuration is required. The static export handles the `/username/repo/` sub-path via
`GITHUB_PAGES_BASEPATH`, which the workflow sets from the repository name.

## Headless engine test

```bash
npx tsx scripts/engine-test.ts
```

Validates the physics and fault logic without a browser: commissioning flow, motor ID quality, steady-state values,
F0002 regen trip, clean stop with braking resistor, F0003 ride-through and automatic restart, PID disturbance
recovery, low-speed boost vs SLVC, and STO coast-down.

## Tech stack

Next.js 16 (static export) · React 19 · TypeScript · three.js. No backend, no database — the whole drive simulation
runs client-side.

```
app/                 App shell, global styles
components/          Scene3D (three.js), ControlDeck, drawers
lib/engine.ts        Drive simulation engine (state machine, physics, faults)
lib/catalog.ts       Parameter catalog (levels, enums, locks)
lib/lessons.ts       Lesson objectives + scoring
scripts/             Headless engine tests
```

## Accuracy and safety disclaimer

This is a **training aid**, not a substitute for the official Siemens documentation. Parameter semantics follow the
function manual cited above, but the electrical and mechanical models are deliberately simplified for teaching.
Values shown on screen must never be used for real dimensioning or wiring.

Real commissioning always requires: the current official manual for your exact hardware/firmware, risk assessment
per local machinery directives, qualified personnel, lock-out/tag-out procedures, and documented acceptance tests of
all safety functions.

SINAMICS, SIEMENS and the product names are trademarks of Siemens AG. This independent educational project is not
affiliated with or endorsed by Siemens AG.

## License

MIT — see [LICENSE](LICENSE).
