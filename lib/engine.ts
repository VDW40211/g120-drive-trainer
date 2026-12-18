// SINAMICS G120 training simulator - drive simulation engine
// Pure TypeScript, no React. The UI polls snap() at ~5 Hz, the 3D scene reads it per frame.
import { DEFAULT_PARAMS, PARAM_MAP, ParamCtx } from './catalog';

export type DriveState =
  | 'OFF' | 'READY' | 'RAMP_UP' | 'RAMP_DOWN' | 'RUN'
  | 'BLOCKED' | 'FAULT' | 'SAFE' | 'MOT_ID' | 'CALC';

export type LoadType = 'conveyor' | 'pump' | 'fan';
export type CuVariant = 'CU240S' | 'CU240S F' | 'CU240D';
export type PmVariant = 'PM240' | 'PM250' | 'PM260';

export interface Hardware {
  cu: CuVariant;
  pm: PmVariant;
  resistor: boolean;
  load: LoadType;
}

export interface EngineEvent {
  t: number;
  kind: 'fault' | 'alarm' | 'info' | 'warn' | 'param' | 'cmd';
  code: string;
  text: string;
}

export interface MotIdResult {
  rs: number; xs: number; xm: number; imag: number; quality: 'good' | 'degraded';
}

export interface Snap {
  t: number;
  state: DriveState;
  stateInfo: string;
  run: boolean;
  dir: 1 | -1;
  fSet: number;
  fOut: number;
  speedHz: number;
  n: number;
  I: number;
  Vdc: number;
  T: number;
  P: number;
  temp: number;
  fault: { code: string; text: string; at: number } | null;
  alarms: string[];
  motId: { phase: string; pct: number; left: number } | null;
  motIdResult: MotIdResult | null;
  commissioned: boolean;
  sto: boolean;
  pressure: number;
  valve: number;
  mains: number;
  blockedBelt: boolean;
  loadStep: boolean;
  pidActive: boolean;
  pidOutHz: number;
  pidHoldSec: number;
  dcBraking: boolean;
  chopperActive: boolean;
  hw: Hardware;
  paramChanges: number;
  ledRun: boolean;
}

const FN = 50;             // rated frequency model
const VDC_NOM = 565;
const VDC_TRIP = 820;      // F0002 threshold
const VDC_CHOPPER = 780;   // PM240 + resistor clamp
const VDC_REGEN = 615;     // PM250/260 feedback clamp
const VDC_MIN = 400;       // kinetic buffering floor
const HIST = 600;          // 60 s ring buffer at 0.1 s

export class Engine {
  t = 0;
  hw: Hardware = { cu: 'CU240S', pm: 'PM240', resistor: false, load: 'conveyor' };
  params: Record<string, number> = { ...DEFAULT_PARAMS };

  runReq = false;
  off2 = false;
  off3 = false;
  dir: 1 | -1 = 1;
  fSet = 25;
  fOut = 0;
  speedHz = 0;
  Vdc = VDC_NOM;
  temp = 40;
  fault: { code: string; text: string; at: number } | null = null;
  alarms = new Set<string>();
  events: EngineEvent[] = [];
  motId: { phase: string; pct: number; left: number; mode: number } | null = null;
  motIdResult: MotIdResult | null = null;
  calcTimer = 0;
  commissioned = false;
  sto = false;
  autorestartAt: number | null = null;

  // plant / scenarios
  pressure = 0;
  valve = 30;
  mains = 1;
  dipLeft = 0;
  blockBelt = false;
  loadStep = false;
  pidInteg = 0;
  pidOutHz = 0;
  pidHoldSec = 0;
  dcBrkLeft = 0;
  stallTimer = 0;
  startSpinCheck = 0;
  paramChanges = 0;
  cleanStop = false;
  stopFrom45 = false;
  chopperOn = false;
  kbufLogT = -5;
  uvTimer = 0;

  // lesson counters
  sawF0001 = 0; sawF0002 = 0; sawF0003 = 0; sawA0501 = 0; faultsTotal = 0;

  hist: { t: number; fOut: number; I: number; Vdc: number; T: number; n: number; p: number }[] = [];
  private snapCache: Snap | null = null;
  private lastSpeed = 0;
  I_now = 0;
  T_now = 0;

