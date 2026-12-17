import type { ReactNode } from "react";
import { BrandMark } from "@/components/layout/brand-mark";

/** Centered card used by the signed-out pages (sign in, password reset). */
export function AuthCard({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm space-y-6">
        <div className="glass-dark flex justify-center rounded-2xl bg-navy-900 px-5 py-4">
          <BrandMark />
        </div>
        <div className="surface space-y-5 p-6">
          <div className="space-y-1">
            <h1 className="text-lg font-semibold text-navy-900">{title}</h1>
            <p className="text-[13px] text-muted-foreground">{description}</p>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
