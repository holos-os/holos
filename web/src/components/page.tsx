import { type ReactNode, useEffect } from "react";

/** Names the page in the browser's tab and history. */
export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} · Holos`;
  }, [title]);
}

interface PageProps {
  /** The name of the page, also shown in the browser's tab. */
  title: string;
  /** Replaces the title as the heading. */
  heading?: ReactNode;
  children: ReactNode;
}

/** The frame of every page in the app shell: its width, heading and title. */
export function Page({ title, heading = title, children }: PageProps) {
  usePageTitle(title);
  return (
    <div className="mx-auto w-full max-w-page px-4 py-5 md:px-8 md:py-7">
      <h1 tabIndex={-1} className="text-xl font-semibold">
        {heading}
      </h1>
      <div className="mt-5">{children}</div>
    </div>
  );
}
