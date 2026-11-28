"use client";

/* The chain, in glass: a frosted Avalanche block with the four verifier orbs orbiting it. As each verifier stamps
   the invoice, its orb lights up and docks onto the block; when the receivable is registered the Avalanche mark
   inside glows red. The whole scene leans toward the mouse. Lit with in-scene Lightformers (no network fetch). */

import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Float, Lightformer, MeshTransmissionMaterial, RoundedBox } from "@react-three/drei";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

const ORB = ["#1d8a52", "#0f4c3a", "#1d8a52", "#2f6db5"];
const pointer = { x: 0, y: 0 };

function Scene({ signed, sealed }: { signed: number; sealed: boolean }) {
  const group = useRef<THREE.Group>(null);
  const orbs = useRef<(THREE.Mesh | null)[]>([]);
  const mark = useRef<THREE.MeshStandardMaterial>(null);
  const tri = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0.55); s.lineTo(0.5, -0.35); s.lineTo(0.2, -0.35); s.lineTo(0, 0.02); s.lineTo(-0.2, -0.35); s.lineTo(-0.5, -0.35); s.closePath();
    return s;
  }, []);

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const g = group.current;
    if (g) {
      g.rotation.y = THREE.MathUtils.damp(g.rotation.y, pointer.x * 0.6 + t * 0.12, 3, dt);
      g.rotation.x = THREE.MathUtils.damp(g.rotation.x, -pointer.y * 0.35 + 0.15, 3, dt);
    }
    orbs.current.forEach((m, i) => {
      if (!m) return;
      const docked = i < signed;
      const a = t * 0.7 + (i * Math.PI) / 2;
      const r = docked ? 1.12 : 2.1;
      const target = docked
        ? new THREE.Vector3([1, -1, 1, -1][i] * 0.62, [1, 1, -1, -1][i] * 0.62, 1.12) // docked on the front face corners
        : new THREE.Vector3(Math.cos(a) * r, Math.sin(a * 1.3) * 0.6, Math.sin(a) * r);
      m.position.lerp(target, 1 - Math.exp(-dt * 4));
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = THREE.MathUtils.damp(mat.emissiveIntensity, docked ? 2.2 : 0.35, 4, dt);
    });
    if (mark.current) mark.current.emissiveIntensity = THREE.MathUtils.damp(mark.current.emissiveIntensity, sealed ? 3 : 0.15, 3, dt);
  });

  return (
    <group ref={group}>
      <Float speed={1.4} rotationIntensity={0.25} floatIntensity={0.6}>
        <RoundedBox args={[1.9, 1.9, 1.9]} radius={0.22} smoothness={6}>
          <MeshTransmissionMaterial samples={6} resolution={384} thickness={1.1} roughness={0.14} transmission={1} ior={1.35}
            chromaticAberration={0.05} anisotropy={0.2} distortion={0.15} distortionScale={0.4} temporalDistortion={0.05}
            color="#fff8ee" background={new THREE.Color("#f5f0e6")} backside backsideThickness={0.4} />
        </RoundedBox>
        <mesh position={[0, 0, 0]}>
          <extrudeGeometry args={[tri, { depth: 0.18, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3 }]} />
          <meshStandardMaterial ref={mark} color="#e84142" emissive="#e84142" emissiveIntensity={0.15} roughness={0.35} />
        </mesh>
      </Float>
      {ORB.map((c, i) => (
        <mesh key={i} ref={(m) => { orbs.current[i] = m; }} position={[2, 0, 0]}>
          <sphereGeometry args={[0.17, 32, 32]} />
          <meshStandardMaterial color={c} emissive={c} emissiveIntensity={0.35} roughness={0.25} metalness={0.1} />
        </mesh>
      ))}
    </group>
  );
}

export default function HeroGlass({ signed, sealed, active = true }: { signed: number; sealed: boolean; active?: boolean }) {
  useEffect(() => {
    const on = (e: PointerEvent) => { pointer.x = e.clientX / innerWidth - 0.5; pointer.y = e.clientY / innerHeight - 0.5; };
    addEventListener("pointermove", on);
    return () => removeEventListener("pointermove", on);
  }, []);
  return (
    <Canvas dpr={[1, 1.75]} camera={{ position: [0, 0, 6], fov: 38 }} gl={{ alpha: true, antialias: true }} frameloop={active ? "always" : "never"}>
      <ambientLight intensity={0.6} />
      <directionalLight position={[3, 4, 5]} intensity={1.4} />
      <Scene signed={signed} sealed={sealed} />
      <Environment resolution={256}>
        <Lightformer intensity={2.2} position={[0, 4, 3]} scale={[8, 2, 1]} color="#ffffff" />
        <Lightformer intensity={1.4} position={[-4, 0, 2]} scale={[2, 6, 1]} color="#ffe2c4" />
        <Lightformer intensity={1.2} position={[4, -1, 2]} scale={[2, 6, 1]} color="#ffd9c9" />
      </Environment>
    </Canvas>
  );
}
