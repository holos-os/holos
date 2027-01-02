import { Select as SelectPrimitive } from "@base-ui/react/select";
import { cn } from "cn";
import { Check, ChevronsUpDown } from "lucide-react";

import { controlStyles } from "./input";
import { popupItemStyles, popupStyles } from "./popup";

interface SelectProps<Value> {
  items: { value: Value; label: string }[];
  value: Value;
  onValueChange: (value: Value) => void;
}

/** One of a few options. For many, use Combobox. Goes inside a Field. */
function Select<Value>({ items, value, onValueChange }: SelectProps<Value>) {
  return (
    <SelectPrimitive.Root
      items={items}
      value={value}
      onValueChange={(next) => next !== null && onValueChange(next)}
    >
      <SelectPrimitive.Trigger
        className={cn(
          controlStyles,
          "flex cursor-pointer items-center justify-between gap-2 text-left select-none hover:bg-accent focus-visible:outline-offset-0",
        )}
      >
        <SelectPrimitive.Value className="truncate" />
        <SelectPrimitive.Icon className="text-muted-foreground">
          <ChevronsUpDown aria-hidden className="size-4" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Positioner
          alignItemWithTrigger={false}
          sideOffset={4}
          collisionPadding={8}
          className="z-50 outline-none"
        >
          <SelectPrimitive.Popup
            className={cn(
              popupStyles,
              "max-h-(--available-height) min-w-(--anchor-width) overflow-y-auto p-1",
            )}
          >
            <SelectPrimitive.List>
              {items.map((item) => (
                <SelectPrimitive.Item
                  key={String(item.value)}
                  value={item.value}
                  className={popupItemStyles}
                >
                  <SelectPrimitive.ItemText>{item.label}</SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator className="ml-auto text-primary-text">
                    <Check aria-hidden />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.List>
          </SelectPrimitive.Popup>
        </SelectPrimitive.Positioner>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

export { Select };