  constructor() {
    this.log('info', 'SYS', 'Trainer ready - SINAMICS G120 simulation core (fw V3.2 behaviour)');
  }

  // ------------------------------------------------------------------ params
  ctx(): ParamCtx {
    return {
      p0010: this.params.P0010 === 1,
      commissioned: this.commissioned,
      motIdRunning: !!this.motId,
      p1300: this.params.P1300,
      p0727: this.params.P0727,
      p2200: this.params.P2200,
    };
  }

  setParam(code: string, value: number): { ok: boolean; reason?: string } {
    const def = PARAM_MAP[code];
    if (!def) return { ok: false, reason: 'Unknown parameter' };
    if (this.fault && !['P1210', 'P1200', 'P1240', 'P0640'].includes(code)) {
      return { ok: false, reason: 'Drive is in fault - acknowledge the fault first' };
    }
    if (this.motId) return { ok: false, reason: 'Motor identification is running' };
    const v = Math.min(def.max, Math.max(def.min, value));
    const lock = def.lock?.(this.ctx());
    if (lock) return { ok: false, reason: lock };
    const old = this.params[code];
    this.params[code] = v;
    this.paramChanges++;
    this.log('param', code, `${code}: ${old} -> ${v} (${def.name})`);

    if (code === 'P0010' && v === 1) this.log('warn', 'P0010', 'Quick commissioning active - drive blocked for operation');
    if (code === 'P3900' && v >= 1 && this.params.P0010 === 1) {
      this.calcTimer = 1.5;
      this.log('info', 'CALC', 'Calculating motor model (P3900) ...');
    }
    if (code === 'P0970' && v === 1) this.factoryReset();
    if (code === 'P1300' && (v === 21 || v === 23)) {
      this.log('warn', 'P1300', 'Encoder mode selected but no encoder is installed in this trainer - not viable');
    }
    if (code === 'P1900' && v >= 2) {
      this.log('info', 'P1900', 'Motor identification armed - start it from the wizard or the diagnostics drawer');
    }
    if (code === 'P2200') {
      if (v === 0) { this.pidInteg = 0; this.pidOutHz = 0; }
      if (v === 1 && this.hw.load === 'conveyor') {
        this.log('warn', 'P2200', 'PID on a conveyor (constant torque) is unusual - switch the driven load to pump/fan in the hardware drawer');
      }
    }
    return { ok: true };
  }

  factoryReset() {
    const keep = this.params.P0003;
    this.params = { ...DEFAULT_PARAMS, P0003: keep };
    this.commissioned = false;
    this.motIdResult = null;
    this.runReq = false; this.fOut = 0; this.speedHz = 0;
    this.fault = null; this.alarms.clear();
    this.motId = null; this.pidInteg = 0; this.pidOutHz = 0;
    this.cleanStop = false; this.stopFrom45 = false;
    this.log('warn', 'P0970', 'Factory reset complete - all parameters at default, commissioning erased');
  }

  // ------------------------------------------------------------------ commands
  cmdOn() {
    if (this.sto) { this.log('warn', 'STO', 'Cannot power up while STO is active'); return; }
    if (this.fault) { this.log('warn', 'CMD', 'Drive is in fault - acknowledge first (fault reset)'); return; }
    if (this.params.P0010 === 1) { this.log('warn', 'P0010', 'Start blocked: quick commissioning active (P0010 = 1)'); return; }
    this.runReq = true; this.off2 = false; this.off3 = false;
    this.log('cmd', 'ON', this.params.P0727 === 0 ? 'ON/OFF1 pulse (3-wire) - run latched' : '2-wire: terminal high = ON');
    if (Math.abs(this.speedHz) > 3 && this.params.P1200 === 0) {
      this.startSpinCheck = 0.45;
    } else if (Math.abs(this.speedHz) > 3 && this.params.P1200 >= 1) {
      this.fOut = this.speedHz;
      this.log('info', 'P1200', `Flying restart - synchronised to rotating motor at ${this.speedHz.toFixed(1)} Hz`);
    }
  }
  cmdOff1() {
    if (!this.runReq && Math.abs(this.fOut) < 0.1) return;
    this.markStopIntent();
    this.runReq = false;
    this.log('cmd', 'OFF1', `OFF1 - ramp stop (P1121 = ${this.params.P1121} s)`);
  }
  cmdOff2() { this.markStopIntent(); this.runReq = false; this.off2 = true; this.log('cmd', 'OFF2', 'OFF2 - coast to standstill (uncontrolled)'); }
  cmdOff3() { this.markStopIntent(); this.runReq = false; this.off3 = true; this.log('cmd', 'OFF3', `OFF3 - quick stop (P1135 = ${this.params.P1135} s)`); }
  faultReset() {
    if (!this.fault) return;
    this.log('cmd', 'RESET', `Fault ${this.fault.code} acknowledged`);
    this.fault = null; this.alarms.clear(); this.fOut = 0; this.stallTimer = 0; this.autorestartAt = null; this.uvTimer = 0;
  }
  setSetpoint(hz: number) { this.fSet = Math.max(0, Math.min(this.params.P1081, hz)); }
  setDir(d: 1 | -1) {
    if (Math.abs(this.speedHz) > 2) { this.log('warn', 'DIR', 'Do not reverse at speed - bring the motor to standstill first'); return; }
    this.dir = d;
  }

