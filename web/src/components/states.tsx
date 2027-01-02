import { CircleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/errors";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  /** A button or link that gets the user out of the empty state. */
  action?: ReactNode;
}

/** For a page or section that has nothing to show. */
export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center px-4 py-12 text-center">
      <Icon aria-hidden strokeWidth={1.5} className="size-8 text-muted-foreground" />
      <p className="mt-3 font-medium">{title}</p>
      {description && (
        <p className="mt-1 max-w-form text-pretty text-muted-foreground">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** A problem with what the user is looking at or has just tried. */
export function Alert({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-destructive/50 py-2 pr-2 pl-3"
    >
      <div className="flex min-w-0 flex-1 basis-56 items-start gap-2.5">
        <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
        <div className="min-w-0 text-pretty">{children}</div>
      </div>
      {action}
    </div>
  );
}

interface LoadErrorProps {
  /** What did not load, as a sentence. */
  title: string;
  error: unknown;
  retrying: boolean;
  onRetry: () => void;
}

/** Takes the place of content that could not be loaded. */
export function LoadError({ title, error, retrying, onRetry }: LoadErrorProps) {
  return (
    <Alert
      action={
        <Button variant="outline" pending={retrying} onClick={onRetry}>
          Try again
        </Button>
      }
    >
      <p className="font-medium">{title}</p>
      <p className="text-muted-foreground">{errorMessage(error)}</p>
    </Alert>
  );
}
