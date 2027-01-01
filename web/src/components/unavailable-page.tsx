import { Link } from "@tanstack/react-router";

import { Page } from "@/components/page";
import { EmptyState } from "@/components/states";
import { buttonVariants } from "@/components/ui/button";
import type { Module } from "@/lib/modules";

/** Stands in for a module that Holos does not have yet. */
export function UnavailablePage({ module, hint }: { module: Module; hint?: string }) {
  return (
    <Page title={module.label}>
      <EmptyState
        icon={module.icon}
        title={`${module.label} is not available yet`}
        description={`This version of Holos does not include it. ${hint ?? ""}`}
        action={
          <Link to="/" className={buttonVariants({ variant: "outline" })}>
            Go to the dashboard
          </Link>
        }
      />
    </Page>
  );
}
