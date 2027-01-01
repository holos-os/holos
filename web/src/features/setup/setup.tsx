import { useState } from "react";

import { SetupStep } from "@/gen/holos/setup/v1/setup_pb";
import { useAppState } from "@/lib/app-state";

import { AccentStep } from "./accent-step";
import { AccountStep } from "./account-step";
import { FinishStep } from "./finish-step";
import { PreferencesStep } from "./preferences-step";

/** Takes the administrator from an empty instance to a usable one. */
export function Setup({ signInError }: { signInError?: string }) {
  const { viewer } = useAppState();
  // The server knows how far setup got. An earlier step can be opened again.
  const [revisited, setRevisited] = useState<SetupStep>();
  if (!viewer) return <AccountStep signInError={signInError} />;

  const next = () => setRevisited(undefined);
  switch (revisited ?? viewer.setupStep) {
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
