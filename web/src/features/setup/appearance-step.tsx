import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { useMutation as useTask } from "@tanstack/react-query";
import { Check, Plus } from "lucide-react";
import { useState } from "react";

import { ColorPicker } from "@/components/ui/color-picker";
import { Fieldset, FieldsetLegend } from "@/components/ui/field";
import { Theme } from "@/gen/holos/preferences/v1/preferences_pb";
import { SetupStep } from "@/gen/holos/setup/v1/setup_pb";
import { visibleColor } from "@/lib/accent";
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
      onSubmit={() => save.mutate()}
    >
      <ThemeCards value={theme} onValueChange={setTheme} />
      <Swatches value={accent} onValueChange={setAccent} />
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

const swatchStyles = {
  /** Larger than the swatch itself, for the pointer. */
  target: "group size-9 cursor-pointer p-1 outline-none pointer-coarse:size-11",
  face: "flex size-full items-center justify-center rounded-full outline-offset-2 outline-ring forced-color-adjust-none group-focus-visible:outline-2",
};

function Swatches({ value, onValueChange }: ChoiceProps<string>) {
  return (
    <Fieldset className="gap-2">
      <FieldsetLegend>Accent colour</FieldsetLegend>
      {/* The margins take back what the targets add around the swatches. */}
      <div className="-mx-1 grid grid-cols-[repeat(5,auto)] justify-between gap-y-2 not-pointer-coarse:-my-1 sm:grid-cols-[repeat(9,auto)]">
        <RadioGroup
          value={value}
          onValueChange={onValueChange}
          aria-label="Presets"
          // The legend names the whole fieldset, and would name this as well.
          aria-labelledby={undefined}
          className="contents"
        >
          {presets.map(({ name, hex }) => (
            <Radio.Root
              key={hex}
              value={hex}
              aria-label={name}
              title={name}
              className={swatchStyles.target}
            >
              <span
                className={swatchStyles.face}
                style={{
                  backgroundColor: visibleColor(hex),
                  color: visibleColor(hex, "primaryForeground"),
                }}
              >
                <Radio.Indicator>
                  <Check aria-hidden className="size-4" strokeWidth={2.5} />
                </Radio.Indicator>
              </span>
            </Radio.Root>
          ))}
        </RadioGroup>
        <CustomSwatch value={value} onValueChange={onValueChange} />
      </div>
    </Fieldset>
  );
}

const rainbow =
  "conic-gradient(oklch(0.66 0.21 25), oklch(0.69 0.15 70), oklch(0.68 0.16 140), oklch(0.66 0.13 210), oklch(0.6 0.19 265), oklch(0.62 0.23 325), oklch(0.66 0.21 25))";

/**
 * Stands for every colour that is not a preset. It opens a popup, which a radio
 * button must not do when the arrow keys reach it, so it is a button next to them.
 */
function CustomSwatch({ value, onValueChange }: ChoiceProps<string>) {
  const isSelected = !presets.some(({ hex }) => hex === value);
  return (
    <ColorPicker
      value={value}
      onValueChange={onValueChange}
      trigger={
        <button
          type="button"
          aria-label={isSelected ? `Custom colour, ${value}, selected` : "Custom colour"}
          title="Custom colour"
          className={swatchStyles.target}
        >
          {/* The ring stays around the chosen colour, which shows that it can be edited. */}
          <span
            className={cn(swatchStyles.face, "p-[0.1875rem]")}
            style={{ backgroundImage: rainbow }}
          >
            <span className="flex size-full rounded-full bg-background p-[0.125rem]">
              {isSelected ? (
                <span className="flex size-full items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <Check aria-hidden className="size-3" strokeWidth={3} />
                </span>
              ) : (
                <Plus
                  aria-hidden
                  className="m-auto size-3.5 text-muted-foreground group-hover:text-foreground"
                  strokeWidth={2.5}
                />
              )}
            </span>
          </span>
        </button>
      }
    />
  );
}
