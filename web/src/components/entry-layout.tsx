import type { ReactNode } from "react";

import { Logo } from "@/components/logo";
import { usePageTitle } from "@/components/page";

interface EntryLayoutProps {
  title: string;
  /** Replaces the title as the heading. */
  heading?: ReactNode;
  /** Between the logo and the heading, such as progress. */
  above?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

/** The frame of pages outside the app shell. */
export function EntryLayout({ title, heading = title, above, children, footer }: EntryLayoutProps) {
  usePageTitle(title);
  return (
    <div
      data-entry
      className="flex min-h-dvh flex-col items-center sm:bg-canvas sm:px-4 sm:pt-(--entry-top) sm:pb-8"
    >
      <main className="w-full px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-6 sm:max-w-form sm:rounded-xl sm:border sm:bg-background sm:p-7">
        <div className="flex items-center gap-2 text-base font-semibold">
          <Logo className="size-5 text-primary-text" />
          Holos
        </div>
        {above && <div className="mt-5">{above}</div>}
        <h1 tabIndex={-1} className="mt-6 text-xl font-semibold">
          {heading}
        </h1>
        {children}
      </main>
      {footer && (
        <footer className="w-full px-5 pb-6 sm:max-w-form sm:px-7 sm:pt-4">{footer}</footer>
      )}
    </div>
  );
}