  // ------------------------------------------------------------------ scenarios
  mainsDip(sec = 1.2) { this.dipLeft = sec; this.log('warn', 'MAINS', `Mains dip started (${sec} s at 55% voltage)`); }
  setBlockBelt(on: boolean) {
    this.blockBelt = on;
    this.log(on ? 'warn' : 'info', 'FIELD', on ? 'Foreign object jammed the conveyor belt - load torque locked' : 'Belt cleared - object removed');
  }
  setLoadStep(on: boolean) {
    this.loadStep = on;
    this.log('info', 'FIELD', on ? 'Load step +30% applied' : 'Load step removed');
  }
  setValve(pct: number) { this.valve = pct; }
  setSTO(on: boolean) {
    if (on && this.hw.cu !== 'CU240S F') { this.log('warn', 'STO', 'This control unit has no integrated safety - select CU240S F in the hardware drawer'); return; }
    this.sto = on;
    if (on) { this.runReq = false; this.off2 = true; this.log('warn', 'STO', 'STO opened - safe state: power removed, motor coasts (SIL2 / IEC 61508, Cat.3 / EN 954-1)'); }
    else { this.off2 = false; this.log('info', 'STO', 'STO closed - drive ready again'); }
  }
  setHw(partial: Partial<Hardware>) {
    const prev = { ...this.hw };
    if (partial.pm && partial.pm !== 'PM240' && partial.resistor !== false) partial.resistor = false;
    this.hw = { ...this.hw, ...partial };
    if (this.hw.pm !== 'PM240') this.hw.resistor = false;
    if (partial.load && partial.load !== prev.load) this.pressure = 0;
    if (this.hw.cu !== 'CU240S F' && this.sto) { this.sto = false; this.off2 = false; }
    if (JSON.stringify(prev) !== JSON.stringify(this.hw)) {
      this.log('info', 'HW', `Hardware: ${this.hw.cu} + ${this.hw.pm}${this.hw.resistor ? ' + braking resistor' : ''} - load: ${this.hw.load}`);
    }
  }

  endQuickComm() {
    if (this.calcTimer > 0) return;
    this.calcTimer = 1.5;
    this.log('info', 'P3900', 'Calculating motor model ...');
  }

  runMotorId() {
    if (this.motId || !this.commissioned) return;
    if (this.params.P1900 < 2) { this.log('warn', 'P1900', 'Set P1900 = 2 or 3 first'); return; }
    this.motId = { phase: 'Standstill measurement (ECD)', pct: 0, left: 18, mode: this.params.P1900 };
    this.log('info', 'P1900', `Motor identification started (${this.params.P1900 === 3 ? 'standstill + magnetizing curve' : 'standstill ECD'}) - motor must be COLD`);
  }

  // ------------------------------------------------------------------ model helpers
  polePairs(): number {
    const sync = Math.ceil(this.params.P0311 / 300) * 300; // 1450 -> 1500
    return Math.max(1, Math.round((60 * FN) / sync));
  }
  rpmNow(): number { return this.speedHz * 60 / this.polePairs(); }
  ratedTorque(): number { return (this.params.P0307 * 1000) / (2 * Math.PI * (this.params.P0311 / 60)); }

