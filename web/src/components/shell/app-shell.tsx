import { type ReactNode, useRef } from "react";

import { ConnectionBanner } from "@/components/shell/connection-banner";
import { Navigation } from "@/components/shell/navigation";
import { Permission } from "@/gen/holos/authz/v1/authz_pb";
import { can, useAppState } from "@/lib/app-state";

/** The navigation and the space for a page. */
export function AppShell({ children }: { children: ReactNode }) {
  const state = useAppState();
  const main = useRef<HTMLElement>(null);
  // The session has just ended, and the root route is about to leave this page.
  if (!state.viewer) return null;
  return (
    <div data-app-shell className="pb-nav-inset md:flex">
      <a
        href="#main"
        onClick={(event) => {
          // Without this, the router takes the fragment for a navigation.
          event.preventDefault();
          main.current?.focus();
        }}
        className="fixed top-2 left-2 z-50 -translate-y-20 rounded-md bg-primary px-3 py-2 font-medium text-primary-foreground focus:translate-y-0"
      >
        Skip to content
      </a>
      <Navigation viewer={state.viewer} isAdmin={can(state, Permission.INSTANCE_SETTINGS_WRITE)} />
      <main
        id="main"
        ref={main}
        tabIndex={-1}
        className="min-w-0 flex-1 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] outline-none max-md:pl-[env(safe-area-inset-left)]"
      >
        <ConnectionBanner />
        {children}
      </main>
    </div>
  );
}
