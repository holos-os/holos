import { type ErrorComponentProps, Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { EntryLayout } from "@/components/entry-layout";
import { Page } from "@/components/page";
import { Alert, EmptyState, LoadError } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import { errorMessage } from "@/lib/errors";
import { SearchX } from "lucide-react";

/** Takes the place of the whole app when its first request fails. */
export function StartProblem({ error }: ErrorComponentProps) {
  const router = useRouter();
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    setRetrying(true);
    await router.invalidate();
    setRetrying(false);
  };
  return (
    <EntryLayout title="Holos did not load">
      <div className="mt-4 flex flex-col gap-4">
        <Alert>{errorMessage(error)}</Alert>
        <Button pending={retrying} onClick={() => void retry()}>
          Try again
        </Button>
      </div>
    </EntryLayout>
  );
}

/** Takes the place of a page that failed to load or render. */
export function PageProblem({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  const retry = () => {
    reset();
    void router.invalidate();
  };
  return (
    <Page title="Something went wrong">
      <LoadError
        title="This page could not be shown."
        error={error}
        retrying={false}
        onRetry={retry}
      />
    </Page>
  );
}

export function NotFound() {
  return (
    <Page title="Page not found">
      <EmptyState
        icon={SearchX}
        title="There is nothing at this address"
        description="The link may be out of date, or the address may have a typing mistake."
        action={
          <Link to="/" className={buttonVariants({ variant: "outline" })}>
            Go to the dashboard
          </Link>
        }
      />
    </Page>
  );
}
