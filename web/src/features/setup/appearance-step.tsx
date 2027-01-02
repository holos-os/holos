import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { useMutation as useTask } from "@tanstack/react-query";
import { Check, Pipette } from "lucide-react";
import { useRef, useState } from "react";

import { Field, FieldError, FieldHint, Fieldset, FieldsetLegend } from "@/components/ui/field";
import { controlStyles, Input } from "@/components/ui/input";
import { Theme } from "@/gen/holos/preferences/v1/preferences_pb";
import { SetupStep } from "@/gen/holos/setup/v1/setup_pb";
import { normalizeHex, visibleColor } from "@/lib/accent";
import { usePreferences } from "@/lib/app-state";
import { useAppearancePreview } from "@/lib/appearance";
import { browserTheme } from "@/lib/browser-defaults";
import { useSaveAppearance } from "@/lib/use-appearance";
import { cn } from "@/lib/utils";

import { Miniature } from "./miniature";
import { StepLayout } from "./step-layout";
import { useCompleteStep } from "./use-complete-step";

const themes = [
  { value: Theme.LIGHT, name: "Light", className: "light" },
  { value: Theme.DARK, name: "Dark", className: "dark" },
];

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

export function AppearanceStep({ onDone }: { onDone: () => void }) {
  const saved = usePreferences();
  const [theme, setTheme] = useState(() => saved.theme || browserTheme());
  const [accent, setAccent] = useState(saved.accentColor);
  // What the user types, which is not a colour until it is complete. Undefined
  // while one of the presets is selected.
  const [customText, setCustomText] = useState(() =>
    presets.some(({ hex }) => hex === saved.accentColor) ? undefined : saved.accentColor,
  );
  const isInvalid = customText !== undefined && !normalizeHex(customText);
  const customInput = useRef<HTMLInputElement>(null);
  useAppearancePreview({ theme, accent });

  const { mutateAsync: saveAppearance } = useSaveAppearance();
  const completeStep = useCompleteStep();
  const save = useTask({
    mutationFn: async () => {
      await saveAppearance({ theme, accentColor: accent });
      await completeStep(SetupStep.APPEARANCE);
    },
    onSuccess: onDone,
  });

  return (
    <StepLayout
      step="Appearance"
      title="Choose how Holos looks"
      description="This page changes as you choose, and only for you."
      error={save.error}
      submitLabel="Continue"
      pending={save.isPending}
      onSubmit={() => {
        if (isInvalid) customInput.current?.focus();
        else save.mutate();
      }}
    >
      <ThemeCards value={theme} onValueChange={setTheme} />
      <div>
        <Swatches
          value={customText === undefined ? accent : custom}
          onValueChange={(value) => {
            setCustomText(value === custom ? accent : undefined);
            if (value !== custom) setAccent(value);
          }}
        />
        {customText !== undefined && (
          <CustomColor
            ref={customInput}
            text={customText}
            accent={accent}
            isInvalid={isInvalid}
            onTextChange={(text) => {
              setCustomText(text);
              setAccent((current) => normalizeHex(text) ?? current);
            }}
          />
        )}
      </div>
    </StepLayout>
  );
}

interface ChoiceProps<Value> {
  value: Value;
  onValueChange: (value: Value) => void;
}

function ThemeCards({ value, onValueChange }: ChoiceProps<Theme>) {
  return (
    <Fieldset className="gap-2" render={<RadioGroup value={value} onValueChange={onValueChange} />}>
      <FieldsetLegend>Theme</FieldsetLegend>
      <div className="grid grid-cols-2 gap-4">
        {themes.map((theme) => (
          <Radio.Root
            key={theme.value}
            value={theme.value}
            className="group flex cursor-pointer flex-col gap-2.5 rounded-lg select-none focus-visible:outline-offset-4"
          >
            {/* The frame covers the edge of the drawing, which stays just inside
                it so that nothing shows through around the corners. */}
            <span
              className={cn(
                theme.className,
                "relative after:absolute after:inset-0 after:rounded-lg after:border after:border-input group-data-checked:after:border-2 group-data-checked:after:border-primary",
              )}
            >
              <span className="block [clip-path:inset(0.5px_round_calc(var(--radius-lg)-0.5px))]">
                <Miniature />
              </span>
            </span>
            <span className="flex items-center gap-2 text-muted-foreground group-hover:text-foreground group-data-checked:font-medium group-data-checked:text-foreground">
              <span
                aria-hidden
                className="flex size-4 items-center justify-center rounded-full border border-input group-data-checked:border-primary group-data-checked:bg-primary group-data-checked:text-primary-foreground"
              >
                <Radio.Indicator>
                  <Check className="size-2.5" strokeWidth={3.5} />
                </Radio.Indicator>
              </span>
              {theme.name}
            </span>
          </Radio.Root>
        ))}
      </div>
    </Fieldset>
  );
}