  private motorTorqueAvail(f: number): number {
    const mode = this.params.P1300;
    const boost = this.params.P1310 / 100;
    if (mode >= 20) return 0.95;                          // SLVC / torque control
    const vf = Math.min(1, f / FN);
    if (mode === 1 || mode === 6) return Math.min(0.9, 0.9 * vf + 0.12); // FCC
    if (mode === 2) return 0.9 * vf * vf + 0.05;          // parabolic
    const boostHelp = boost * 1.4 * (f < 15 ? 1 : 0.25);
    return Math.min(0.92, 0.9 * vf + boostHelp + 0.06);   // linear / textile / Imax
  }

  private loadTorque(): { rolling: number; breakaway: number; J: number } {
    const s = Math.abs(this.speedHz) / FN;
    if (this.hw.load === 'conveyor') {
      return {
        rolling: 0.22 + (this.loadStep ? 0.12 : 0),
        breakaway: 0.25,
        J: 0.28,
      };
    }
    if (this.hw.load === 'pump') return { rolling: 0.55 * s * s + 0.04, breakaway: 0.12, J: 0.07 };
    return { rolling: 0.38 * s * s + 0.02, breakaway: 0.10, J: 0.16 }; // fan
  }

  private slipHz(torquePU: number): number {
    const slipComp = 1 - Math.min(100, this.params.P1335) / 100;
    return Math.max(0, 1.67 * torquePU * slipComp);
  }

  private log(kind: EngineEvent['kind'], code: string, text: string) {
    this.events.unshift({ t: this.t, kind, code, text });
    if (this.events.length > 80) this.events.length = 80;
  }

  private markStopIntent() { this.stopFrom45 = Math.abs(this.speedHz) > 40; this.cleanStop = false; }

