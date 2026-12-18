// Debug F0002 regen path
import { Engine } from '../lib/engine';

const e = new Engine();
e.setParam('P0003', 2);
e.setParam('P0010', 1);
e.setParam('P1300', 20);
e.setParam('P3900', 1);
for (let i = 0; i < 20; i++) e.tick(0.1);
e.setSetpoint(50);
e.cmdOn();
for (let i = 0; i < 130; i++) e.tick(0.1);
console.log('pre-stop:', e.snap().state, 'speed=', e.speedHz.toFixed(1), 'Vdc=', e.Vdc.toFixed(0));

e.setParam('P1121', 3);
e.cmdOff1();
for (let i = 0; i < 40; i++) {
  e.tick(0.1);
  console.log(
    't=' + (i * 0.1).toFixed(1),
    'fOut=' + e.fOut.toFixed(2),
    'speed=' + e.speedHz.toFixed(2),
    'Vdc=' + e.Vdc.toFixed(0),
    'fault=' + (e.fault?.code ?? '-'),
    'runReq=' + e.runReq
  );
  if (e.fault) break;
}
