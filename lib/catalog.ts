// SINAMICS G120 training simulator - parameter catalog
// Values verified against A5E01137279 (G120 function manual, fw V3.2)

export type ParamGroup =
  | 'commissioning' | 'motor' | 'control' | 'ramps'
  | 'braking' | 'restart' | 'io' | 'pid';

export interface ParamCtx {
  p0010: boolean;          // quick commissioning mode active
  commissioned: boolean;   // P3900 finished
  motIdRunning: boolean;
  p1300: number;           // control mode
  p0727: number;           // 2/3-wire
  p2200: number;           // PID active
}

export interface ParamDef {
  code: string;
  name: string;
  unit?: string;
  min: number;
  max: number;
  step: number;
  enum?: Record<number, string>;
  group: ParamGroup;
  level: 1 | 2 | 3;         // required P0003 access level
  desc: string;
  lock?: (ctx: ParamCtx) => string | null; // returns reason when locked
}

export const GROUP_LABEL: Record<ParamGroup, string> = {
  commissioning: 'Commissioning',
  motor: 'Motor data',
  control: 'Control mode',
  ramps: 'Ramps & limits',
  braking: 'Braking / DC link',
  restart: 'Restart',
  io: 'I/O & commands',
  pid: 'PID technologist',
};

export const PARAMS: ParamDef[] = [
  // ---- commissioning -------------------------------------------------
  { code: 'P0003', name: 'Access level', group: 'commissioning', level: 1, min: 1, max: 3, step: 1,
    enum: { 1: '1 Standard', 2: '2 Extended', 3: '3 Expert' },
    desc: 'Filter for the visible parameter set. Raise it when a parameter you expect is not shown.' },
  { code: 'P0010', name: 'Commissioning mode', group: 'commissioning', level: 1, min: 0, max: 1, step: 1,
    enum: { 0: '0 Ready', 1: '1 Quick commissioning' },
    desc: 'In quick commissioning the drive is blocked for operation and motor data becomes editable.' },
  { code: 'P3900', name: 'Quick commissioning end', group: 'commissioning', level: 1, min: 0, max: 3, step: 1,
    enum: { 0: '0 No change', 1: '1 End + calculate', 2: '2 End, motor reset only' },
    desc: 'Completes quick commissioning: motor model is calculated, P0010 returns to 0, drive is ready to run.',
    lock: (c) => (c.p0010 ? null : 'Only meaningful while P0010 = 1 (quick commissioning active)') },
  { code: 'P0970', name: 'Factory reset', group: 'commissioning', level: 3, min: 0, max: 1, step: 1,
    enum: { 0: '0 No', 1: '1 Reset' },
    desc: 'Resets the drive to factory defaults and erases the commissioning. Use it to start the training from scratch.' },

  // ---- motor ---------------------------------------------------------
  { code: 'P0300', name: 'Motor type', group: 'motor', level: 1, min: 1, max: 2, step: 1,
    enum: { 1: '1 Induction', 2: '2 Synchronous' },
    desc: 'Induction motors are the standard case for G120 commissioning.',
    lock: (c) => (c.p0010 ? null : 'Locked - set P0010 = 1 to edit motor data') },
  { code: 'P0304', name: 'Rated motor voltage', unit: 'V', group: 'motor', level: 1, min: 85, max: 650, step: 1,
    desc: 'From the motor nameplate. For a 400 V low-voltage motor connect for 400 V star/delta as plated.',
    lock: (c) => (c.p0010 ? null : 'Locked - set P0010 = 1 to edit motor data') },
  { code: 'P0305', name: 'Rated motor current', unit: 'A', group: 'motor', level: 1, min: 0.1, max: 200, step: 0.1,
    desc: 'Motor nameplate current. Drives current limit and thermal model are derived from it.',
    lock: (c) => (c.p0010 ? null : 'Locked - set P0010 = 1 to edit motor data') },
  { code: 'P0307', name: 'Rated motor power', unit: 'kW', group: 'motor', level: 1, min: 0.1, max: 100, step: 0.1,
    desc: 'Mechanical shaft power from the nameplate.',
    lock: (c) => (c.p0010 ? null : 'Locked - set P0010 = 1 to edit motor data') },
  { code: 'P0308', name: 'Rated motor cos phi', group: 'motor', level: 1, min: 0.1, max: 1, step: 0.01,
    desc: 'Power factor from the nameplate, used for the motor model.',
    lock: (c) => (c.p0010 ? null : 'Locked - set P0010 = 1 to edit motor data') },
  { code: 'P0311', name: 'Rated motor speed', unit: 'rpm', group: 'motor', level: 1, min: 100, max: 3600, step: 1,
    desc: 'Nameplate speed at 50 Hz. Determines the number of pole pairs (2p = 4 for 1450 rpm).' },
  { code: 'P1900', name: 'Motor identification', group: 'motor', level: 2, min: 0, max: 3, step: 1,
    enum: { 0: '0 Disabled', 1: '1 All measurements + rotation', 2: '2 Standstill (ECD)', 3: '3 Standstill + magnetizing curve' },
    desc: 'Measures the equivalent circuit. Set 2 or 3, then start the measurement. Motor must be COLD and, for hoists, never with a suspended load.',
    lock: (c) => (c.commissioned ? null : 'Run quick commissioning first (P3900)') },

  // ---- control -------------------------------------------------------
  { code: 'P1300', name: 'Control mode', group: 'control', level: 1, min: 0, max: 23, step: 1,
    enum: {
      0: '0 V/f linear', 1: '1 V/f FCC', 2: '2 V/f parabolic', 3: '3 V/f programmable',
      5: '5 V/f textile', 6: '6 V/f textile FCC', 19: '19 V/f with Imax control',
      20: '20 Sensorless vector (SLVC)', 21: '21 Vector + encoder',
      22: '22 Torque control (SLVC)', 23: '23 Torque control + encoder',
    },
    desc: 'V/f modes: simple and robust. SLVC (20): full torque at low speed without encoder - the usual choice for conveyors. 21-23 need an encoder that this trainer does not have.' },
  { code: 'P1310', name: 'Continuous boost', unit: '%', group: 'control', level: 2, min: 0, max: 30, step: 1,
    desc: 'Adds voltage at low frequency in V/f mode to overcome stator resistance. 15-25% fixes weak starting torque of short cables/low-freq starts.' },
  { code: 'P1335', name: 'Slip compensation', unit: '%', group: 'control', level: 2, min: 0, max: 100, step: 1,
    desc: 'In V/f mode: raises frequency proportionally to load so speed stays nearly constant. A cheap "poor man\u2019s vector control".' },
  { code: 'P1080', name: 'Min frequency', unit: 'Hz', group: 'control', level: 1, min: 0, max: 10, step: 0.5,
    desc: 'Lower output frequency clamp. Beware: motor cooling at low speed + high torque.' },
  { code: 'P1081', name: 'Max frequency', unit: 'Hz', group: 'control', level: 1, min: 10, max: 100, step: 1,
    desc: 'Upper output frequency clamp - setpoint is also limited by this.' },

  // ---- ramps ---------------------------------------------------------
  { code: 'P1120', name: 'Ramp-up time', unit: 's', group: 'ramps', level: 1, min: 0.5, max: 60, step: 0.5,
    desc: '0 -> max frequency. Short ramps pull current - watch the current limit.' },
  { code: 'P1121', name: 'Ramp-down time', unit: 's', group: 'ramps', level: 1, min: 0.5, max: 60, step: 0.5,
    desc: 'max frequency -> 0. Too short = regenerative energy = DC-link overvoltage F0002 (unless braking is installed).' },
  { code: 'P1135', name: 'OFF3 quick-stop ramp', unit: 's', group: 'ramps', level: 2, min: 0.5, max: 10, step: 0.5,
    desc: 'Ramp used by the OFF3 command - the emergency-stop path of the drive.' },
  { code: 'P0640', name: 'Current limit', unit: '%', group: 'ramps', level: 1, min: 100, max: 400, step: 10,
    desc: 'Motor current limit relative to P0305. 150% is a sane default for induction motors.' },

  // ---- braking -------------------------------------------------------
  { code: 'P1230', name: 'DC braking enable', group: 'braking', level: 2, min: 0, max: 1, step: 1,
    enum: { 0: '0 Off', 1: '1 DC injection braking' },
    desc: 'Injects DC into the stator at the end of a ramp to hold the motor at standstill. Typical for fans and pumps that must not creep.' },
  { code: 'P1232', name: 'DC braking current', unit: '%', group: 'braking', level: 2, min: 0, max: 100, step: 5,
    desc: 'DC braking current as % of rated motor current. Keep it moderate - DC heating is not ventilated at standstill.' },
  { code: 'P1233', name: 'DC braking duration', unit: 's', group: 'braking', level: 2, min: 0, max: 10, step: 0.5,
    desc: 'How long the DC current is held after the ramp reaches low frequency.' },
  { code: 'P1236', name: 'Compound braking', unit: '%', group: 'braking', level: 2, min: 0, max: 250, step: 10,
    desc: 'V/f modes only: superimposes DC current pulses during deceleration to consume regenerative energy in the motor. Cheap braking without a resistor.',
    lock: (c) => (c.p1300 < 20 ? null : 'Only available in V/f modes (P1300 < 20)') },
  { code: 'P1240', name: 'DC-link voltage controller', group: 'braking', level: 2, min: 0, max: 2, step: 1,
    enum: { 0: '0 Disabled', 1: '1 Enabled (Vdc-max + kinetic buffering)' },
    desc: 'Vdc-max: stretches the ramp-down when the DC link rises (prevents F0002). Kinetic buffering: on a mains dip the motor feeds the DC link from its inertia (ride-through).' },

  // ---- restart -------------------------------------------------------
  { code: 'P1200', name: 'Flying restart', group: 'restart', level: 2, min: 0, max: 6, step: 1,
    enum: { 0: '0 Disabled', 1: '1 Search from setpoint', 2: '2 Search from standstill' },
    desc: 'Synchronises the drive to a still-rotating motor instead of tripping on overcurrent. Essential after mains dips on high-inertia loads.' },
  { code: 'P1210', name: 'Automatic restart', group: 'restart', level: 2, min: 0, max: 3, step: 1,
    enum: { 0: '0 Disabled', 1: '1 After mains dip (F0003)', 2: '2 After fault (F0002)', 3: '3 Both' },
    desc: 'Self-reset of selected faults and automatic restart. F0001 (overcurrent) is deliberately excluded - a real jam must be inspected first.',
    lock: (c) => (c.p0727 === 0 ? null : 'Automatic restart is disabled in 2-wire control (P0727 > 0)') },

  // ---- I/O -----------------------------------------------------------
  { code: 'P0727', name: 'Command mode (2/3-wire)', group: 'io', level: 2, min: 0, max: 3, step: 1,
    enum: { 0: '0 Three-wire (pulse)', 1: '1 Two-wire (level)', 2: '2 Two-wire, inverted', 3: '3 Two-wire, separate dir' },
    desc: '3-wire: edge-triggered pulses for ON/OFF (default). 2-wire: terminal level = command - note: automatic restart (P1210) is then disabled.' },

  // ---- PID -----------------------------------------------------------
  { code: 'P2200', name: 'PID enable', group: 'pid', level: 2, min: 0, max: 1, step: 1,
    enum: { 0: '0 Off', 1: '1 Technologist controller' },
    desc: 'Closes the loop: the setpoint becomes a process quantity (pressure/flow) instead of motor frequency. The drive trims its own frequency.' },
  { code: 'P2240', name: 'PID main setpoint', unit: '%', group: 'pid', level: 2, min: 0, max: 100, step: 1,
    desc: 'Process setpoint. In this trainer: % of 3.2 bar system pressure on the pump/fan demo.' },
  { code: 'P2280', name: 'PID gain', group: 'pid', level: 2, min: 0, max: 25, step: 0.1,
    desc: 'Proportional gain. Too high = oscillation. Start at ~1.5 and trim.' },
  { code: 'P2285', name: 'PID integral time', unit: 's', group: 'pid', level: 2, min: 0, max: 100, step: 0.5,
    desc: 'Integral time. Too small = overshoot/hunting; too large = slow trimming. 5-15 s works for pressure loops.' },
];

