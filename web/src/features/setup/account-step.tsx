import { Code, ConnectError } from "@connectrpc/connect";
import { useMutation } from "@connectrpc/connect-query";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { SignInProblem } from "@/components/sign-in-problem";
import { Field, FieldError, FieldHint, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SetupService } from "@/gen/holos/setup/v1/setup_pb";
import { appStateKey } from "@/lib/query-client";
import { leaveTo } from "@/lib/redirects";

import { StepLayout } from "./step-layout";

/** Exchanges the bootstrap token for a sign-in that creates the administrator. */
export function AccountStep({ signInError }: { signInError?: string }) {
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [token, setToken] = useState("");
  const [problem, setProblem] = useState("");

  const reject = (message: string) => {
    setProblem(message);
    input.current?.focus();
  };
  const { mutate, isPending, isSuccess, error } = useMutation(SetupService.method.beginSetup, {
    onSuccess: ({ redirectUrl }) => leaveTo(redirectUrl),
    onError: (failure) => {
      const { code, rawMessage } = ConnectError.from(failure);
      if (code === Code.PermissionDenied) reject(rawMessage);
      // Somebody else may have finished this step in the meantime.
      if (code === Code.FailedPrecondition) {
        void client.invalidateQueries({ queryKey: appStateKey });
      }
    },
  });

  return (
    <StepLayout
      step="Account"
      title="Set up Holos"
      description="Enter the bootstrap token, then sign in with your identity provider. The account you use becomes the administrator of this instance."
      error={problem ? undefined : error}
      submitLabel="Continue to sign in"
      // The button stays busy until the browser has left the page.
      pending={isPending || isSuccess}
      onSubmit={() => {
        const bootstrapToken = token.trim();
        if (!bootstrapToken) {
          reject("Enter the bootstrap token.");
          return;
        }
        setProblem("");
        mutate({ bootstrapToken });
      }}
    >
      <SignInProblem code={signInError} />
      <Field invalid={problem !== ""}>
        <FieldLabel>Bootstrap token</FieldLabel>
        <Input
          ref={input}
          type="password"
          autoComplete="off"
          value={token}
          onValueChange={(value) => {
            setToken(value);
            setProblem("");
          }}
        />
        <FieldError>{problem}</FieldError>
        <FieldHint>
          The value of <code className="wrap-anywhere">HOLOS_BOOTSTRAP_TOKEN</code> in the server's
          environment.
        </FieldHint>
      </Field>
    </StepLayout>
  );
}
