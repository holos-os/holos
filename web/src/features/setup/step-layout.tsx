import { Check } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";

import { EntryLayout } from "@/components/entry-layout";
import { describeUser } from "@/components/shell/user-menu";
import { Alert } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useAppState } from "@/lib/app-state";
import { errorMessage } from "@/lib/errors";
import { useSignOut } from "@/lib/use-sign-out";
import { cn } from "@/lib/utils";

const steps = ["Account", "Colour", "Preferences", "Finish"] as const;

interface StepLayoutProps {
  step: (typeof steps)[number];
  title: string;
  description: string;
  children?: ReactNode;
  /** What went wrong when the step was submitted. */
  error?: unknown;
  submitLabel: string;
  pending: boolean;
  onSubmit: () => void;
  onBack?: () => void;
}

/** What the steps of setup have in common. */
export function StepLayout({
  step,
  title,
  description,
  children,
  error,
  submitLabel,
  pending,
  onSubmit,
  onBack,
}: StepLayoutProps) {
  useFocusOnNextStep();
  return (
    <EntryLayout title={title} above={<Progress step={step} />} footer={<SignedInAs />}>
      <p className="mt-1.5 text-pretty text-muted-foreground">{description}</p>
      <form
        noValidate
        className="mt-5 flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        {children}
        {error ? <Alert>{errorMessage(error)}</Alert> : null}
        <div className="flex gap-2">
          {onBack && (
            <Button type="button" variant="outline" onClick={onBack}>
              Back
            </Button>
          )}
          <Button type="submit" pending={pending} className="flex-1">
            {submitLabel}
          </Button>
        </div>
      </form>
    </EntryLayout>
  );
}

function Progress({ step }: { step: StepLayoutProps["step"] }) {
  const current = steps.indexOf(step);
  return (
    <ol aria-label="Setup steps" className="grid grid-cols-4 gap-1.5">
      {steps.map((label, index) => (
        <li
          key={label}
          aria-current={index === current ? "step" : undefined}
          className={cn(
            "flex flex-col gap-1.5 text-xs text-muted-foreground",
            index === current && "font-medium text-foreground",
          )}
        >
          <span
            aria-hidden
            className={cn("h-1 rounded-full bg-border", index <= current && "bg-primary")}
          />
          <span className="flex items-center gap-1">
            {label}
            {index < current && (
              <>
                <Check aria-hidden className="size-3 shrink-0" />
                <span className="sr-only">(done)</span>
              </>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

function SignedInAs() {
  const { viewer } = useAppState();
  const signOut = useSignOut();
  if (!viewer) return null;
  return (
    <div className="flex items-center justify-between gap-4 text-xs text-muted-foreground">
      <span className="min-w-0 truncate">Signed in as {describeUser(viewer.user).name}</span>
      <Button variant="ghost" className="-my-1 -mr-3 text-xs" onClick={signOut}>
        Sign out
      </Button>
    </div>
  );
}

/** Steps replace each other without a navigation, which would move the focus. */
function useFocusOnNextStep() {
  const isFirst = useRef(!document.activeElement || document.activeElement === document.body);
  useEffect(() => {
    if (!isFirst.current) document.querySelector("h1")?.focus();
  }, []);
}
