import { useEffect, useRef, useState } from "react";

import { SetupState, SetupStep } from "@/gen/holos/setup/v1/setup_pb";
import { useAppState } from "@/lib/app-state";

import { AccentStep } from "./accent-step";
import { AccountStep } from "./account-step";
import { FinishStep } from "./finish-step";
import { PreferencesStep } from "./preferences-step";

/** Takes the administrator from an empty instance to a usable one. */
export function Setup({ signInError }: { signInError?: string }) {
  const { setupState, viewer } = useAppState();
  // The server knows how far setup got. An earlier step can be opened again.
  const [revisited, setRevisited] = useState<SetupStep>();
  const step = revisited ?? viewer?.setupStep;
  useFocusOnNextStep(step);
  if (setupState === SetupState.BOOTSTRAP_REQUIRED) {
    return <AccountStep signInError={signInError} />;
  }
  // Setup or the session has just ended, and the root route is about to leave this page.
  if (setupState !== SetupState.IN_PROGRESS || !viewer) return null;

  const next = () => setRevisited(undefined);
  switch (step) {
    case SetupStep.PREFERENCES:
      return (
        <PreferencesStep onDone={next} onBack={() => setRevisited(SetupStep.INSTANCE_SETTINGS)} />
      );
    case SetupStep.FINISH:
      return <FinishStep onBack={() => setRevisited(SetupStep.PREFERENCES)} />;
    default:
      return (
        <AccentStep
          onDone={() =>
            // From here the preferences come next, even if they are done already.
            setRevisited(viewer.setupStep === SetupStep.FINISH ? SetupStep.PREFERENCES : undefined)
          }
        />
      );
  }
}

/** Steps replace each other without a navigation, which would move the focus. */
function useFocusOnNextStep(step: SetupStep | undefined) {
  const last = useRef(step);
  useEffect(() => {
    if (last.current === step) return;
    last.current = step;
    document.querySelector("h1")?.focus();
  }, [step]);
}
