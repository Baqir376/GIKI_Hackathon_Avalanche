"use client";

import dynamic from "next/dynamic";
import { motion, type MotionValue, useInView } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useQuality } from "../interact";
import { StoryHero } from "../StoryHero";

// three.js is only downloaded on the client, after first paint.
const VaultCanvas = dynamic(() => import("./Vault"), { ssr: false, loading: () => <StageLoader /> });
const VesselCanvas = dynamic(() => import("./Vessel"), { ssr: false });

function StageLoader() {
  return (
    <div className="grid h-full w-full place-items-center">
      <motion.div className="h-16 w-16 rounded-2xl border border-mint/40" animate={{ rotate: [0, 90, 180], borderRadius: ["30%", "50%", "30%"] }}
        transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }} />
    </div>
  );
}

/** 3D when possible; otherwise the 2D animated story. Rendering pauses when off-screen. */
export function VaultStage({ progress, auto = false, className = "", fallback = true }: {
  progress?: MotionValue<number>; auto?: boolean; className?: string; fallback?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref, { margin: "200px" });
  const { quality, webgl } = useQuality();
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    // Progressive enhancement: three.js (~the heaviest chunk) loads on the first sign of a real visitor
    // (pointer, scroll, touch, key) or after 8s, so first paint and interactivity stay light.
    const go = () => setIdle(true);
    const evs = ["pointermove", "scroll", "touchstart", "keydown", "wheel"] as const;
    evs.forEach((e) => window.addEventListener(e, go, { once: true, passive: true }));
    const t = setTimeout(go, 8000);
    return () => { clearTimeout(t); evs.forEach((e) => window.removeEventListener(e, go)); };
  }, []);
  const use3D = quality === "high" && webgl;
  return (
    <div ref={ref} className={className} data-cursor={use3D ? "Drag" : undefined}>
      {use3D ? (idle ? <VaultCanvas progress={progress} auto={auto} active={visible} /> : <StageLoader />) : fallback ? <StoryHero /> : null}
    </div>
  );
}

export function VesselStage({ capacity, allocations, reserved, className = "" }: {
  capacity: number; allocations: { color: string; amount: number }[]; reserved: number; className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref);
  const { quality, webgl } = useQuality();
  if (!(quality === "high" && webgl)) return null;
  return (
    <div ref={ref} className={className}>
      <VesselCanvas capacity={capacity} allocations={allocations} reserved={reserved} active={visible} />
    </div>
  );
}
