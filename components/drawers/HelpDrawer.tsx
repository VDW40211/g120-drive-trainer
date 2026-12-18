'use client';
// Field guide drawer - the trainer's cheat sheet
import DrawerShell from './DrawerShell';

export default function HelpDrawer({ onClose }: { onClose: () => void }) {
  return (
    <DrawerShell title="Field guide" sub="The cheat sheet a good trainer pins to the wall" onClose={onClose}>
      <div className="tagline">
        This trainer is a behavioural simulation of the SINAMICS G120 (CU240S + PM240 family, firmware V3.2 parameters).
        Physics simplified but honest: ramps, DC link, regen, slip, thermal model.
      </div>

      <Section title="Stop commands - the three offs">
        <Row k="OFF1" v="Ramp stop (P1121). The polite stop - keep it as the everyday stop." />
        <Row k="OFF2" v="Coast. Removes power instantly, motor drifts out. For emergencies + safety chains." />
        <Row k="OFF3" v="Quick stop with its own ramp (P1135). The drive's own E-stop path." />
        <Row k="SLVC warning" v="If sensorless vector loses field orientation, OFF1/OFF3 may not stop in a controlled way - OFF2 is then the reliable path." />
      </Section>

      <Section title="Fault cheat sheet">
        <Row k="F0001 overcurrent" v="Blocked/stalled motor or restart into a spinning load. Inspect mechanically. Fix jam, or enable flying restart P1200." />
        <Row k="F0002 overvoltage" v="Regenerated energy on ramp-down. Longer P1121, braking resistor (PM240), compound braking P1236 (V/f), P1240 Vdc controller - or a PM250/260 that feeds back." />
        <Row k="F0003 undervoltage" v="Mains dip. Ride through with P1240 kinetic buffering, or auto-restart with P1210 (+P1200 to catch the still-spinning load)." />
        <Row k="A0501 current limit" v="Torque demand exceeds the current limit - motor accelerating hard or stalling." />
        <Row k="A0511 motor temp" v="Thermal model at limit - too much low-speed torque, or ambient." />
      </Section>

      <Section title="Access levels">
        <Row k="P0003 = 1" v="Standard: day-to-day operator parameters." />
        <Row k="P0003 = 2" v="Extended: the commissioning engineer level (boost, PID, P1210...)." />
        <Row k="P0003 = 3" v="Expert: includes factory reset P0970. Use with intent." />
        <Row k="BICO" v="BiCo = parameter interconnection: any output (BI/CI) can feed any input (BO/CO). The digital glue of the drive." />
      </Section>

      <Section title="Commissioning golden path">
        <Row k="1" v="P0010 = 1 (quick commissioning) - drive now blocked for operation." />
        <Row k="2" v="Motor nameplate: P0304/05/07/08, P0311." />
        <Row k="3" v="Choose P1300 (conveyor: SLVC 20; pump/fan: V/f parabolic 2 or FCC 1)." />
        <Row k="4" v="Ramps P1120/P1121 - think about the inertia." />
        <Row k="5" v="P3900 = 1 - end, model calculation, P0010 auto back to 0." />
        <Row k="6" v="P1900 = 2 motor ID - COLD motor only, never with suspended loads." />
        <Row k="7" v="Trial run at low frequency, listen, check current, then ramp up." />
      </Section>

      <Section title="Safety functions (CU240S F)">
        <Row k="STO" v="Safe Torque Off - power removed, uncontrolled coast. SIL2 / IEC 61508, Cat.3 / EN 954-1." />
        <Row k="SS1" v="Controlled stop THEN STO - for loads that must actually stop (high inertia)." />
        <Row k="Validation" v="Safety functions must be acceptance-tested and documented after commissioning - not just configured." />
      </Section>

      <div className="dimtxt" style={{ fontSize: 11 }}>
        Sources reflected: SINAMICS G120/G120D Function Manual A5E01137279 (fw V3.2) - parameter numbers, modes and interlocks as in the manual.
      </div>
    </DrawerShell>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="group">
      <div className="gtitle">{title}</div>
      <div className="gbody">{children}</div>
    </div>
  );
}
function Row({ k, v }: { k: string; v: string }) {
  return (
    <div style={{ display: 'flex', gap: 9, padding: '4px 0', fontSize: 12.5, lineHeight: 1.45 }}>
      <div style={{ flex: '0 0 96px', fontFamily: 'var(--mono)', color: 'var(--accent)', fontSize: 11.5 }}>{k}</div>
      <div style={{ flex: 1, color: 'var(--dim)' }}>{v}</div>
    </div>
  );
}
