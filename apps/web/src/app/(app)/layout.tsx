"use client";

import React from "react";
import { AppSessionProvider } from "@/components/shell/AppSession";
import { AppShell } from "@/components/shell/AppShell";
import { SheetsHost } from "@/components/shell/SheetsHost";
import { ToastProvider } from "@/components/shell/Toast";
import { VillageProvider } from "@/components/home/VillageProvider";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppSessionProvider>
      <ToastProvider>
        <VillageProvider>
          <SheetsHost>
            <AppShell>{children}</AppShell>
          </SheetsHost>
        </VillageProvider>
      </ToastProvider>
    </AppSessionProvider>
  );
}
