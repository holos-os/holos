import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { cn } from "cn";
import { Check, ChevronsUpDown } from "lucide-react";

import { matchesOption, type Option } from "@/lib/options";

import { controlStyles } from "./input";
import { popupItemStyles, popupStyles } from "./popup";

interface ComboboxProps {
  items: Option[];
  /** The value of the chosen item, or an empty string. */
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  /** Shown when nothing matches the search. */
  emptyText: string;
}

/** One of many options, found by typing. Goes inside a Field. */
function Combobox({ items, value, onValueChange, placeholder, emptyText }: ComboboxProps) {
  return (
    <ComboboxPrimitive.Root
      items={items}
      value={items.find((item) => item.value === value) ?? null}
      onValueChange={(item) => item && onValueChange(item.value)}
      filter={matchesOption}
      autoHighlight
    >
      <ComboboxPrimitive.InputGroup className="relative">
        <ComboboxPrimitive.Input
          placeholder={placeholder}
          // Typing replaces the current choice rather than adding to its name.
          onFocus={(event) => event.currentTarget.select()}
          className={cn(
            controlStyles,
            "pr-9 pointer-coarse:pr-control focus-visible:outline-offset-0",
          )}
        />
        <ComboboxPrimitive.Trigger
          aria-label="Show all"
          // The label of the field names the input, and would name this as well.
          aria-labelledby={undefined}
          className="absolute inset-y-0 right-0 flex w-9 items-center justify-end rounded-md pr-2.5 pointer-coarse:w-control text-muted-foreground"
        >
          <ChevronsUpDown aria-hidden className="size-4" />
        </ComboboxPrimitive.Trigger>
      </ComboboxPrimitive.InputGroup>
      <ComboboxPrimitive.Portal>
        <ComboboxPrimitive.Positioner
          sideOffset={4}
          collisionPadding={8}
          className="z-50 outline-none"
        >
          <ComboboxPrimitive.Popup
            className={cn(popupStyles, "w-(--anchor-width) max-w-(--available-width)")}
          >
            <ComboboxPrimitive.Empty>
              <p className="px-3 py-2.5 text-sm text-muted-foreground">{emptyText}</p>
            </ComboboxPrimitive.Empty>
            <ComboboxPrimitive.List className="max-h-[min(20rem,var(--available-height))] scroll-py-1 overflow-y-auto overscroll-contain p-1 outline-none data-empty:p-0">
              {(item: Option) => (
                <ComboboxPrimitive.Item key={item.value} value={item} className={popupItemStyles}>
                  <span className="min-w-0">{item.label}</span>
                  {item.detail && (
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {item.detail}
                    </span>
                  )}
                  <ComboboxPrimitive.ItemIndicator className="ml-auto text-primary-text">
                    <Check aria-hidden />
                  </ComboboxPrimitive.ItemIndicator>
                </ComboboxPrimitive.Item>
              )}
            </ComboboxPrimitive.List>
          </ComboboxPrimitive.Popup>
        </ComboboxPrimitive.Positioner>
      </ComboboxPrimitive.Portal>
    </ComboboxPrimitive.Root>
  );
}

export { Combobox };
