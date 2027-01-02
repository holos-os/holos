import { useMutation } from "@tanstack/react-query";

import { SetupStep } from "@/gen/holos/setup/v1/setup_pb";

import { StepLayout } from "./step-layout";
import { useCompleteStep } from "./use-complete-step";

export function FinishStep({ onBack }: { onBack: () => void }) {
  const completeStep = useCompleteStep();
  const finish = useMutation({ mutationFn: () => completeStep(SetupStep.FINISH) });
  return (
    <StepLayout
      step="Finish"
      title="Ready to go!"
      heading={
        <>
          Ready to go!<span aria-hidden>&nbsp;🎉</span>
        </>
      }
      description="You're all ready to explore your data and transform your daily routine."
      error={finish.error}
      submitLabel="Finish setup"
      pending={finish.isPending}
      onBack={onBack}
      onSubmit={() => finish.mutate()}
    >
      <p className="-mt-3 text-pretty text-muted-foreground">
        Please remove the{" "}
        <code className="wrap-anywhere text-foreground">HOLOS_BOOTSTRAP_TOKEN</code> environment
        variable from the application.
      </p>
    </StepLayout>
  );
}