/** The value of the last swatch, which stands for any other colour. */
const custom = "custom";

function Swatches({ value, onValueChange }: ChoiceProps<string>) {
  return (
    <Fieldset className="gap-2" render={<RadioGroup value={value} onValueChange={onValueChange} />}>
      <FieldsetLegend>Accent colour</FieldsetLegend>
      {/* Each target is larger than its swatch, by what the margins take back. */}
      <div className="-mx-1 grid grid-cols-[repeat(5,auto)] justify-between gap-y-2 not-pointer-coarse:-my-1 sm:grid-cols-[repeat(9,auto)]">
        {presets.map(({ name, hex }) => (
          <Swatch
            key={hex}
            value={hex}
            name={name}
            style={{
              backgroundColor: visibleColor(hex),
              color: visibleColor(hex, "primaryForeground"),
            }}
          />
        ))}
        <Swatch
          value={custom}
          name="Custom colour"
          className="border border-input text-muted-foreground group-hover:text-foreground group-data-checked:border-0 group-data-checked:bg-primary group-data-checked:text-primary-foreground"
        >
          <Pipette aria-hidden className="size-4 group-data-checked:hidden" />
        </Swatch>
      </div>
    </Fieldset>
  );
}

interface SwatchProps extends React.ComponentProps<"span"> {
  value: string;
  name: string;
}

function Swatch({ value, name, className, children, ...props }: SwatchProps) {
  return (
    <Radio.Root
      value={value}
      aria-label={name}
      title={name}
      className="group size-9 cursor-pointer p-1 outline-none pointer-coarse:size-11"
    >
      <span
        className={cn(
          "flex size-full items-center justify-center rounded-full outline-offset-2 outline-ring forced-color-adjust-none group-focus-visible:outline-2",
          className,
        )}
        {...props}
      >
        {children}
        <Radio.Indicator>
          <Check aria-hidden className="size-4" strokeWidth={2.5} />
        </Radio.Indicator>
      </span>
    </Radio.Root>
  );
}

interface CustomColorProps {
  ref: React.Ref<HTMLInputElement>;
  text: string;
  /** The last text that was a colour. */
  accent: string;
  isInvalid: boolean;
  onTextChange: (text: string) => void;
}

function CustomColor({ ref, text, accent, isInvalid, onTextChange }: CustomColorProps) {
  return (
    <Field invalid={isInvalid} className="mt-3">
      <div className="flex gap-2">
        <input
          type="color"
          aria-label="Pick a colour"
          value={accent}
          onChange={(event) => onTextChange(event.currentTarget.value)}
          className={cn(
            controlStyles,
            "max-w-control shrink-0 cursor-pointer p-0 focus-visible:outline-offset-0",
            "[&::-moz-color-swatch]:rounded-[calc(var(--radius-md)-1px)] [&::-moz-color-swatch]:border-0",
            "[&::-webkit-color-swatch]:rounded-[calc(var(--radius-md)-1px)] [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0",
          )}
        />
        <Input
          ref={ref}
          aria-label="Hex colour"
          value={text}
          onValueChange={onTextChange}
          onBlur={() => !isInvalid && onTextChange(accent)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          className="tabular-nums"
        />
      </div>
      {isInvalid ? (
        <FieldError>Enter a colour such as #7c3aed.</FieldError>
      ) : (
        <FieldHint>Holos adjusts it where needed to keep text easy to read.</FieldHint>
      )}
    </Field>
  );
}
