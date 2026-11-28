import type { ReactNode } from "react";
import { AppShell } from "@/components/Shell";

export const metadata = { title: "VerityFlow · Workspace" };

export default function AppLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
