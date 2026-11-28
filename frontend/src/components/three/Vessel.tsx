"use client";

/* Live 3D capacity vessel for a receivable: stacked bank allocations (+ striped reserved) inside a glass cylinder.
   Values come from the contract via the API; segments spring to their heights when they change. */

import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { useRef } from "react";
import * as THREE from "three";

const H = 2.2, R = 0.62;

function Segment({ from, to, color, opacity = 1 }: { from: number; to: number; color: string; opacity?: number }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    const m = ref.current;
    if (!m) return;
    const h = Math.max((to - from) * H, 0.0001);
    m.scale.y = THREE.MathUtils.damp(m.scale.y, h, 5, dt);
    const targetY = -H / 2 + from * H + m.scale.y / 2;
    m.position.y = THREE.MathUtils.damp(m.position.y, targetY, 5, dt);
  });
  return (
    <mesh ref={ref} position={[0, -H / 2, 0]} scale={[1, 0.0001, 1]}>
      <cylinderGeometry args={[R * 0.9, R * 0.9, 1, 48]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.5} roughness={0.3} transparent={opacity < 1} opacity={opacity} />
    </mesh>
  );
}

function Scene({ capacity, allocations, reserved }: { capacity: number; allocations: { color: string; amount: number }[]; reserved: number }) {
  const g = useRef<THREE.Group>(null);
  useFrame((state, dt) => {
    if (!g.current) return;
    g.current.rotation.y += dt * 0.25;
    g.current.rotation.x = THREE.MathUtils.damp(g.current.rotation.x, 0.25 - state.pointer.y * 0.2, 3, dt);
    g.current.rotation.z = THREE.MathUtils.damp(g.current.rotation.z, -state.pointer.x * 0.12, 3, dt);
  });
  // pure cumulative stacking (no mutation during render)
  const kept = allocations.filter((a) => a.amount > 0);
  const ends = kept.map((_, i) => kept.slice(0, i + 1).reduce((t, a) => t + a.amount, 0));
  const segs = kept.map((a, i) => ({ from: (ends[i] - a.amount) / capacity, to: ends[i] / capacity, color: a.color }));
  const acc = ends.length ? ends[ends.length - 1] : 0;
  const resFrom = acc / capacity, resTo = Math.min(1, (acc + reserved) / capacity);
  return (
    <group ref={g}>
      <mesh>
        <cylinderGeometry args={[R, R, H, 64, 1, true]} />
        <meshPhysicalMaterial color="#ffffff" transmission={0.7} roughness={0.06} thickness={0.25} transparent opacity={0.22} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, -H / 2, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[R, 64]} />
        <meshStandardMaterial color="#efe9dc" />
      </mesh>
      <mesh position={[0, H / 2, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[R * 0.98, R * 1.04, 64]} />
        <meshStandardMaterial color={acc + reserved >= capacity ? "#d1283b" : "#1d8a52"} emissive={acc + reserved >= capacity ? "#d1283b" : "#1d8a52"} emissiveIntensity={1.2} />
      </mesh>
      {segs.map((s, i) => <Segment key={i} {...s} />)}
      {reserved > 0 && <Segment from={resFrom} to={resTo} color="#ffffff" opacity={0.25} />}
    </group>
  );
}

export default function VesselCanvas(props: { capacity: number; allocations: { color: string; amount: number }[]; reserved: number; active?: boolean }) {
  return (
    <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0.6, 5.2], fov: 35 }} frameloop={props.active === false ? "never" : "always"} gl={{ alpha: true, antialias: true }}>
      <ambientLight intensity={0.4} />
      <directionalLight position={[2, 3, 4]} intensity={1.2} />
      <Scene {...props} />
      <Environment resolution={128}>
        <Lightformer form="rect" intensity={3} position={[0, 3, -3]} scale={[6, 2, 1]} />
        <Lightformer form="rect" intensity={2} position={[-3, 0, 2]} scale={[1, 4, 1]} color="#1d8a52" />
        <Lightformer form="rect" intensity={2} position={[3, 0, 2]} scale={[1, 4, 1]} color="#2f6db5" />
      </Environment>
    </Canvas>
  );
}
