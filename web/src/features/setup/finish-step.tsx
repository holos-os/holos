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
      title="Ready to go"
      description="Finishing setup closes this instance to new accounts. Only you will be able to sign in."
      error={finish.error}
      submitLabel="Finish setup"
      pending={finish.isPending}
      onBack={onBack}
      onSubmit={() => finish.mutate()}
    >
      <p className="text-pretty text-muted-foreground">
        The bootstrap token has done its job, so you can remove{" "}
        <code className="wrap-anywhere text-foreground">HOLOS_BOOTSTRAP_TOKEN</code> from the server's
        environment.
      </p>
    </StepLayout>
  );
}
