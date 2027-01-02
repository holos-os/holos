import { Link } from "@tanstack/react-router";
import { createContext, type ReactNode, use, useEffect } from "react";

import type { Module } from "@/lib/modules";
import { cn } from "@/lib/utils";

/** Names the page in the browser's tab and history. */
export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} · Holos`;
  }, [title]);
}

const InSection = createContext(false);

interface PageProps {
  /** The name of the page, also shown in the browser's tab. */
  title: string;
  /** Replaces the title as the heading. */
  heading?: ReactNode;
  children: ReactNode;
}

/**
 * The frame of every page in the app shell: its width, heading and title. In a
 * Section, which has the width and the heading, only the title is left.
 */
export function Page({ title, heading = title, children }: PageProps) {
  usePageTitle(title);
  if (use(InSection)) return children;
  return (
    <Frame heading={heading}>
      <div className="mt-5">{children}</div>
    </Frame>
  );
}

interface SectionProps {
  /** The heading of every page in the section. */
  title: string;
  tabs: Pick<Module, "to" | "label">[];
  children: ReactNode;
}

/** The frame around the pages of a module that has several, with a tab for each. */
export function Section({ title, tabs, children }: SectionProps) {
  return (
    <Frame heading={title}>
      {/* The hairline is a shadow, so that the current tab's line covers it. */}
      <nav aria-label={title} className="mt-2 shadow-[inset_0_-1px_var(--border)]">
        <ul className="-mx-2.5 no-scrollbar flex overflow-x-auto">
          {tabs.map(({ to, label }) => (
            <li key={to}>
              <Link
                to={to}
                activeOptions={{ exact: true, includeSearch: false }}
                resetScroll={false}
                className={cn(
                  "relative flex h-control items-center rounded-md px-2.5 whitespace-nowrap text-muted-foreground hover:text-foreground focus-visible:-outline-offset-2",
                  "aria-[current]:font-medium aria-[current]:text-primary-text aria-[current]:after:absolute aria-[current]:after:inset-x-2.5 aria-[current]:after:bottom-0 aria-[current]:after:h-0.5 aria-[current]:after:bg-primary",
                )}
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <InSection value>{children}</InSection>
    </Frame>
  );
}

function Frame({ heading, children }: { heading: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-page px-4 py-5 md:px-8 md:py-7">
      <h1 tabIndex={-1} className="text-xl font-semibold">
        {heading}
      </h1>
      {children}
    </div>
  );
}