export const PARAM_MAP: Record<string, ParamDef> = Object.fromEntries(PARAMS.map(p => [p.code, p]));

export interface ReadDef { code: string; name: string; unit: string; }
export const READOUTS: ReadDef[] = [
  { code: 'r0021', name: 'Output frequency', unit: 'Hz' },
  { code: 'r0026', name: 'DC-link voltage', unit: 'V' },
  { code: 'r0027', name: 'Output current', unit: 'A' },
  { code: 'r0031', name: 'Torque (model)', unit: 'Nm' },
];

export const DEFAULT_PARAMS: Record<string, number> = {
  P0003: 1, P0010: 0, P3900: 0, P0970: 0,
  P0300: 1, P0304: 400, P0305: 11, P0307: 5.5, P0308: 0.82, P0311: 1450, P1900: 0,
  P1300: 0, P1310: 0, P1335: 0, P1080: 0, P1081: 50,
  P1120: 10, P1121: 10, P1135: 5, P0640: 150,
  P1230: 0, P1232: 50, P1233: 1, P1236: 0, P1240: 0,
  P1200: 0, P1210: 0, P0727: 0,
  P2200: 0, P2240: 0, P2280: 1.5, P2285: 8,
};

export function roundStep(v: number, step: number): number {
  const inv = 1 / step;
  return Math.round(v * inv) / inv;
}