  // ------------------------------------------------------------------ main tick
  tick(dt: number) {
    const p = this.params;
    this.t += dt;

    // mains dip
    if (this.dipLeft > 0) {
      this.dipLeft -= dt;
      this.mains = 0.55;
      if (this.dipLeft <= 0) { this.mains = 1; this.log('info', 'MAINS', 'Mains restored'); }
    } else this.mains = 1;

    // motor identification
    if (this.motId) { this.tickMotId(dt); this.tickVdc(dt); this.pushHist(); return; }

    // quick commissioning calculation
    if (this.calcTimer > 0) {
      this.calcTimer -= dt;
      if (this.calcTimer <= 0) {
        this.commissioned = true;
        this.params.P0010 = 0;
        this.params.P3900 = 0;
        this.log('info', 'P3900', 'Quick commissioning complete - motor model calculated, drive ready to run');
      }
    }

    // DC injection braking countdown
    if (this.dcBrkLeft > 0) {
      this.dcBrkLeft -= dt;
      if (this.dcBrkLeft <= 0) this.log('info', 'P1230', 'DC braking finished - motor held at standstill');
    }

    // automatic restart
    if (this.fault && this.autorestartAt !== null && this.t >= this.autorestartAt) {
      this.autorestartAt = null;
      this.fault = null; this.alarms.clear(); this.fOut = 0; this.uvTimer = 0;
      this.runReq = true; // ON command still applied (as with a latched terminal)
      this.log('info', 'P1210', 'Automatic restart: fault self-acknowledged, restarting (P1210 = ' + p.P1210 + ')');
      if (Math.abs(this.speedHz) > 3 && p.P1200 >= 1) {
        this.fOut = this.speedHz;
        this.log('info', 'P1200', 'Flying restart - catching the still-rotating motor at ' + this.speedHz.toFixed(1) + ' Hz');
      }
    }

    // start into spinning motor without flying restart
    if (this.startSpinCheck > 0 && this.runReq) {
      this.startSpinCheck -= dt;
      if (this.startSpinCheck <= 0 && Math.abs(this.speedHz) > 3 && p.P1200 === 0) {
        this.trip('F0001', 'Overcurrent - restart into rotating motor without flying restart (P1200)');
      }
    }

    // faulted: inverter switched off, motor coasts
    if (this.fault) {
      this.speedHz *= Math.exp(-dt / 2.5);
      if (Math.abs(this.speedHz) < 0.05) this.speedHz = 0;
      this.fOut = 0;
      this.I_now = 0; this.T_now = 0;
      this.alarms.clear();
      this.tickThermal(dt);
      this.tickPlant(dt);
      this.Vdc += (VDC_NOM * this.mains - this.Vdc) * Math.min(1, dt / 0.3);
      this.pushHist();
      this.snapshotState();
      return;
    }

    // STO / coast
    if (this.sto || this.off2) {
      this.speedHz *= Math.exp(-dt / 5);
      if (Math.abs(this.speedHz) < 0.05) this.speedHz = 0;
      this.fOut = 0;
      this.I_now = 0; this.T_now = 0;
      this.alarms.clear();
      this.tickThermal(dt);
      this.tickPlant(dt);
      this.Vdc = VDC_NOM * this.mains;
      this.pushHist();
      this.snapshotState();
      return;
    }

    // frequency ramping ------------------------------------------------------
    if (!this.fault && this.runReq && !this.off3) {
      let target: number;
      if (p.P2200 === 1 && (this.hw.load === 'pump' || this.hw.load === 'fan')) {
        this.tickPID(dt);
        target = this.pidOutHz;
      } else {
        target = this.fSet;
      }
      target = Math.max(p.P1080, Math.min(p.P1081, target)) * this.dir;
      const rampTime = target > this.fOut ? p.P1120 : p.P1121;
      const df = (p.P1081 / Math.max(0.5, rampTime)) * dt;
      const prev = this.fOut;
      this.fOut += Math.max(-df, Math.min(df, target - this.fOut));
      if (prev > this.fOut + 1e-6 && Math.abs(this.speedHz) > 5 && p.P1240 === 1 && this.Vdc > 700) {
        this.fOut = prev; // Vdc-max controller stretches the ramp
      }
    } else if (this.off3 && !this.fault) {
      const df = (p.P1081 / Math.max(0.5, p.P1135)) * dt;
      this.fOut -= Math.min(df, Math.abs(this.fOut)) * Math.sign(this.fOut || 1);
      if (Math.abs(this.fOut) < 0.1) { this.fOut = 0; this.off3 = false; }
    } else if (!this.fault && Math.abs(this.fOut) > 0) {
      const df = (p.P1081 / Math.max(0.5, p.P1121)) * dt;
      const prev = this.fOut;
      this.fOut -= Math.min(df, Math.abs(this.fOut)) * Math.sign(this.fOut);
      if (prev > this.fOut + 1e-6 && Math.abs(this.speedHz) > 5 && p.P1240 === 1 && this.Vdc > 700) this.fOut = prev;
      if (Math.abs(this.fOut) < 0.1) {
        this.fOut = 0;
        if (Math.abs(this.speedHz) < 9 && this.stopFrom45 && !this.fault) {
          this.cleanStop = true;
          this.log('info', 'STOP', `Standstill reached cleanly${this.hw.resistor ? ' (chopper absorbed the braking energy)' : ''}${p.P1236 > 0 ? ' (compound braking)' : ''}`);
        }
        if (p.P1230 === 1 && this.dcBrkLeft <= 0) {
          this.dcBrkLeft = p.P1233;
          this.log('info', 'P1230', `DC injection braking: ${p.P1232}% In for ${p.P1233} s`);
        }
      }
    }

    if (!this.fault) this.tickMechanics(dt);
    this.tickVdc(dt);
    this.tickThermal(dt);
    this.tickPlant(dt);
    this.pushHist();
    this.snapshotState();
  }

