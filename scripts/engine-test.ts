// Headless engine test - validates the physics before the UI launch
import { Engine } from '../lib/engine';

function run(e: Engine, secs: number) {
  for (let i = 0; i < secs * 10; i++) e.tick(0.1);
}
const log = (...a: unknown[]) => console.log(...a);

// ---- 1. wizard flow ------------------------------------------------------
const e = new Engine();
e.setParam('P0003', 2);
e.setParam('P0010', 1);
e.setParam('P0304', 400); e.setParam('P0305', 11);
e.setParam('P0307', 5.5); e.setParam('P0308', 0.82);
e.setParam('P0311', 1450);
e.setParam('P1300', 20);
e.setParam('P1120', 10); e.setParam('P1121', 10);
e.setParam('P3900', 1);
run(e, 2);
log('1. commissioned:', e.commissioned, '(expect true)');

// ---- 2. motor ID ---------------------------------------------------------
e.setParam('P1900', 2);
e.runMotorId();
run(e, 19);
log('2. motId result:', e.motIdResult?.quality, '(expect good, temp=' + e.temp.toFixed(1) + ')');

// ---- 3. run at 25 Hz -------------------------------------------------------
e.cmdOn();
run(e, 14);
const s3 = e.snap();
log('3. RUN:', s3.state, 'fOut=' + s3.fOut.toFixed(1), 'n=' + s3.n.toFixed(0), 'I=' + s3.I.toFixed(1), 'Vdc=' + s3.Vdc.toFixed(0));

// ---- 4. F0002 with P1121 = 3 ----------------------------------------------
e.setParam('P1121', 3);
e.setSetpoint(50);
run(e, 12);
log('4a. at 50Hz:', e.snap().state, 'speed=' + e.speedHz.toFixed(1));
e.cmdOff1();
run(e, 4);
log('4b. F0002 seen:', e.sawF0002, 'fault=' + e.fault?.code, 'Vdc=' + e.Vdc.toFixed(0), '(expect F0002 / 1)');

// ---- 5. clean stop with resistor -----------------------------------------
e.faultReset();
e.setHw({ resistor: true });
e.setSetpoint(50);
e.cmdOn();
run(e, 12);
e.cmdOff1();
run(e, 6);
log('5. cleanStop with resistor:', e.cleanStop, 'fault=' + e.fault?.code, '(expect true / null)');

// ---- 6. mains dip -> F0003 + autorestart ----------------------------------
e.setHw({ resistor: false });
e.setParam('P1210', 1);
e.setParam('P1200', 1);
e.setSetpoint(25);
e.cmdOn();
run(e, 6);
e.mainsDip(1.2);
run(e, 8);
const s6 = e.snap();
log('6. F0003 seen:', e.sawF0003, 'after dip state:', s6.state, 'fOut=' + s6.fOut.toFixed(1), '(expect F0003 seen, RUN again)');

// ---- 7. PID pump loop -------------------------------------------------------
e.setHw({ load: 'pump' });
e.setParam('P2200', 1);
e.setParam('P2240', 80);
e.setParam('P2280', 1.5);
e.setParam('P2285', 8);
e.cmdOn();
run(e, 40);
const s7 = e.snap();
log('7. PID: p=' + s7.pressure.toFixed(2), 'bar (target 2.56) fOut=' + s7.fOut.toFixed(1) + 'Hz state=' + s7.state);
// disturb valve
e.setValve(40);
run(e, 30);
const s7b = e.snap();
log('7b. after disturbance: p=' + s7b.pressure.toFixed(2), 'pidHold=' + s7b.pidHoldSec.toFixed(1) + 's', '(should recover to ~2.56)');

// ---- 8. V/f low torque stall ------------------------------------------------
const e2 = new Engine();
e2.setParam('P0003', 2);
e2.setParam('P0010', 1);
e2.setParam('P1300', 0);
e2.setParam('P3900', 1);
run(e2, 2);
e2.setSetpoint(5);
e2.cmdOn();
run(e2, 5);
log('8. V/f @5Hz no boost: state=' + e2.snap().state, 'speed=' + e2.speedHz.toFixed(2), 'I=' + e2.I_now.toFixed(1), 'A0501=' + e2.alarms.has('A0501'), '(expect stalled + current limit)');
e2.faultReset();
e2.setParam('P1310', 30);
e2.cmdOn();
run(e2, 6);
log('8b. with boost 30%: speed=' + e2.speedHz.toFixed(2), 'state=' + e2.snap().state, '(expect moving ~4.5Hz)');

// ---- 9. SLVC from cold at 5 Hz ---------------------------------------------
const e3 = new Engine();
e3.setParam('P0003', 2);
e3.setParam('P0010', 1);
e3.setParam('P1300', 20);
e3.setParam('P3900', 1);
run(e3, 2);
e3.setSetpoint(5);
e3.cmdOn();
run(e3, 5);
log('9. SLVC @5Hz: speed=' + e3.speedHz.toFixed(2), 'state=' + e3.snap().state, '(expect moving)');

// ---- 10. STO ----------------------------------------------------------------
const e4 = new Engine();
e4.setHw({ cu: 'CU240S F' });
e4.setParam('P0010', 1);
e4.setParam('P3900', 1);
run(e4, 2);
e4.setSetpoint(50);
e4.cmdOn();
run(e4, 12);
log('10. running speed=' + e4.speedHz.toFixed(1));
e4.setSTO(true);
run(e4, 3);
log('10b. STO state=' + e4.snap().state, 'coast speed=' + e4.speedHz.toFixed(1), '(expect SAFE)');

log('DONE');
