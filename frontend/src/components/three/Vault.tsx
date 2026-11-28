"use client";

/* "The Vault": the VerityFlow story as a real-time 3D scene (React Three Fiber).
   One progress value p ∈ [0,1] drives everything:
     0.00–0.14 idle orbit · 0.15–0.40 four verifiers sign · 0.40–0.55 contract registers · 0.55–0.80 Bank A then B fill
     0.82–0.95 Bank C's slice hits the full vessel and bounces off.
   Lighting is procedural (Lightformers) so nothing is downloaded at runtime. */

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Float, Lightformer, Line, RoundedBox, Sparkles } from "@react-three/drei";
import type { MotionValue } from "motion/react";
import { useMemo, useRef } from "react";
import * as THREE from "three";

const MINT = new THREE.Color("#1d8a52");
const IRIS = new THREE.Color("#2f6db5");
const DIM = new THREE.Color("#ece6d8");
const BANK_A = "#1f9e8f", BANK_B = "#3b5ba5", BANK_C = "#0f4c3a", ROSE = "#d1283b";
const SLAB = new THREE.Vector3(-1.45, 0.15, 0);
const CONTRACT = new THREE.Vector3(0.75, 1.3, 0.1);
const VESSEL = new THREE.Vector3(1.15, -0.55, 0);
const V_H = 1.5, V_R = 0.5;

const ss = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);

type Props = { progress?: MotionValue<number>; auto?: boolean; labels?: boolean };

