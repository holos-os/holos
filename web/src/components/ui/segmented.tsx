import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { cn } from "cn";

interface SegmentedProps<Value> {
  items: { value: Value; label: React.ReactNode }[];
  value: Value;
  onValueChange: (value: Value) => void;
}

/** Radio buttons as a row, for two or three short options. Goes inside a Fieldset. */
function Segmented<Value>({ items, value, onValueChange }: SegmentedProps<Value>) {
  const selected = items.findIndex((item) => item.value === value);
  return (
    <RadioGroupPrimitive
      value={value}
      onValueChange={(next) => onValueChange(next as Value)}
      className="group relative grid h-control auto-cols-fr grid-flow-col rounded-lg bg-accent"
    >
      {/* Slides to the option that is clicked, and jumps with the keyboard. */}
      <span
        aria-hidden
        className="absolute inset-y-0.5 left-0.5 rounded-md border border-thumb-border bg-thumb shadow-sm transition-[translate] duration-180 ease-out group-has-focus-visible:transition-none"
        style={{
          width: `calc((100% - 0.25rem) / ${items.length})`,
          translate: `${selected * 100}%`,
        }}
      />
      {items.map((item) => (
        <RadioPrimitive.Root
          key={String(item.value)}
          value={item.value}
          className={cn(
            "relative flex cursor-pointer items-center justify-center gap-2 rounded-lg px-3 text-sm text-muted-foreground select-none",
            "hover:text-foreground focus-visible:outline-offset-0",
            "data-checked:font-medium data-checked:text-foreground",
          )}
        >
          {item.label}
        </RadioPrimitive.Root>
      ))}
    </RadioGroupPrimitive>
  );
}

export { Segmented };