  // ------------------------------------------------------------------ mechanics
  private tickMechanics(dt: number) {
    const p = this.params;
    const f = Math.abs(this.fOut);
    const Tn = this.ratedTorque();

    if (f < 0.02 && this.dcBrkLeft <= 0) {
      // inverter de-energized: motor coasts on friction
      this.speedHz *= Math.exp(-dt / 2.2);
      if (Math.abs(this.speedHz) < 0.05) this.speedHz = 0;
      this.I_now = 0; this.T_now = 0;
      this.alarms.delete('A0501');
      this.stallTimer = 0;
      return;
    }
    if (this.dcBrkLeft > 0) {
      this.speedHz = Math.max(0, this.speedHz - 40 * dt);
      this.I_now = (p.P1232 / 100) * p.P0305;
      this.T_now = -0.5 * Tn;
      return;
    }

    const ta = this.motorTorqueAvail(f);
    const { rolling, breakaway, J } = this.loadTorque();
    const speedPU = Math.abs(this.speedHz) / FN;
    const tl = speedPU < 0.03 ? breakaway : rolling;
    let Tm: number;

    if (ta <= tl) {
      // torque deficit: motor stalls while frequency is up
      this.speedHz = Math.max(0, this.speedHz - 22 * dt);
      Tm = ta;
    } else {
      const steady = Math.max(0, f - this.slipHz(tl));
      if (this.speedHz < steady - 0.2) {
        const accelHz = ((ta - tl) / Math.max(0.06, J)) * 3.2; // Hz/s per pu
        this.speedHz = Math.min(steady, this.speedHz + accelHz * dt);
      } else if (this.speedHz > steady + 0.2) {
        // frequency falling: shaft tracks the ramp (rate-limited, never below steady)
        this.speedHz = Math.max(steady, this.speedHz - 40 * dt);
      } else {
        this.speedHz = steady;
      }
      this.speedHz = Math.min(this.speedHz, f);
      Tm = tl;
    }

    // current model
    let Ipu = 0.32 + 0.72 * Math.max(0, Tm);
    const vfWeak = p.P1300 < 20;
    if (vfWeak && f > 1 && f < 20 && p.P1310 === 0) Ipu += 1.3 * (20 - f) / 20;
    const slipExcess = Math.max(0, f - this.speedHz - 1.8);
    if (f > 2) Ipu += 3.0 * slipExcess / Math.max(4, f);
    const Ilim = p.P0640 / 100;
    if (Ipu > Ilim) { this.alarms.add('A0501'); this.sawA0501++; Ipu = Ilim; }
    else this.alarms.delete('A0501');
    this.I_now = Ipu * p.P0305;
    this.T_now = Tm * Tn;

    // stall / blocked protection
    if (f > 3 && this.speedHz < 0.5 && this.runReq) {
      this.stallTimer += dt;
      if (this.stallTimer > 3.0) this.trip('F0001', 'Overcurrent - motor stalled / blocked load (inspect mechanically before restart)');
    } else this.stallTimer = 0;
  }

  // ------------------------------------------------------------------ DC link
  private tickVdc(dt: number) {
    const p = this.params;
    const base = VDC_NOM * this.mains - 0.06 * (this.I_now / Math.max(1, p.P0305));

    // kinetic buffering: motor feeds DC link from its inertia during mains dip
    if (this.mains < 1 && p.P1240 === 1 && Math.abs(this.speedHz) > 8) {
      this.speedHz = Math.max(0, this.speedHz - 4.5 * dt);
      this.fOut = Math.min(this.fOut, this.speedHz);
      this.Vdc = Math.max(VDC_MIN, this.Vdc - 18 * dt); // held by inertia, slowly pulled down
      this.lastSpeed = this.speedHz;
      if (this.t - this.kbufLogT > 1.5) {
        this.kbufLogT = this.t;
        this.log('warn', 'P1240', 'Kinetic buffering active - motor inertia holds the DC link (speed drops)');
      }
      return;
    }

    // regenerative energy from deceleration (integrated DC-link charge)
    const alpha = (this.speedHz - this.lastSpeed) / dt; // Hz/s
    const { rolling, J } = this.loadTorque();
    const Tn = this.ratedTorque();
    const Tl = rolling * Tn;
    const omega = 2 * Math.PI * Math.abs(this.speedHz) / this.polePairs();
    const Tm = J * (alpha * 2 * Math.PI / this.polePairs()) + Tl; // net shaft torque
    this.lastSpeed = this.speedHz;

    if (Tm < -1 && Math.abs(this.fOut) > 1 && Math.abs(this.speedHz) > 4) {
      let Preg = Math.abs(Tm) * omega * 0.78;
      if (p.P1236 > 0 && p.P1300 < 20) Preg *= Math.max(0.15, 1 - (p.P1236 / 100) * 0.85);
      const Ceff = 0.004;
      this.Vdc += (Preg / (Ceff * Math.max(200, this.Vdc))) * dt;
    } else {
      // no regeneration: relax toward the supply-derived base voltage
      this.Vdc += (base - this.Vdc) * Math.min(1, dt / 0.25);
    }

    // braking hardware clamps
    if (this.hw.pm === 'PM240' && this.hw.resistor && this.Vdc > VDC_CHOPPER) {
      this.Vdc = VDC_CHOPPER;
      if (!this.chopperOn) { this.chopperOn = true; this.log('info', 'CHOP', 'Braking chopper active - energy dissipated in resistor (PM240)'); }
    } else this.chopperOn = false;
    if (this.hw.pm !== 'PM240' && this.Vdc > VDC_REGEN) this.Vdc = VDC_REGEN; // PM250/260 feed back

    this.Vdc = Math.max(180, Math.min(1400, this.Vdc));

    // undervoltage
    if (this.mains < 1 && this.Vdc < 350 && p.P1240 === 0 && Math.abs(this.fOut) > 1) {
      this.uvTimer += dt;
      if (this.uvTimer > 0.12) this.trip('F0003', 'DC-link undervoltage - mains dip without ride-through (P1240 / P1210)');
    } else this.uvTimer = 0;
    if (this.Vdc > VDC_TRIP) {
      this.trip('F0002', 'DC-link overvoltage - regenerative energy on ramp-down (longer P1121, braking resistor, P1236 or P1240)');
    }
  }

