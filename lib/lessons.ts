// Training lessons - evaluated against the engine snapshot
import { Engine, Snap } from './engine';

export interface Objective {
  label: string;
  check: (e: Engine, s: Snap) => boolean;
}

export interface Lesson {
  id: string;
  title: string;
  minutes: number;
  level: 'basic' | 'core' | 'pro';
  intro: string;
  objectives: Objective[];
  tips: string[];
  successNote: string;
}

export const LESSONS: Lesson[] = [
  {
    id: 'first-comm',
    title: 'First commissioning',
    minutes: 8,
    level: 'basic',
    intro:
      'Take an out-of-the-box G120 to a running conveyor the way you would on site: quick commissioning with motor nameplate data, motor model calculation (P3900), then motor identification (P1900). The wizard drawer walks you through it.',
    objectives: [
      { label: 'Quick commissioning completed (P3900 = 1 executed)', check: (e) => e.commissioned },
      { label: 'Motor identification executed with COLD motor', check: (e) => !!e.motIdResult && e.motIdResult.quality === 'good' },
      { label: 'Drive running at 25 Hz in RUN state', check: (e, s) => s.state === 'RUN' && Math.abs(Math.abs(s.fOut) - 25) < 1.5 },
    ],
    tips: [
      'Nameplate first, always: P0304/P0305/P0307/P0308/P0311 come from the motor plate - never from memory.',
      'Motor identification needs a COLD motor. Here: run it early, before the motor has been loaded. On site: after long transport/standstill, beware condensation.',
      'Hoists/cranes: NEVER run a rotating motor identification with a suspended load - the drive releases the brake during the measurement.',
      'P1900 = 2 (standstill ECD) is enough for most induction motors; 3 additionally captures the magnetizing curve for low-speed precision.',
    ],
    successNote: 'Commissioned the safe way - nameplate data, calculated model, identified motor. This is the STARTER quick-commissioning path.',
  },
  {
    id: 'low-torque',
    title: 'Torque at low speed (V/f vs SLVC)',
    minutes: 6,
    level: 'core',
    intro:
      'A classic field complaint: "the drive hums but the belt will not start". Run the conveyor at 5 Hz in linear V/f and watch what happens, then fix it - either with boost (P1310) or by switching to sensorless vector control (P1300 = 20).',
    objectives: [
      { label: 'Setpoint at 5 Hz with drive ON', check: (e, s) => s.run && e.fSet === 5 },
      { label: 'Belt actually moving (speed follows frequency)', check: (e, s) => s.run && s.speedHz > 3.5 && e.fSet === 5 && s.state === 'RUN' },
      { label: 'Solved with P1310 >= 25% (V/f) or P1300 = 20 (SLVC)', check: (e) => e.params.P1310 >= 25 || e.params.P1300 === 20 },
    ],
    tips: [
      'In linear V/f the voltage at 5 Hz is only 10% of rated - stator resistance eats the flux. Continuous boost (P1310) compensates it.',
      'SLVC (P1300 = 20) gives full torque from low speed WITHOUT an encoder - that is why it is the default choice for conveyors.',
      'Watch the current readout while stalling: the current limit (P0640) is doing all it can - torque is voltage x current, and the voltage is not there.',
      'FCC (P1300 = 1) is NOT a torque mode - it only optimises flux at steady speed.',
    ],
    successNote: 'You felt the physics of V/f: voltage collapses with frequency. Boost or vector control - both work, choose per application.',
  },
  {
    id: 'braking',
    title: 'Stopping a high-inertia load (F0002)',
    minutes: 7,
    level: 'core',
    intro:
      'A fully loaded conveyor carries a lot of kinetic energy. Set P1121 = 3 s, run at 50 Hz and press OFF1: the ramp tries to force the energy back into the DC link. Then stop cleanly using one of the four field solutions.',
    objectives: [
      { label: 'F0002 (DC-link overvoltage) experienced at least once', check: (e) => e.sawF0002 > 0 },
      { label: 'Clean stop from >= 40 Hz achieved afterwards (no fault)', check: (e) => e.cleanStop },
    ],
    tips: [
      'Four ways out, pick per site economics: longer ramp (P1121), braking resistor on the PM240 chopper (hardware drawer), compound braking P1236 (V/f only, no extra hardware), or let the Vdc controller stretch the ramp (P1240).',
      'PM250 / PM260 feed braking energy BACK TO THE MAINS - no resistor needed, that is their selling point.',
      'OFF3 (quick stop) has its own ramp P1135 - the E-stop path follows a different ramp for a reason.',
      'Never "fix" F0002 by disabling the trip in the field: the DC link genuinely overheats capacitors and bleeder.',
    ],
    successNote: 'Regenerative energy is real money: you can burn it in a resistor, in the motor (compound), or give it back (PM250).',
  },
  {
    id: 'mains-dip',
    title: 'Mains dip ride-through',
    minutes: 6,
    level: 'pro',
    intro:
      'The grid blinks for a second. Without preparation the drive trips F0003 and your process line stops. Trigger a mains dip, then combine the DC-link controller (P1240, kinetic buffering) and automatic restart (P1210 / P1200) so the drive survives or recovers on its own.',
    objectives: [
      { label: 'F0003 (undervoltage) experienced at least once', check: (e) => e.sawF0003 > 0 },
      { label: 'P1240 = 1 or P1210 >= 1 configured', check: (e) => e.params.P1240 === 1 || e.params.P1210 >= 1 },
      { label: 'After a dip: drive back in RUN within 15 s (auto)', check: (e, s) => s.state === 'RUN' && (e.params.P1240 === 1 || e.params.P1210 >= 1) },
    ],
    tips: [
      'Kinetic buffering (P1240) uses motor + load inertia as a generator to hold the DC link - speed dips visibly on the scope, then recovers.',
      'P1210 = 3 (auto restart) + P1200 (flying restart) = the drive wakes up, finds the conveyor still rolling, and catches it smoothly.',
      'P1210 never auto-restarts an F0001 overcurrent: a jam must be seen by a human first. That is not a bug, it is a philosophy.',
      '2-wire control (P0727 > 0) disables automatic restart - command loss is then your restart signal.',
    ],
    successNote: 'Ride-through is a systems decision: buffering energy, restarting automatically, and catching a spinning load.',
  },
  {
    id: 'pid',
    title: 'PID technologist controller (pressure loop)',
    minutes: 7,
    level: 'pro',
    intro:
      'Switch the driven load to the PUMP, enable the built-in PID (P2200), set a pressure setpoint and let the drive hold it while you disturb the consumption valve. Tune P2280 / P2285 like on a real water works.',
    objectives: [
      { label: 'Pump load + PID enabled (P2200 = 1) + setpoint P2240 = 80%', check: (e) => e.hw.load === 'pump' && e.params.P2200 === 1 && e.params.P2240 === 80 },
      { label: 'Drive modulating frequency on its own', check: (e, s) => s.pidActive && Math.abs(s.fOut) > 5 },
      { label: 'Pressure held at 2.56 bar +/- 0.08 for 8 s', check: (e, s) => s.pidHoldSec >= 8 },
    ],
    tips: [
      'The drive becomes the loop controller: PID output IS the frequency setpoint - the panel setpoint is then ignored.',
      'Gain too high = hunting (watch the frequency oscillate); integral too long = the process drifts before it answers.',
      'Setpoint is percent of full scale (3.2 bar here) - align P2240 with your transmitter scaling before touching gain.',
      'Disturb the valve 30% and watch recovery before you judge the tuning - a loop is only proven under disturbance.',
    ],
    successNote: 'The technologist controller saved a PLC and an analog loop: pressure steady under load changes.',
  },
  {
    id: 'safety',
    title: 'Safe Torque Off (STO)',
    minutes: 5,
    level: 'pro',
    intro:
      'Safety in one button. The standard CU240S has no integrated safety - switch to the CU240S F in the hardware drawer, then operate STO and observe the uncontrolled coast. That is why risk assessment decides whether you need SS1 instead.',
    objectives: [
      { label: 'Safety-capable control unit selected (CU240S F)', check: (e) => e.hw.cu === 'CU240S F' },
      { label: 'STO opened - drive in SAFE state (coasting)', check: (e, s) => s.sto && s.state === 'SAFE' },
      { label: 'STO closed again - drive back to normal control', check: (e, s) => !s.sto && e.hw.cu === 'CU240S F' && s.state !== 'SAFE' },
    ],
    tips: [
      'STO removes the energy but does NOT brake: with a high-inertia load the belt keeps rolling for seconds. If the machine must STOP, you need SS1 (controlled stop then STO).',
      'Integrated safety: SIL2 per IEC 61508, Category 3 per EN 954-1 - and the safety function must be acceptance-tested and documented after commissioning.',
      'Never wire STO as an everyday stop button - it is a safety function with a defined reaction time (~20 ms class).',
      'SLVC specifics: if the drive loses field orientation, OFF1/OFF3 cannot stop in a controlled way - OFF2 is the reliable path.',
    ],
    successNote: 'Safety functions are engineering, not accessories: category, reaction time, and a documented validation test.',
  },
];

export interface LessonProgress {
  id: string;
  done: boolean;
  stars: number;
  faults: number;
  paramChanges: number;
  at: number;
}

export function lessonStars(e: Engine, faults: number, paramChanges: number): number {
  if (faults === 0 && paramChanges <= 12) return 3;
  if (faults <= 1) return 2;
  return 1;
}

export function lessonFeedback(stars: number, faults: number): string {
  if (stars === 3) return 'Clean execution - as few parameter changes as a planned commissioning visit.';
  if (stars === 2) return `Solid, with ${faults} trip${faults === 1 ? '' : 's'} along the way. On site, every trip costs process time.`;
  return 'Many faults on the way - a field customer would have noticed. Plan parameter changes before touching the drive.';
}