function Scene({ progress, auto }: Props) {
  const root = useRef<THREE.Group>(null);
  const orbs = useRef<(THREE.Mesh | null)[]>([]);
  const sparks = useRef<(THREE.Mesh | null)[]>([]);
  const beams = useRef<any[]>([]);
  const regBeam = useRef<any>(null);
  const diamond = useRef<THREE.Mesh>(null);
  const fillA = useRef<THREE.Mesh>(null), fillB = useRef<THREE.Mesh>(null), sliceC = useRef<THREE.Mesh>(null);
  const vesselMat = useRef<THREE.MeshPhysicalMaterial>(null);
  const pRef = useRef(0);
  const { viewport } = useThree();
  const orbPos = useMemo(() => [0, 1, 2, 3].map(() => new THREE.Vector3()), []);
  const tmp = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    // progress: scroll-driven, or an automatic 14s loop for the hero
    const target = auto ? (t % 14) / 14 : progress?.get() ?? 0;
    pRef.current = THREE.MathUtils.damp(pRef.current, target, auto ? 30 : 6, dt);
    const p = pRef.current;

    // whole scene leans toward the pointer (parallax tilt)
    if (root.current) {
      root.current.rotation.y = THREE.MathUtils.damp(root.current.rotation.y, state.pointer.x * 0.32, 3, dt);
      root.current.rotation.x = THREE.MathUtils.damp(root.current.rotation.x, -state.pointer.y * 0.16, 3, dt);
    }
    const pointerWorld = tmp.set((state.pointer.x * viewport.width) / 2, (state.pointer.y * viewport.height) / 2, 0);

    // verifier orbs: orbit the slab, drift away from the cursor, light up as they "sign"
    for (let i = 0; i < 4; i++) {
      const o = orbs.current[i];
      if (!o) continue;
      const a = t * 0.45 + (i * Math.PI) / 2;
      const base = new THREE.Vector3(SLAB.x + Math.cos(a) * 1.15, SLAB.y + Math.sin(a) * 1.3, -0.35 + Math.sin(a) * 0.55);
      const away = base.clone().sub(pointerWorld);
      const d = away.length();
      if (d < 1.1) base.add(away.normalize().multiplyScalar((1.1 - d) * 0.55));
      o.position.lerp(base, 0.12);
      orbPos[i].copy(o.position);
      const signed = ss(0.15 + i * 0.055, 0.19 + i * 0.055, p);
      const mat = o.material as THREE.MeshStandardMaterial;
      mat.emissive.copy(DIM).lerp(MINT, signed);
      mat.emissiveIntensity = 0.25 + signed * 1.6;
      o.scale.setScalar(1 + signed * 0.25 + Math.sin(t * 3 + i) * 0.03 * signed);

      const beam = beams.current[i];
      if (beam) {
        beam.geometry.setPositions([o.position.x, o.position.y, o.position.z, SLAB.x, SLAB.y, SLAB.z]);
        beam.material.opacity = signed * (0.55 + 0.25 * Math.sin(t * 5 + i));
      }
      const s = sparks.current[i];
      if (s) {
        const k = (t * 0.9 + i * 0.25) % 1;
        s.position.lerpVectors(o.position, SLAB, k);
        s.visible = signed > 0.5 && p < 0.6;
      }
    }

    // contract node: registers once all four signatures are in
    const reg = ss(0.4, 0.5, p);
    if (diamond.current) {
      diamond.current.rotation.y += dt * (0.6 + reg * 2);
      const m = diamond.current.material as THREE.MeshStandardMaterial;
      m.emissive.copy(DIM).lerp(IRIS, reg);
      m.emissiveIntensity = 0.3 + reg * 2.5 + (reg > 0.95 ? Math.sin(t * 4) * 0.4 : 0);
      diamond.current.scale.setScalar(0.9 + reg * 0.25);
    }
    if (regBeam.current) {
      regBeam.current.material.opacity = reg * 0.8;
    }

    // capacity vessel: appears on registration; A (5/8) then B (3/8) fill with a springy overshoot
    if (vesselMat.current) vesselMat.current.opacity = 0.12 + reg * 0.18;
    const a = ss(0.55, 0.66, p), b = ss(0.67, 0.78, p);
    const hA = V_H * 0.625 * a, hB = V_H * 0.375 * b;
    if (fillA.current) {
      fillA.current.scale.y = Math.max(hA, 0.0001);
      fillA.current.position.y = VESSEL.y - V_H / 2 + hA / 2;
    }
    if (fillB.current) {
      fillB.current.scale.y = Math.max(hB, 0.0001);
      fillB.current.position.y = VESSEL.y - V_H / 2 + hA + hB / 2;
    }
    // Bank C: drops in, hits the full rim, bounces off and fades red
    if (sliceC.current) {
      const c = ss(0.82, 0.88, p), bounce = ss(0.88, 0.96, p);
      const rimY = VESSEL.y + V_H / 2 + 0.2;
      const y = THREE.MathUtils.lerp(rimY + 1.6, rimY, c) + Math.sin(bounce * Math.PI) * 0.9 + bounce * 0.4;
      sliceC.current.position.set(VESSEL.x + bounce * 0.9, y, VESSEL.z + bounce * 0.3);
      sliceC.current.rotation.z = -bounce * 1.4;
      const m = sliceC.current.material as THREE.MeshStandardMaterial;
      m.color.set(bounce > 0.05 ? ROSE : BANK_C);
      m.emissive.set(bounce > 0.05 ? ROSE : BANK_C);
      m.opacity = c * (1 - ss(0.94, 1, p));
      sliceC.current.visible = c > 0.01;
    }
  });

  return (
    <group ref={root}>
      {/* glass invoice slab */}
      <Float speed={1.4} rotationIntensity={0.25} floatIntensity={0.35}>
        <group position={SLAB}>
          <RoundedBox args={[1.5, 2.05, 0.07]} radius={0.06} smoothness={4}>
            <meshPhysicalMaterial color="#ffffff" transmission={0.96} thickness={0.9} roughness={0.05} ior={1.45}
              clearcoat={1} clearcoatRoughness={0.1} iridescence={0.6} iridescenceIOR={1.3} attenuationColor="#f4b400" attenuationDistance={1.8} />
          </RoundedBox>
          {[0.72, 0.56, 0.4, 0.24].map((y, i) => (
            <mesh key={y} position={[-0.18 + (i % 2) * 0.05, y, 0.045]}>
              <boxGeometry args={[i === 0 ? 0.8 : 0.95 - i * 0.12, 0.05, 0.01]} />
              <meshStandardMaterial color="#16211c" emissive="#2f6db5" emissiveIntensity={0.35} />
            </mesh>
          ))}
          {/* QR block */}
          <group position={[-0.42, -0.6, 0.045]}>
            {Array.from({ length: 16 }).map((_, i) => ((i * 7) % 3 !== 0) && (
              <mesh key={i} position={[(i % 4) * 0.075 - 0.11, Math.floor(i / 4) * 0.075 - 0.11, 0]}>
                <boxGeometry args={[0.06, 0.06, 0.01]} />
                <meshStandardMaterial color="#ffffff" emissive="#1d8a52" emissiveIntensity={0.5} />
              </mesh>
            ))}
          </group>
        </group>
      </Float>

      {/* verifier orbs, beams and sparks */}
      {[0, 1, 2, 3].map((i) => (
        <group key={i}>
          <mesh ref={(m) => { orbs.current[i] = m; }} position={[SLAB.x, SLAB.y, 0]}>
            <sphereGeometry args={[0.1, 32, 32]} />
            <meshStandardMaterial color="#ffffff" emissive={DIM} roughness={0.2} metalness={0.3} />
          </mesh>
          <Line ref={(l: any) => { beams.current[i] = l; }} points={[[0, 0, 0], [0, 0, 0]]} color="#1d8a52" lineWidth={1.6} transparent opacity={0} />
          <mesh ref={(m) => { sparks.current[i] = m; }} visible={false}>
            <sphereGeometry args={[0.035, 12, 12]} />
            <meshBasicMaterial color="#16211c" />
          </mesh>
        </group>
      ))}

      {/* contract node */}
      <Line ref={regBeam} points={[SLAB.toArray(), CONTRACT.toArray()]} color="#2f6db5" lineWidth={2} transparent opacity={0} dashed dashSize={0.12} gapSize={0.08} />
      <Float speed={2} floatIntensity={0.4} rotationIntensity={0}>
        <mesh ref={diamond} position={CONTRACT}>
          <octahedronGeometry args={[0.32, 0]} />
          <meshStandardMaterial color="#fff8ee" emissive={DIM} roughness={0.15} metalness={0.6} flatShading />
        </mesh>
      </Float>

      {/* capacity vessel */}
      <group>
        <mesh position={VESSEL}>
          <cylinderGeometry args={[V_R, V_R, V_H, 48, 1, true]} />
          <meshPhysicalMaterial ref={vesselMat} color="#ffffff" transmission={0.6} roughness={0.08} thickness={0.2} transparent opacity={0.15} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[VESSEL.x, VESSEL.y - V_H / 2, VESSEL.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[V_R, 48]} />
          <meshStandardMaterial color="#efe9dc" />
        </mesh>
        <mesh ref={fillA} position={VESSEL}>
          <cylinderGeometry args={[V_R * 0.92, V_R * 0.92, 1, 48]} />
          <meshStandardMaterial color={BANK_A} emissive={BANK_A} emissiveIntensity={0.55} roughness={0.3} />
        </mesh>
        <mesh ref={fillB} position={VESSEL}>
          <cylinderGeometry args={[V_R * 0.92, V_R * 0.92, 1, 48]} />
          <meshStandardMaterial color={BANK_B} emissive={BANK_B} emissiveIntensity={0.55} roughness={0.3} />
        </mesh>
        <mesh ref={sliceC} visible={false}>
          <cylinderGeometry args={[V_R * 0.9, V_R * 0.9, 0.36, 48]} />
          <meshStandardMaterial color={BANK_C} emissive={BANK_C} emissiveIntensity={0.7} transparent />
        </mesh>
      </group>

      <Sparkles count={45} scale={[7, 4, 2]} size={2.2} speed={0.35} opacity={0.5} color="#f4b400" />
    </group>
  );
}

export default function VaultCanvas(props: Props & { active?: boolean }) {
  return (
    <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0.15, 8.4], fov: 35 }} frameloop={props.active === false ? "never" : "always"}
      gl={{ antialias: true, powerPreference: "high-performance", alpha: true }}>
      <ambientLight intensity={0.35} />
      <directionalLight position={[3, 4, 5]} intensity={1.2} />
      <pointLight position={[-3, -1, 3]} intensity={6} color="#1d8a52" distance={8} />
      <pointLight position={[3, 2, 2]} intensity={6} color="#2f6db5" distance={8} />
      <Scene {...props} />
      <Environment resolution={256}>
        <Lightformer form="rect" intensity={3} position={[0, 4, -4]} scale={[10, 2, 1]} color="#ffffff" />
        <Lightformer form="rect" intensity={2} position={[-5, 0, 2]} scale={[2, 6, 1]} color="#1d8a52" />
        <Lightformer form="rect" intensity={2} position={[5, 0, 2]} scale={[2, 6, 1]} color="#2f6db5" />
        <Lightformer form="ring" intensity={1.5} position={[0, -3, 3]} scale={3} color="#ffffff" />
      </Environment>
    </Canvas>
  );
}