  // ------------------------------------------------------------------ thermal
  private tickThermal(dt: number) {
    const load = this.I_now / Math.max(1, this.params.P0305);
    this.temp += (load * load * 0.16 - Math.max(0, this.temp - 40) * 0.0055) * dt;
    this.temp = Math.max(40, Math.min(120, this.temp));
    if (this.temp > 85) this.alarms.add('A0511');
    else this.alarms.delete('A0511');
  }

  // ------------------------------------------------------------------ plant
  private tickPlant(dt: number) {
    if (this.hw.load !== 'pump' && this.hw.load !== 'fan') { this.pressure = 0; return; }
    const s = Math.abs(this.speedHz) / FN;
    const pumpP = 3.2 * s * s;
    const consumption = 1.0 * (this.valve / 100);
    const target = Math.max(0, pumpP - consumption);
    const tau = this.hw.load === 'pump' ? 2.6 : 1.4;
    this.pressure += (target - this.pressure) * (dt / tau);

    // PID hold tracking (for lesson evaluation)
    const band = Math.abs(this.pressure - (this.params.P2240 / 100) * 3.2) < 0.08;
    if (this.params.P2200 === 1 && band && this.runReq) this.pidHoldSec += dt;
    else this.pidHoldSec = 0;
  }

  private tickPID(dt: number) {
    const p = this.params;
    const targetBar = (p.P2240 / 100) * 3.2;
    const e = targetBar - this.pressure; // bar
    this.pidInteg = Math.max(-25, Math.min(25, this.pidInteg + e * dt));
    const u = p.P2280 * e + (p.P2285 > 0 ? this.pidInteg / p.P2285 : 0);
    const hz = Math.max(0, Math.min(p.P1081, 15 + u * 14));
    const df = (p.P1081 / Math.max(0.5, p.P1120)) * dt * 2;
    this.pidOutHz += Math.max(-df, Math.min(df, hz - this.pidOutHz));
    this.pidOutHz = Math.max(0, Math.min(p.P1081, this.pidOutHz));
  }

  // ------------------------------------------------------------------ motor id
  private tickMotId(dt: number) {
    const m = this.motId!;
    m.left -= dt;
    const total = 18;
    const done = total - m.left;
    m.pct = Math.min(100, (done / total) * 100);
    if (done < 6) { m.phase = 'Standstill measurement (ECD) - current pulses'; this.speedHz = 0; }
    else if (done < 12) { m.phase = 'Measuring rotor time constant'; }
    else if (m.mode === 3 && done < 17) { m.phase = 'Magnetizing characteristic (slow rotation)'; this.speedHz = Math.min(6, this.speedHz + 2 * dt); }
    else { m.phase = 'Calculating equivalent circuit'; if (m.mode !== 3) this.speedHz = Math.max(0, this.speedHz - 5 * dt); }
    this.I_now = (0.5 + 0.35 * Math.abs(Math.sin(this.t * 2.5))) * this.params.P0305;
    this.T_now = 0;
    this.fOut = 0;
    if (m.left <= 0) {
      const cold = this.temp < 55;
      this.motIdResult = { rs: 1.21, xs: 3.62, xm: 47.4, imag: 31, quality: cold ? 'good' : 'degraded' };
      this.log(cold ? 'info' : 'warn', 'P1900',
        cold ? 'Motor identification complete - equivalent circuit stored (cold motor: good measurement)'
          : 'Motor identification complete BUT motor was warm - stator resistance too high, re-run when cold');
      this.speedHz = 0; this.fOut = 0;
      this.motId = null;
    }
  }

