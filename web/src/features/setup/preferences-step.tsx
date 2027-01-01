import { useMutation } from "@connectrpc/connect-query";
import { useMutation as useTask } from "@tanstack/react-query";
import { Moon, Sun } from "lucide-react";
import { useState } from "react";

import { Combobox } from "@/components/ui/combobox";
import {
  Field,
  FieldError,
  FieldHint,
  FieldLabel,
  Fieldset,
  FieldsetLegend,
} from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import {
  DateFormat,
  type Preferences,
  PreferencesService,
  Theme,
  TimeFormat,
  WeekStart,
} from "@/gen/holos/preferences/v1/preferences_pb";
import { SetupStep } from "@/gen/holos/setup/v1/setup_pb";
import { usePreferences, useUpdatePreferences } from "@/lib/app-state";
import { useAppearancePreview } from "@/lib/appearance";
import { browserDefaults } from "@/lib/browser-defaults";
import { formatDate } from "@/lib/datetime";
import { countryOptions, timeZoneOptions } from "@/lib/regions";

import { StepLayout } from "./step-layout";
import { useCompleteStep } from "./use-complete-step";

type Values = Pick<
  Preferences,
  "theme" | "country" | "timeZone" | "dateFormat" | "timeFormat" | "weekStart"
>;

// A day above 12 shows which number is the day.
const dateFormats = [
  DateFormat.DMY_SLASH,
  DateFormat.MDY_SLASH,
  DateFormat.YMD_DASH,
  DateFormat.DMY_DOT,
  DateFormat.DMY_TEXT,
].map((value) => ({ value, label: formatDate("2027-12-31", { dateFormat: value }) }));

const weekStarts = [
  { value: WeekStart.MONDAY, label: "Monday" },
  { value: WeekStart.SATURDAY, label: "Saturday" },
  { value: WeekStart.SUNDAY, label: "Sunday" },
];

const timeFormats = [
  { value: TimeFormat.TIME_FORMAT_24_HOUR, label: "14:30" },
  { value: TimeFormat.TIME_FORMAT_12_HOUR, label: "2:30 pm" },
];

const themes = [
  {
    value: Theme.LIGHT,
    label: (
      <>
        <Sun aria-hidden /> Light
      </>
    ),
  },
  {
    value: Theme.DARK,
    label: (
      <>
        <Moon aria-hidden /> Dark
      </>
    ),
  },
];

export function PreferencesStep({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const saved = usePreferences();
  const showPreferences = useUpdatePreferences();
  const completeStep = useCompleteStep();

  const [values, setValues] = useState<Values>(() => initialValues(saved));
  const [isSubmitted, setSubmitted] = useState(false);
  const set = (change: Partial<Values>) => setValues((current) => ({ ...current, ...change }));
  useAppearancePreview({ theme: values.theme });

  const [countries] = useState(countryOptions);
  const [timeZones] = useState(() => timeZoneOptions(new Date(), values.timeZone));

  const { mutateAsync: updatePreferences } = useMutation(
    PreferencesService.method.updatePreferences,
  );
  const save = useTask({
    mutationFn: async () => {
      const { preferences } = await updatePreferences(values);
      if (preferences) await showPreferences(preferences);
      await completeStep(SetupStep.PREFERENCES);
    },
    onSuccess: onDone,
  });

  const countryMissing = isSubmitted && !values.country;
  return (
    <StepLayout
      step="Preferences"
      title="Set your preferences"
      description={
        saved.country
          ? "They apply to you on every device."
          : "These are suggestions from your browser. They apply to you on every device."
      }
      error={save.error}
      submitLabel="Continue"
      pending={save.isPending}
      onBack={onBack}
      onSubmit={() => {
        setSubmitted(true);
        if (values.country) save.mutate();
      }}
    >
      <Field invalid={countryMissing}>
        <FieldLabel>Country</FieldLabel>
        <Combobox
          items={countries}
          value={values.country}
          onValueChange={(country) => set({ country })}
          placeholder="Search countries"
          emptyText="No country matches."
        />
        <FieldError>{countryMissing && "Choose your country."}</FieldError>
        <FieldHint>Used as the default country code for phone numbers.</FieldHint>
      </Field>
      <Field>
        <FieldLabel>Time zone</FieldLabel>
        <Combobox
          items={timeZones}
          value={values.timeZone}
          onValueChange={(timeZone) => set({ timeZone })}
          placeholder="Search cities"
          emptyText="No time zone matches. Try the nearest large city."
        />
      </Field>
      <div className="grid grid-cols-2 gap-x-3 gap-y-5">
        <Field>
          <FieldLabel>Date format</FieldLabel>
          <Select
            items={dateFormats}
            value={values.dateFormat}
            onValueChange={(dateFormat) => set({ dateFormat })}
          />
        </Field>
        <Field>
          <FieldLabel>Week starts on</FieldLabel>
          <Select
            items={weekStarts}
            value={values.weekStart}
            onValueChange={(weekStart) => set({ weekStart })}
          />
        </Field>
      </div>
      <Fieldset>
        <FieldsetLegend>Time format</FieldsetLegend>
        <Segmented
          items={timeFormats}
          value={values.timeFormat}
          onValueChange={(timeFormat) => set({ timeFormat })}
        />
      </Fieldset>
      <Fieldset>
        <FieldsetLegend>Theme</FieldsetLegend>
        <Segmented items={themes} value={values.theme} onValueChange={(theme) => set({ theme })} />
      </Fieldset>
    </StepLayout>
  );
}

/** What was saved before, or the browser's suggestions the first time. */
function initialValues(saved: Preferences): Values {
  const { theme, country, timeZone, dateFormat, timeFormat } = saved;
  const weekStart = saved.weekStart || WeekStart.MONDAY;
  // The country is empty until this step has been saved.
  if (!country) return { ...browserDefaults(), weekStart };
  return { theme, country, timeZone, dateFormat, timeFormat, weekStart };
}
