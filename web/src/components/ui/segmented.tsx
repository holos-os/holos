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
  return (
    <RadioGroupPrimitive
      value={value}
      onValueChange={(next) => onValueChange(next as Value)}
      className="grid h-control auto-cols-fr grid-flow-col rounded-md border border-input bg-background"
    >
      {items.map((item) => (
        <RadioPrimitive.Root
          key={String(item.value)}
          value={item.value}
          className={cn(
            "-m-px flex cursor-pointer items-center justify-center gap-2 rounded-md border border-transparent px-3 text-sm text-muted-foreground select-none",
            "hover:text-foreground focus-visible:outline-offset-0",
            "data-checked:border-primary data-checked:bg-primary-soft data-checked:font-medium data-checked:text-primary-text",
            "[&_svg]:size-4 [&_svg]:shrink-0",
          )}
        >
          {item.label}
        </RadioPrimitive.Root>
      ))}
    </RadioGroupPrimitive>
  );
}

export { Segmented };