  // ------------------------------------------------------------------ trip
  private trip(code: string, text: string) {
    if (this.fault) return;
    this.fault = { code, text, at: this.t };
    this.faultsTotal++;
    if (code === 'F0001') this.sawF0001++;
    if (code === 'F0002') this.sawF0002++;
    if (code === 'F0003') this.sawF0003++;
    this.runReq = false;
    this.log('fault', code, `${code} - ${text}`);
    const p1210 = this.params.P1210;
    if (code === 'F0003' && (p1210 === 1 || p1210 === 3)) this.autorestartAt = this.t + 1.6;
    if (code === 'F0002' && (p1210 === 2 || p1210 === 3)) this.autorestartAt = this.t + 3.0;
  }

  private pushHist() {
    this.hist.push({
      t: this.t, fOut: this.fOut, I: this.I_now, Vdc: this.Vdc,
      T: this.T_now, n: this.rpmNow(), p: this.pressure,
    });
    if (this.hist.length > HIST) this.hist.shift();
  }

  // ------------------------------------------------------------------ snapshot
  snapshotState(): Snap {
    let state: DriveState = 'OFF';
    let info = '';
    const p = this.params;
    if (this.sto) { state = 'SAFE'; info = 'Safe torque off - power removed'; }
    else if (this.fault) { state = 'FAULT'; info = this.fault.code + ' - ' + this.fault.text; }
    else if (this.motId) { state = 'MOT_ID'; info = this.motId.phase; }
    else if (this.calcTimer > 0) { state = 'CALC'; info = 'Calculating motor model'; }
    else if (p.P0010 === 1) { state = 'BLOCKED'; info = 'Quick commissioning (P0010 = 1)'; }
    else if (this.off2) { state = 'OFF'; info = 'Coasting (OFF2)'; }
    else if (this.off3) { state = 'RAMP_DOWN'; info = 'Quick stop OFF3'; }
    else if (this.runReq) {
      const target = (p.P2200 === 1 && (this.hw.load === 'pump' || this.hw.load === 'fan')) ? this.pidOutHz : this.fSet;
      if (this.blockBelt && this.speedHz < 0.5) { state = 'RUN'; info = 'Torque limit - belt stalled'; }
      else if (Math.abs(Math.abs(this.fOut) - target) < 0.4 && this.speedHz > 0.1) { state = 'RUN'; }
      else { state = Math.abs(this.fOut) < target ? 'RAMP_UP' : 'RAMP_DOWN'; }
      if (this.fault) { state = 'FAULT'; }
    }
    const snap: Snap = {
      t: this.t, state, stateInfo: info, run: this.runReq, dir: this.dir,
      fSet: this.fSet, fOut: this.fOut, speedHz: this.speedHz, n: this.rpmNow(),
      I: this.I_now, Vdc: this.Vdc, T: this.T_now,
      P: Math.abs(this.T_now) * (Math.abs(this.speedHz) * 2 * Math.PI) / 1000 / 4,
      temp: this.temp, fault: this.fault, alarms: [...this.alarms],
      motId: this.motId ? { phase: this.motId.phase, pct: this.motId.pct, left: this.motId.left } : null,
      motIdResult: this.motIdResult, commissioned: this.commissioned, sto: this.sto,
      pressure: this.pressure, valve: this.valve, mains: this.mains,
      blockedBelt: this.blockBelt, loadStep: this.loadStep,
      pidActive: p.P2200 === 1 && (this.hw.load === 'pump' || this.hw.load === 'fan'),
      pidOutHz: this.pidOutHz, pidHoldSec: this.pidHoldSec, dcBraking: this.dcBrkLeft > 0, chopperActive: this.chopperOn,
      hw: { ...this.hw }, paramChanges: this.paramChanges, ledRun: this.runReq && !this.fault,
    };
    this.snapCache = snap;
    return snap;
  }
  snap(): Snap { return this.snapCache ?? this.snapshotState(); }
}
