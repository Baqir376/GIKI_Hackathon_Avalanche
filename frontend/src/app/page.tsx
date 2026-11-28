"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { ease, Pulse } from "@/components/fx";
import { MarketingShell } from "@/components/Shell";
import { ScrollRail } from "@/components/ScrollRail";
import { ContractPlayground } from "@/components/signature";
import { StampHero } from "@/components/landing/StampHero";
import { useIntroDone } from "@/components/landing/Opening";
import { BlindSpot, CONTRACT, Faq, FinalCta, HowItWorks, Proof } from "@/components/landing/Sections";
import { usePoll } from "@/lib/api";

export default function Home() {
  return (
    <MarketingShell>
      <ScrollRail sections={[
        { id: "top", label: "Start" }, { id: "problem", label: "The problem" }, { id: "how", label: "How it works" },
        { id: "play", label: "Try it" }, { id: "proof", label: "Proof" }, { id: "faq", label: "FAQ" },
      ]} />
      <Hero />
      <div className="mx-auto max-w-7xl space-y-36 px-5 pb-10 pt-28 sm:px-8 xl:pl-24">
        <BlindSpot />
        <HowItWorks />
        <ContractPlayground />
        <Proof />
        <Faq />
        <FinalCta />
      </div>
    </MarketingShell>
  );
}

function Hero() {
  const { data: h } = usePoll<any>("/api/health", 5000);
  const verifiersUp = h ? Object.values(h.verifiers ?? {}).filter((v: any) => v.ok).length : null;
  const ready = useIntroDone();
  // every hero element waits for the opening to hand over, then assembles in one choreographed pass
  const rise = (d: number) => ({ initial: { opacity: 0, y: 18 }, animate: ready ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }, transition: { delay: d, duration: 0.8, ease } });
  const line = (d: number) => ({ initial: { y: "105%" }, animate: ready ? { y: "0%" } : { y: "105%" }, transition: { delay: d, duration: 0.9, ease } });
  return (
    <section id="top" className="relative overflow-hidden">
      <div className="mx-auto grid min-h-[100svh] max-w-7xl items-center gap-10 px-5 pb-16 pt-32 sm:px-8 lg:grid-cols-[minmax(0,500px)_1fr] lg:gap-12 xl:pl-24">
        <div>
          <motion.a {...rise(0.1)} href={`https://testnet.snowtrace.io/address/${CONTRACT}`} target="_blank" rel="noreferrer" data-cursor="Verify"
            className="inline-flex items-center gap-2 rounded-full bg-white py-1.5 pl-2.5 pr-3.5 text-[14px] font-medium text-fg-2 shadow-sm ring-1 ring-fg/10">
            <Pulse /> Live on Avalanche Fuji <span className="text-fg-3">·</span> contract verified ↗
          </motion.a>
          <h1 className="mt-7 font-display text-[clamp(2.8rem,5vw,4.6rem)] font-semibold leading-[0.98]">
            {["One invoice.", "Many banks.", "Never lent twice."].map((t, i) => (
              <span key={t} className="block overflow-hidden pb-[0.08em]">
                <motion.span {...line(0.15 + i * 0.12)} className={`block ${i === 2 ? "italic text-brand" : ""}`}>{t}</motion.span>
              </span>
            ))}
          </h1>
          <motion.p {...rise(0.5)} className="mt-7 max-w-xl text-[19px] leading-relaxed text-fg-2">
            VerityFlow lets banks finance the same receivable in parts without ever over-lending. Four independent checks sign
            the invoice, Avalanche enforces one shared limit, and no bank&apos;s data is shared.
          </motion.p>
          <motion.div {...rise(0.62)} className="mt-10 flex flex-wrap items-center gap-6">
            <Link href="/app" data-cursor="Launch" className="key">Launch the live demo <ArrowRight size={18} /></Link>
            <a href="#play" className="text-[17px] font-semibold text-fg underline decoration-saffron decoration-2 underline-offset-[6px] transition hover:text-saffron">Try to over-lend yourself</a>
          </motion.div>
          <motion.p {...rise(0.7)} className="mt-4 text-[14px] text-fg-3">Opens the workspace with a 30-second guided tour. No sign-up; you switch between supplier, buyer and bank seats in one click.</motion.p>
          <motion.dl {...rise(0.75)} className="mt-10 flex flex-wrap gap-x-10 gap-y-4 text-[14px]">
            <div><dt className="text-fg-3">Latest Fuji block</dt><dd className="num mt-0.5 text-[18px] font-semibold">{h?.chain?.block ? `#${h.chain.block.toLocaleString()}` : "…"}</dd></div>
            <div><dt className="text-fg-3">Verifier nodes online</dt><dd className="num mt-0.5 text-[18px] font-semibold">{verifiersUp ?? "…"}/4</dd></div>
            <div><dt className="text-fg-3">Invariant</dt><dd className="num mt-0.5 text-[18px] font-semibold">reserved + allocated ≤ cap</dd></div>
          </motion.dl>
        </div>
        <div className="hidden justify-start lg:flex">
          <StampHero start={ready} />
        </div>
      </div>
    </section>
  );
}
