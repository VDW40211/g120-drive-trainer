'use client';
// Hardware drawer: CU variant / PM variant / braking resistor / driven load
import DrawerShell from './DrawerShell';
import type { Engine, Snap, CuVariant, PmVariant, LoadType } from '@/lib/engine';

interface Props {
  engine: Engine;
  snap: Snap;
  onClose: () => void;
}

export default function HardwareDrawer({ engine, snap, onClose }: Props) {
  const hw = engine.hw;

  return (
    <DrawerShell
      title="Hardware configuration"
      sub="Module selection changes what the drive can physically do"
      onClose={onClose}
    >
      <div className="tagline">
        G120 is modular: the Control Unit decides the brain (safety, I/O), the Power Module decides the muscle (braking behaviour).
        Choose like on a real project datasheet.
      </div>

      <div className="group">
        <div className="gtitle">Control unit (CU)</div>
        <div className="gbody cardrow">
          <HwCard
            sel={hw.cu === 'CU240S'}
            on={() => engine.setHw({ cu: 'CU240S' as CuVariant })}
            t="CU240S DP"
            d="Standard control unit, PROFIBUS. Digital + analog I/O, no integrated safety."
            tags={[<span className="tag" key="a">no safety</span>]}
          />
          <HwCard
            sel={hw.cu === 'CU240S F'}
            on={() => engine.setHw({ cu: 'CU240S F' as CuVariant })}
            t="CU240S F — safety on board ★"
            d="Integrated safety functions (STO in this trainer). SIL2 / IEC 61508, Cat.3 / EN 954-1."
            tags={[<span className="tag" key="a">STO</span>]}
          />
          <HwCard
            sel={hw.cu === 'CU240D'}
            on={() => engine.setHw({ cu: 'CU240D' as CuVariant })}
            t="CU240D"
            d="Distributed variant (G120D) for conveyor segments — same training behaviour."
            tags={[<span className="tag" key="a">distributed</span>]}
          />
        </div>
      </div>

      <div className="group">
        <div className="gtitle">Power module (PM) — 5.5 kW frame</div>
        <div className="gbody cardrow">
          <HwCard
            sel={hw.pm === 'PM240'}
            on={() => engine.setHw({ pm: 'PM240' as PmVariant })}
            t="PM240 — basic"
            d="Internal braking chopper: dissipates braking energy in an EXTERNAL resistor only. Otherwise short ramps end in F0002."
            tags={[<span className="tag" key="a">chopper</span>]}
          />
          <HwCard
            sel={hw.pm === 'PM250'}
            on={() => engine.setHw({ pm: 'PM250' as PmVariant })}
            t="PM250 — regenerative ★"
            d="Feeds braking energy back to the mains. No resistor, no F0002 on ramp-downs — but needs a supply that accepts feedback."
            tags={[<span className="tag" key="a">feedback</span>]}
          />
          <HwCard
            sel={hw.pm === 'PM260'}
            on={() => engine.setHw({ pm: 'PM260' as PmVariant })}
            t="PM260 — regenerative, high power"
            d="Like PM250 in behaviour for this trainer - the field lesson is the same: energy goes back, not up in smoke."
            tags={[<span className="tag" key="a">feedback</span>]}
          />
        </div>
        <div className="gbody">
          <label style={{ display: 'flex', gap: 9, alignItems: 'center', cursor: hw.pm === 'PM240' ? 'pointer' : 'not-allowed', opacity: hw.pm === 'PM240' ? 1 : 0.5 }}>
            <input
              type="checkbox"
              checked={hw.resistor}
              disabled={hw.pm !== 'PM240'}
              onChange={e => engine.setHw({ resistor: e.target.checked })}
            />
            <span style={{ fontSize: 12.5 }}>Braking resistor installed (only valid on PM240)</span>
          </label>
        </div>
      </div>

      <div className="group">
        <div className="gtitle">Driven load</div>
        <div className="gbody cardrow">
          <HwCard
            sel={hw.load === 'conveyor'}
            on={() => engine.setHw({ load: 'conveyor' as LoadType })}
            t="Conveyor belt"
            d="Constant torque, high inertia, breakaway torque at start. The classic commissioning case."
            tags={[<span className="tag" key="a">constant M</span>, <span className="tag" key="b">high J</span>]}
          />
          <HwCard
            sel={hw.load === 'pump'}
            on={() => engine.setHw({ load: 'pump' as LoadType })}
            t="Centrifugal pump"
            d="Quadratic torque, low inertia. Pressure loop with the PID technologist controller."
            tags={[<span className="tag" key="a">M ~ n²</span>, <span className="tag" key="b">PID ready</span>]}
          />
          <HwCard
            sel={hw.load === 'fan'}
            on={() => engine.setHw({ load: 'fan' as LoadType })}
            t="Axial fan"
            d="Quadratic torque, coasting tendency — DC braking (P1230) is the classic for its standstill."
            tags={[<span className="tag" key="a">M ~ n²</span>, <span className="tag" key="b">coasts</span>]}
          />
        </div>
      </div>

      <div className="tagline">
        Current configuration in the 3D scene: <b>{hw.cu} + {hw.pm}</b>{hw.resistor ? ' + braking resistor' : ''} driving a <b>{hw.load}</b>.
        Switch the load and watch the scene rebuild.
      </div>
    </DrawerShell>
  );
}

function HwCard({ sel, on, t, d, tags }: {
  sel: boolean; on: () => void; t: string; d: string; tags?: React.ReactNode[];
}) {
  return (
    <div className={`optioncard ${sel ? 'sel' : ''}`} onClick={on}>
      <div className="t">{t}</div>
      <div className="d">{d}</div>
      {tags && <div style={{ display: 'flex', gap: 5, marginTop: 6 }}>{tags}</div>}
    </div>
  );
}
