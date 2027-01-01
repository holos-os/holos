import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { useMutation } from "@connectrpc/connect-query";
import { useMutation as useTask } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState } from "react";

import {
  Field,
  FieldError,
  FieldHint,
  FieldLabel,
  Fieldset,
  FieldsetLegend,
} from "@/components/ui/field";
import { controlStyles, Input } from "@/components/ui/input";
import { InstanceService } from "@/gen/holos/instance/v1/instance_pb";
import { SetupStep } from "@/gen/holos/setup/v1/setup_pb";
import { deriveAccent, normalizeHex } from "@/lib/accent";
import { useAppState, useUpdateAppState } from "@/lib/app-state";
import { useAppearancePreview } from "@/lib/appearance";
import { cn } from "@/lib/utils";

import { StepLayout } from "./step-layout";
import { useCompleteStep } from "./use-complete-step";

const presets = [
  { name: "Purple", hex: "#7c3aed" },
  { name: "Indigo", hex: "#4f46e5" },
  { name: "Blue", hex: "#0369a1" },
  { name: "Teal", hex: "#0f766e" },
  { name: "Green", hex: "#15803d" },
  { name: "Amber", hex: "#d97706" },
  { name: "Red", hex: "#dc2626" },
  { name: "Pink", hex: "#be185d" },
];

export function AccentStep({ onDone }: { onDone: () => void }) {
  const saved = useAppState().instanceSettings?.accentColor || "#7c3aed";
  const updateAppState = useUpdateAppState();
  const completeStep = useCompleteStep();

  // What the user types, which is not a colour until it is complete.
  const [text, setText] = useState(saved);
  const [accent, setAccent] = useState(saved);
  const isInvalid = normalizeHex(text) === undefined;
  useAppearancePreview({ accent });

  const change = (value: string) => {
    setText(value);
    const hex = normalizeHex(value);
    if (hex) setAccent(hex);
  };

  const { mutateAsync: updateSettings } = useMutation(
    InstanceService.method.updateInstanceSettings,
  );
  const save = useTask({
    mutationFn: async () => {
      const { settings } = await updateSettings({ accentColor: accent });
      await updateAppState((state) => ({ ...state, instanceSettings: settings }));
      await completeStep(SetupStep.INSTANCE_SETTINGS);
    },
    onSuccess: onDone,
  });

  return (
    <StepLayout
      step="Colour"
      title="Choose an accent colour"
      description="It marks buttons, links and whatever is selected, for everybody who uses this instance."
      error={save.error}
      submitLabel="Continue"
      pending={save.isPending}
      onSubmit={() => !isInvalid && save.mutate()}
    >
      <Fieldset render={<RadioGroup value={accent} onValueChange={(hex) => change(hex)} />}>
        <FieldsetLegend>Colour</FieldsetLegend>
        <div className="grid grid-cols-4 gap-2 sm:not-pointer-coarse:grid-cols-8">
          {presets.map(({ name, hex }) => (
            <Radio.Root
              key={hex}
              value={hex}
              aria-label={name}
              title={name}
              className="flex h-control cursor-pointer items-center justify-center rounded-md"
              style={{ backgroundColor: hex, color: deriveAccent(hex, "light").primaryForeground }}
            >
              <Radio.Indicator>
                <Check aria-hidden className="size-4" strokeWidth={2.5} />
              </Radio.Indicator>
            </Radio.Root>
          ))}
        </div>
      </Fieldset>

      <Field invalid={isInvalid}>
        <FieldLabel>Or any other colour</FieldLabel>
        <div className="flex gap-2">
          <Input
            value={text}
            onValueChange={change}
            onBlur={() => !isInvalid && setText(accent)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className="tabular-nums"
          />
          <input
            type="color"
            aria-label="Pick a colour"
            value={accent}
            onChange={(event) => change(event.currentTarget.value)}
            className={cn(controlStyles, "w-14 shrink-0 cursor-pointer p-1")}
          />
        </div>
        <FieldError>{isInvalid && "Enter a colour such as #7c3aed."}</FieldError>
        <FieldHint>
          Holos adjusts the shade where needed, so that text stays easy to read.
        </FieldHint>
      </Field>

      <div aria-hidden className="grid grid-cols-2 gap-2">
        <Sample theme="light" />
        <Sample theme="dark" />
      </div>
    </StepLayout>
  );
}

/** What the accent looks like in one theme, whichever is in use. */
function Sample({ theme }: { theme: "light" | "dark" }) {
  return (
    <div
      className={cn(
        theme,
        "flex flex-col gap-2 rounded-md border bg-background p-2.5 text-xs text-foreground",
      )}
    >
      <span className="text-muted-foreground">{theme === "light" ? "Light" : "Dark"}</span>
      <span className="rounded-sm bg-primary-soft px-2 py-1 font-medium text-primary-text">
        Selected
      </span>
      <span className="rounded-sm bg-primary px-2 py-1 text-center font-medium text-primary-foreground">
        Button
      </span>
    </div>
  );
}
