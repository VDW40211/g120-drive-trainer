'use client';
// 3D equipment scene: G120 modules + motor + driven load (conveyor / pump / fan)
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { Engine, Snap } from '@/lib/engine';

interface Props {
  engine: Engine;
  load: string;
  cu: string;
  pm: string;
  resistor: boolean;
  blockedBelt: boolean;
  onSelect: (info: { title: string; rows: [string, string][] } | null) => void;
}

function makeLabel(text: string, accent = false): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 320; c.height = 64;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 320, 64);
  g.font = '600 26px ui-monospace, Menlo, monospace';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(10,13,18,0.55)';
  const w = g.measureText(text).width + 22;
  g.fillRect(160 - w / 2, 14, w, 36);
  g.fillStyle = accent ? '#25e0d0' : '#c9d3de';
  g.fillText(text, 160, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true }));
  spr.scale.set(1.9, 0.38, 1);
  return spr;
}

export default function Scene3D(props: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const st = useRef<{
    renderer?: THREE.WebGLRenderer;
    scene?: THREE.Scene;
    camera?: THREE.PerspectiveCamera;
    motorShaft?: THREE.Object3D;
    fanCage?: THREE.Object3D;
    motorFan?: THREE.Object3D;
    beltGroup?: THREE.Object3D;
    parcels?: THREE.Object3D[];
    rollers?: THREE.Object3D[];
    pumpImpeller?: THREE.Object3D;
    gaugeNeedle?: THREE.Object3D;
    waterPlane?: THREE.Object3D;
    flowBalls?: THREE.Object3D[];
    flowT?: number;
    resistorMesh?: THREE.Mesh;
    resistorLabel?: THREE.Object3D;
    ledRun?: THREE.Mesh;
    ledFault?: THREE.Mesh;
    obstacle?: THREE.Mesh;
    labels?: THREE.Object3D[];
    orbit?: { az: number; el: number; dist: number; tgt: THREE.Vector3 };
    dragging?: boolean;
    dragMoved?: boolean;
    lastX?: number; lastY?: number;
    accShaft?: number;
    accBelt?: number;
    accFan?: number;
    accImp?: number;
  }>({});
  const clickables = useRef<{ mesh: THREE.Object3D; info: { title: string; rows: [string, string][] } }[]>([]);
  const selRef = useRef(props.onSelect);
  selRef.current = props.onSelect;
  const propsRef = useRef(props);
  propsRef.current = props;

  // one-time init
  useEffect(() => {
    const mount = mountRef.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.6;
    mount.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x0b0e13, 24, 58);
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);

    const S = st.current;
    S.renderer = renderer; S.scene = scene; S.camera = camera;
    S.orbit = { az: 0.62, el: 0.42, dist: 14.5, tgt: new THREE.Vector3(0, 1.4, 0) };

    // lights
    scene.add(new THREE.HemisphereLight(0xaebfd2, 0x141922, 2.0));
    const dir = new THREE.DirectionalLight(0xffffff, 2.8);
    dir.position.set(7, 11, 6);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    dir.shadow.camera.left = -12; dir.shadow.camera.right = 12;
    dir.shadow.camera.top = 12; dir.shadow.camera.bottom = -12;
    scene.add(dir);
    const fill = new THREE.DirectionalLight(0xd7e3f2, 0.9);
    fill.position.set(-8, 6, -7);
    scene.add(fill);
    const pt = new THREE.PointLight(0x00b3b3, 1.4, 18);
    pt.position.set(-3.2, 4.2, -2.4);
    scene.add(pt);

    // floor
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(22, 48),
      new THREE.MeshStandardMaterial({ color: 0x10161d, roughness: 0.95, metalness: 0.1 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    const grid = new THREE.GridHelper(40, 40, 0x274156, 0x18202b);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.55;
    scene.add(grid);

    // ---- drive wall + modules ------------------------------------------------
    const drive = new THREE.Group();
    drive.position.set(-5.2, 0, -1.4);
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 2.6, 1.6),
      new THREE.MeshStandardMaterial({ color: 0x2c343f, roughness: 0.6, metalness: 0.35 })
    );
    plate.position.y = 1.3; plate.castShadow = true;
    drive.add(plate);

    const cu = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 1.15, 0.98),
      new THREE.MeshStandardMaterial({ color: 0x39434f, roughness: 0.55, metalness: 0.3 })
    );
    cu.position.set(0.28, 0.78, 0); cu.castShadow = true;
    drive.add(cu);
    const cuFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.3, 0.92),
      new THREE.MeshStandardMaterial({ color: 0x0e1d1d, roughness: 0.4, emissive: 0x00b3b3, emissiveIntensity: 0.12 })
    );
    cuFace.rotation.y = Math.PI / 2;
    cuFace.position.set(0.451, 0.78, 0);
    drive.add(cuFace);

    const pm = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 1.7, 1.15),
      new THREE.MeshStandardMaterial({ color: 0x4a545f, roughness: 0.5, metalness: 0.4 })
    );
    pm.position.set(0.31, 0.95, 0.63); pm.castShadow = true;
    drive.add(pm);
    // PM fins
    for (let i = 0; i < 6; i++) {
      const fin = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 0.05, 1.2),
        new THREE.MeshStandardMaterial({ color: 0x57626e, roughness: 0.5, metalness: 0.5 })
      );
      fin.position.set(0.31, 0.35 + i * 0.26, 0.63);
      drive.add(fin);
    }
    // LEDs
    const mkLed = (y: number, color: number) => {
      const led = new THREE.Mesh(
        new THREE.SphereGeometry(0.03, 10, 10),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.6 })
      );
      led.position.set(0.49, y, -0.22);
      drive.add(led);
      return led;
    };
    S.ledRun = mkLed(1.5, 0x35c98e);
    S.ledFault = mkLed(1.34, 0xef4b4b);
    (S.ledFault.material as THREE.MeshStandardMaterial).opacity = 0.25;

    scene.add(drive);
    clickables.current.push({
      mesh: cu, info: {
        title: 'Control Unit CU240S DP',
        rows: [
          ['Function', 'Control + communication'],
          ['Command source', 'Digital inputs (BICO)'],
          ['Safety', 'none (see hardware drawer)'],
          ['LED green', 'run / ready'],
        ],
      },
    });

    // ---- motor ---------------------------------------------------------------
    const motorG = new THREE.Group();
    motorG.position.set(-2.6, 0.62, 0);
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 1.05, 26),
      new THREE.MeshStandardMaterial({ color: 0x525f6d, roughness: 0.42, metalness: 0.55 })
    );
    body.rotation.z = Math.PI / 2;
    body.castShadow = true;
    motorG.add(body);
    // fins
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const fin = new THREE.Mesh(
        new THREE.BoxGeometry(1.02, 0.016, 0.13),
        new THREE.MeshStandardMaterial({ color: 0x46525f, roughness: 0.5, metalness: 0.4 })
      );
      fin.position.y = Math.cos(a) * 0.42;
      fin.position.z = Math.sin(a) * 0.42;
      fin.rotation.x = -a;
      motorG.add(fin);
    }
    const tbox = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.2, 0.34),
      new THREE.MeshStandardMaterial({ color: 0x39434f, roughness: 0.6 })
    );
    tbox.position.set(0, 0.46, 0);
    tbox.castShadow = true;
    motorG.add(tbox);
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 0.5, 16),
      new THREE.MeshStandardMaterial({ color: 0xb9c4cf, roughness: 0.25, metalness: 0.9 })
    );
    shaft.rotation.z = Math.PI / 2;
    shaft.position.x = 0.72;
    shaft.castShadow = true;
    motorG.add(shaft);
    S.motorShaft = shaft;
    const mfan = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.3, 0.14, 20),
      new THREE.MeshStandardMaterial({ color: 0x2e3742, roughness: 0.7 })
    );
    mfan.rotation.z = Math.PI / 2;
    mfan.position.x = -0.62;
    motorG.add(mfan);
    const blades = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(
        new THREE.BoxGeometry(0.02, 0.09, 0.24),
        new THREE.MeshStandardMaterial({ color: 0x87929e })
      );
      b.rotation.x = (i / 3) * Math.PI * 2;
      b.position.x = -0.7;
      blades.add(b);
    }
    motorG.add(blades);
    S.motorFan = blades;
    // feet
    [[-0.42, 0.12], [0.42, 0.12], [-0.42, -0.12], [0.42, -0.12]].forEach(([x, z]) => {
      const foot = new THREE.Mesh(
        new THREE.BoxGeometry(0.3, 0.14, 0.14),
        new THREE.MeshStandardMaterial({ color: 0x39434f })
      );
      foot.position.set(x, -0.32, z);
      motorG.add(foot);
    });
    scene.add(motorG);
    clickables.current.push({
      mesh: body, info: {
        title: 'Induction motor 5.5 kW',
        rows: [
          ['P0304 rated voltage', '400 V'],
          ['P0305 rated current', '11 A'],
          ['P0307 rated power', '5.5 kW'],
          ['P0311 rated speed', '1450 rpm'],
          ['cos phi', '0.82'],
          ['Pole pairs', '2 (4-pole)'],
        ],
      },
    });

    // ---- load anchor ----------------------------------------------------------
    S.accShaft = 0; S.accBelt = 0; S.accFan = 0; S.accImp = 0; S.flowT = 0;

    // labels (l2 PM, l3 CU get swapped on hardware change)
    const labels = new THREE.Group();
    const l1 = makeLabel('SINAMICS G120'); l1.position.set(-5.0, 2.35, -1.4);
    const l2 = makeLabel('PM240 5.5 kW', true); l2.position.set(-4.95, 0.62, -0.7); l2.scale.set(1.5, 0.3, 1);
    const l3 = makeLabel('CU240S DP'); l3.position.set(-4.95, 1.72, -1.9); l3.scale.set(1.4, 0.28, 1);
    const l4 = makeLabel('M 5.5 kW'); l4.position.set(-2.6, 1.35, 0); l4.scale.set(1.4, 0.28, 1);
    labels.add(l1, l2, l3, l4);
    scene.add(labels);
    S.labels = [l2, l3];

    // ---- interaction ----------------------------------------------------------
    const dom = renderer.domElement;
    const onDown = (e: PointerEvent) => {
      S.dragging = true; S.dragMoved = false;
      S.lastX = e.clientX; S.lastY = e.clientY;
      dom.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!S.dragging || !S.orbit) return;
      const dx = e.clientX - (S.lastX ?? e.clientX);
      const dy = e.clientY - (S.lastY ?? e.clientY);
      if (Math.abs(dx) + Math.abs(dy) > 3) S.dragMoved = true;
      S.orbit.az -= dx * 0.0055;
      S.orbit.el = Math.max(0.06, Math.min(1.35, S.orbit.el + dy * 0.0045));
      S.lastX = e.clientX; S.lastY = e.clientY;
    };
    const raycaster = new THREE.Raycaster();
    const onUp = (e: PointerEvent) => {
      S.dragging = false;
      if (S.dragMoved) return;
      const rect = dom.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      raycaster.setFromCamera(new THREE.Vector2(nx, ny), camera);
      const hits = raycaster.intersectObjects(clickables.current.map(c => c.mesh), true);
      if (hits.length) {
        let o: THREE.Object3D | null = hits[0].object;
        while (o) {
          const found = clickables.current.find(c => c.mesh === o);
          if (found) { selRef.current(found.info); return; }
          o = o.parent;
        }
      }
      selRef.current(null);
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (!S.orbit) return;
      S.orbit.dist = Math.max(5.5, Math.min(30, S.orbit.dist * (1 + e.deltaY * 0.0011)));
    };
    dom.addEventListener('pointerdown', onDown);
    dom.addEventListener('pointermove', onMove);
    dom.addEventListener('pointerup', onUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    // resize
    const ro = new ResizeObserver(() => {
      const w = mount.clientWidth, h = mount.clientHeight;
      if (w === 0 || h === 0) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    });
    ro.observe(mount);

    // animation loop
    let raf = 0;
    let last = performance.now();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const eng = propsRef.current.engine;
      const pr = propsRef.current;
      const snap: Snap = eng.snap();
      const rpm = Math.abs(snap.n);

      // rotation accumulators
      S.accShaft = (S.accShaft ?? 0) + (rpm / 60) * dt * Math.PI * 2 * 0.5;
      S.accFan = (S.accFan ?? 0) + (rpm / 60) * dt * Math.PI * 2 * 0.9;
      if (S.motorShaft) S.motorShaft.rotation.x = S.accShaft;
      if (S.motorFan) S.motorFan.rotation.x = S.accFan;

      // LED states
      const runMat = S.ledRun!.material as THREE.MeshStandardMaterial;
      const faultMat = S.ledFault!.material as THREE.MeshStandardMaterial;
      const faulted = !!snap.fault || snap.alarms.length > 0;
      runMat.emissiveIntensity = snap.ledRun ? 1.8 : 0.15;
      faultMat.emissiveIntensity = snap.fault ? 1.9 : snap.alarms.length > 0 ? 0.9 : 0.08;
      faultMat.color.set(snap.fault ? 0xef4b4b : 0xf0b429);
      faultMat.emissive.set(faultMat.color);

      // load-specific animation
      const beltMps = rpm / 60 * 0.11 * 2.2; // belt m/s model
      S.accBelt = (S.accBelt ?? 0) + beltMps * dt;
      S.accImp = (S.accImp ?? 0) + (rpm / 60) * dt * Math.PI * 2 * 1.4;
      const beltSpeedFactor = Math.abs(snap.speedHz) > 0.05 ? 1 : 0;
      if (S.parcels) {
        for (let i = 0; i < S.parcels.length; i++) {
          const p = S.parcels[i];
          p.userData.len = p.userData.len ?? 4.4;
          const span = 4.4;
          let d = p.userData.d ?? (i * span / S.parcels.length);
          d += beltMps * beltSpeedFactor * dt * (snap.blockedBelt ? 0 : 1);
          d = ((d % span) + span) % span;
          p.userData.d = d;
          p.position.x = -1.6 + d;
          if (p.userData.jam) {
            const jx = p.userData.jamX as number;
            p.position.x = jx;
          }
        }
      }
      if (S.rollers) for (const r of S.rollers) r.rotation.x = (S.accBelt ?? 0) * 2.4;
      if (S.pumpImpeller) S.pumpImpeller.rotation.x = S.accImp;
      if (S.fanCage) S.fanCage.rotation.x = S.accFan;
      if (S.resistorMesh) S.resistorMesh.visible = !!pr.resistor && pr.pm === 'PM240';
      if (S.gaugeNeedle) {
        const p = Math.max(0, Math.min(1, snap.pressure / 3.2));
        S.gaugeNeedle.rotation.z = -Math.PI * 0.75 + p * Math.PI * 1.5;
      }
      if (S.waterPlane) {
        ((S.waterPlane as THREE.Mesh).material as THREE.MeshStandardMaterial).opacity = 0.55 + 0.1 * Math.sin(now / 900);
      }
      if (S.flowBalls) {
        S.flowT = (S.flowT ?? 0) + (rpm / 1450) * dt * 0.8;
        for (let i = 0; i < S.flowBalls.length; i++) {
          const t = (S.flowT + i / S.flowBalls.length) % 1;
          // pipe path: pump (x=-1) up to elbow then horizontal to tank
          const x1 = -1.55, x2 = 2.2, yTop = 2.75;
          if (t < 0.45) { // vertical section
            const k = t / 0.45;
            S.flowBalls[i].position.set(x1 + 0.0, 0.62 + k * (yTop - 0.62), 0.85);
          } else { // horizontal to tank
            const k = (t - 0.45) / 0.55;
            S.flowBalls[i].position.set(x1 + k * (x2 - x1), yTop, 0.85);
          }
          const vis = rpm > 60 && !snap.blockedBelt;
          S.flowBalls[i].visible = vis;
        }
      }
      if (S.obstacle) S.obstacle.visible = snap.blockedBelt;

      // labels follow hardware
      if (S.labels) {
        S.labels[0].visible = true;
      }

      // camera
      if (S.orbit) {
        const o = S.orbit;
        camera.position.set(
          o.tgt.x + o.dist * Math.cos(o.el) * Math.sin(o.az),
          o.tgt.y + o.dist * Math.sin(o.el),
          o.tgt.z + o.dist * Math.cos(o.el) * Math.cos(o.az)
        );
        camera.lookAt(o.tgt);
      }
      renderer.render(scene, camera);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      dom.removeEventListener('pointerdown', onDown);
      dom.removeEventListener('pointermove', onMove);
      dom.removeEventListener('pointerup', onUp);
      dom.removeEventListener('wheel', onWheel);
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // rebuild load + hardware-dependent scene parts
  useEffect(() => {
    const S = st.current;
    const scene = S.scene!;
    // remove previous load group
    if (S.beltGroup) {
      scene.remove(S.beltGroup);
      S.beltGroup.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      });
      S.parcels = undefined; S.rollers = undefined; S.pumpImpeller = undefined;
      S.fanCage = undefined; S.gaugeNeedle = undefined; S.waterPlane = undefined;
      S.flowBalls = undefined; S.obstacle = undefined;
    }
    const pr = propsRef.current;
    const g = new THREE.Group();
    const metal = (c: number, r = 0.55, m = 0.45) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });

    if (pr.load === 'conveyor') {
      // frame
      const frameM = metal(0x3a4350);
      for (const x of [-1.6, 1.9]) {
        const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.95, 0.14), frameM);
        leg1.position.set(x, 0.48, 0.62); leg1.castShadow = true; g.add(leg1);
        const leg2 = leg1.clone(); leg2.position.z = -0.62; g.add(leg2);
      }
      for (const z of [0.62, -0.62]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.09, 0.08), metal(0x009999, 0.4, 0.6));
        rail.position.set(0.15, 0.96, z);
        g.add(rail);
      }
      // rollers
      const rollers: THREE.Object3D[] = [];
      for (let i = 0; i < 2; i++) {
        const roll = new THREE.Mesh(
          new THREE.CylinderGeometry(0.09, 0.09, 1.5, 18),
          metal(0x77828f, 0.35, 0.8)
        );
        roll.rotation.x = Math.PI / 2;
        roll.position.set(i === 0 ? -1.65 : 1.95, 0.9, 0);
        roll.castShadow = true;
        g.add(roll);
        rollers.push(roll);
      }
      S.rollers = rollers;
      // belt
      const belt = new THREE.Mesh(
        new THREE.BoxGeometry(4.35, 0.035, 1.5),
        metal(0x232a33, 0.9, 0.15)
      );
      belt.position.set(0.15, 0.985, 0);
      belt.castShadow = true;
      g.add(belt);
      // parcels
      const parcels: THREE.Object3D[] = [];
      for (let i = 0; i < 5; i++) {
        const parcel = new THREE.Mesh(
          new THREE.BoxGeometry(0.4, 0.3, 0.55),
          new THREE.MeshStandardMaterial({ color: 0xb98756, roughness: 0.8, metalness: 0.1 })
        );
        parcel.castShadow = true;
        parcel.position.set(-1.6 + i * 0.9, 1.16, i % 2 === 0 ? 0.25 : -0.3);
        parcels.push(parcel);
        g.add(parcel);
      }
      S.parcels = parcels;
      // jam obstacle
      const obs = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 0.4, 0.5),
        new THREE.MeshStandardMaterial({ color: 0xef4b4b, roughness: 0.6, emissive: 0xef4b4b, emissiveIntensity: 0.35 })
      );
      obs.position.set(1.1, 1.2, 0);
      obs.visible = false;
      g.add(obs);
      S.obstacle = obs;
      // gearbox
      const gear = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), metal(0x39434f));
      gear.position.set(-1.45, 0.62, 0);
      gear.castShadow = true;
      g.add(gear);
      // coupling shaft motor->gearbox visual
      const link = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 12), metal(0xb9c4cf, 0.3, 0.9));
      link.rotation.z = Math.PI / 2;
      link.position.set(-2.0, 0.62, 0);
      g.add(link);
    }

    if (pr.load === 'pump') {
      // pump volute
      const volute = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.42, 0.3, 26),
        metal(0x525f6d)
      );
      volute.position.set(-1.0, 0.5, 0.85);
      volute.castShadow = true;
      g.add(volute);
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.42, 0.06, 12, 30),
        metal(0x009999, 0.4, 0.5)
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.set(-1.0, 0.66, 0.85);
      g.add(rim);
      // visible impeller
      const imp = new THREE.Group();
      for (let i = 0; i < 5; i++) {
        const b = new THREE.Mesh(
          new THREE.BoxGeometry(0.34, 0.05, 0.1),
          metal(0x87929e, 0.35, 0.8)
        );
        b.rotation.y = (i / 5) * Math.PI * 2;
        b.position.y = 0.72;
        imp.add(b);
      }
      imp.position.set(-1.0, 0, 0.85);
      g.add(imp);
      S.pumpImpeller = imp;
      // coupling to motor
      const link = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.85, 12), metal(0xb9c4cf, 0.3, 0.9));
      link.rotation.z = Math.PI / 2;
      link.position.set(-1.85, 0.62, 0.85);
      g.add(link);
      // pipes: riser -> horizontal -> tank
      const pipeM = metal(0x77828f, 0.35, 0.75);
      const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.2, 14), pipeM);
      riser.position.set(-1.55, 1.7, 0.85);
      riser.castShadow = true;
      g.add(riser);
      const horiz = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 4.0, 14), pipeM);
      horiz.rotation.z = Math.PI / 2;
      horiz.position.set(0.25, 2.75, 0.85);
      horiz.castShadow = true;
      g.add(horiz);
      // tank
      const tank = new THREE.Mesh(
        new THREE.BoxGeometry(1.8, 1.5, 1.4),
        new THREE.MeshStandardMaterial({ color: 0x2c3430, roughness: 0.8, transparent: true, opacity: 0.92 })
      );
      tank.position.set(2.2, 0.75, 0.85);
      tank.castShadow = true;
      g.add(tank);
      const water = new THREE.Mesh(
        new THREE.BoxGeometry(1.7, 1.1, 1.3),
        new THREE.MeshStandardMaterial({ color: 0x18b6c9, transparent: true, opacity: 0.6, roughness: 0.25 })
      );
      water.position.set(2.2, 0.75, 0.85);
      g.add(water);
      S.waterPlane = water;
      // gauge on riser
      const gauge = new THREE.Mesh(
        new THREE.CylinderGeometry(0.3, 0.3, 0.08, 22),
        new THREE.MeshStandardMaterial({ color: 0x11161d, roughness: 0.4 })
      );
      gauge.rotation.x = Math.PI / 2 - 0.5;
      gauge.position.set(-1.55, 3.05, 0.5);
      g.add(gauge);
      const dial = new THREE.Mesh(
        new THREE.CircleGeometry(0.27, 24),
        new THREE.MeshStandardMaterial({ color: 0xe8edf3, roughness: 0.5 })
      );
      dial.position.set(-1.55, 3.05, 0.465);
      dial.rotation.x = Math.PI / 2 - 0.5;
      g.add(dial);
      const needle = new THREE.Mesh(
        new THREE.BoxGeometry(0.02, 0.22, 0.008),
        new THREE.MeshStandardMaterial({ color: 0xef4b4b })
      );
      needle.geometry.translate(0, 0.1, 0);
      needle.position.set(-1.55, 3.05, 0.46);
      needle.rotation.x = Math.PI / 2 - 0.5;
      g.add(needle);
      S.gaugeNeedle = needle;
      // flow balls
      const balls: THREE.Object3D[] = [];
      for (let i = 0; i < 7; i++) {
        const b = new THREE.Mesh(
          new THREE.SphereGeometry(0.05, 10, 10),
          new THREE.MeshStandardMaterial({ color: 0x25e0d0, emissive: 0x25e0d0, emissiveIntensity: 0.7 })
        );
        balls.push(b);
        g.add(b);
      }
      S.flowBalls = balls;
    }

    if (pr.load === 'fan') {
      // duct
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.85, 0.14, 14, 36),
        metal(0x3a4350, 0.7, 0.4)
      );
      ring.position.set(0.4, 1.3, 0);
      ring.rotation.y = Math.PI / 2;
      ring.castShadow = true;
      g.add(ring);
      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.16, 0.5, 16),
        metal(0x525f6d)
      );
      hub.rotation.z = Math.PI / 2;
      hub.position.set(0.4, 1.3, 0);
      g.add(hub);
      const cage = new THREE.Group();
      for (let i = 0; i < 6; i++) {
        const blade = new THREE.Mesh(
          new THREE.BoxGeometry(0.03, 0.66, 0.2),
          metal(0x9fb0c2, 0.35, 0.7)
        );
        blade.rotation.x = (i / 6) * Math.PI * 2;
        blade.rotation.z = 0.5;
        blade.position.set(0.4, 1.3, 0);
        blade.translateY(0.52);
        cage.add(blade);
      }
      g.add(cage);
      S.fanCage = cage;
      // pedestal
      const ped = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 0.7), metal(0x39434f));
      ped.position.set(0.4, 0.45, 0);
      ped.castShadow = true;
      g.add(ped);
      const link = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 12), metal(0xb9c4cf, 0.3, 0.9));
      link.rotation.z = Math.PI / 2;
      link.position.set(-1.3, 1.3, 0);
      g.add(link);
      // airflow hint: cones
      for (let i = 0; i < 3; i++) {
        const wind = new THREE.Mesh(
          new THREE.ConeGeometry(0.3, 0.6, 12, 1, true),
          new THREE.MeshStandardMaterial({ color: 0x5aa7e8, transparent: true, opacity: 0.13 })
        );
        wind.rotation.z = -Math.PI / 2;
        wind.position.set(1.6 + i * 0.75, 1.3, 0);
        g.add(wind);
      }
    }

    scene.add(g);
    S.beltGroup = g;

    // update hardware labels + resistor mesh on CU / PM change
    const parent = S.labels![0].parent!;
    const pmLabel = makeLabel(pr.pm === 'PM240' ? 'PM240 5.5 kW' : pr.pm === 'PM250' ? 'PM250 regenerative' : 'PM260 regenerative', true);
    pmLabel.position.copy(S.labels![0].position);
    pmLabel.scale.set(1.5, 0.3, 1);
    parent.remove(S.labels![0]);
    parent.add(pmLabel);
    const cuLabel = makeLabel(pr.cu === 'CU240S F' ? 'CU240S F safety' : pr.cu === 'CU240D' ? 'CU240D DP' : 'CU240S DP');
    cuLabel.position.copy(S.labels![1].position);
    cuLabel.scale.set(1.4, 0.28, 1);
    parent.remove(S.labels![1]);
    parent.add(cuLabel);
    S.labels = [pmLabel, cuLabel];

    if (!S.resistorMesh) {
      const res = new THREE.Mesh(
        new THREE.BoxGeometry(0.4, 0.26, 0.5),
        new THREE.MeshStandardMaterial({ color: 0x39434f, roughness: 0.6 })
      );
      res.position.set(-4.95, 0.28, 1.15);
      res.castShadow = true;
      scene.add(res);
      const resL = makeLabel('R braking', true);
      resL.position.set(-4.95, 0.75, 1.15);
      resL.scale.set(1.1, 0.22, 1);
      scene.add(resL);
      S.resistorMesh = res;
      S.resistorLabel = resL;
    }
    S.resistorMesh.visible = !!pr.resistor && pr.pm === 'PM240';
    if (S.resistorLabel) S.resistorLabel.visible = S.resistorMesh.visible;
    void pr.cu; void pr.pm; void pr.resistor;
  }, [props.load, props.cu, props.pm, props.resistor]);

  return <div ref={mountRef} style={{ position: 'absolute', inset: 0, cursor: 'grab' }} />;
}
