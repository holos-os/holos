import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { cn } from "cn";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import { type KeyboardEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { matchesOption, type Option } from "@/lib/options";

import { controlStyles } from "./input";
import { popupItemStyles, popupStyles } from "./popup";

interface ComboboxProps {
  items: Option[];
  /** The value of the chosen item, or an empty string. */
  value: string;
  onValueChange: (value: string) => void;
  /** Shown when nothing is chosen. */
  placeholder: string;
  /** What the search field is for. */
  searchLabel: string;
  /** Shown when nothing matches the search. */
  emptyText: string;
}

/** One of many options, found by searching in a popup. Goes inside a Field. */
function Combobox({
  items,
  value,
  onValueChange,
  placeholder,
  searchLabel,
  emptyText,
}: ComboboxProps) {
  const [isOpen, setOpen] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const chosen = items.find((item) => item.value === value) ?? null;

  // Typing on the control searches. Moving the focus during the event makes the
  // browser put the character into the search field.
  const searchOnType = (event: KeyboardEvent & { preventBaseUIHandler: () => void }) => {
    const isCharacter = event.key.length === 1 && event.key !== " ";
    if (!isCharacter || event.ctrlKey || event.metaKey || event.altKey) return;
    // It would choose the first match without opening the popup.
    event.preventBaseUIHandler();
    flushSync(() => setOpen(true));
    search.current?.focus();
  };

  return (
    <ComboboxPrimitive.Root
      items={items}
      value={chosen}
      onValueChange={(item) => item && onValueChange(item.value)}
      open={isOpen}
      onOpenChange={setOpen}
      filter={matchesOption}
      autoHighlight
    >
      <ComboboxPrimitive.Trigger
        onKeyDown={searchOnType}
        className={cn(
          controlStyles,
          "flex cursor-pointer items-center gap-2 text-left select-none hover:bg-accent focus-visible:outline-offset-0",
        )}
      >
        {chosen ? (
          <OptionContent option={chosen} labelClassName="truncate" />
        ) : (
          <span className="truncate text-muted-foreground">{placeholder}</span>
        )}
        <ChevronsUpDown aria-hidden className="ml-auto size-4 shrink-0 text-muted-foreground" />
      </ComboboxPrimitive.Trigger>
      <ComboboxPrimitive.Portal>
        <ComboboxPrimitive.Positioner
          sideOffset={4}
          collisionPadding={8}
          className="z-50 outline-none"
        >
          <ComboboxPrimitive.Popup
            aria-label={searchLabel}
            className={cn(
              popupStyles,
              "flex max-h-[min(23rem,var(--available-height))] w-(--anchor-width) max-w-(--available-width) flex-col",
            )}
          >
            <div className="flex shrink-0 items-center gap-2 border-b px-3">
              <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <ComboboxPrimitive.Input
                ref={search}
                placeholder={searchLabel}
                aria-label={searchLabel}
                // The label of the field names the control, and would name this as well.
                aria-labelledby={undefined}
                className="h-control min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground pointer-coarse:text-base"
              />
            </div>
            <ComboboxPrimitive.Empty>
              <p className="px-3 py-2.5 text-sm text-muted-foreground">{emptyText}</p>
            </ComboboxPrimitive.Empty>
            <ComboboxPrimitive.List className="min-h-0 scroll-py-1 overflow-y-auto overscroll-contain p-1 outline-none data-empty:p-0">
              {(item: Option) => (
                <ComboboxPrimitive.Item key={item.value} value={item} className={popupItemStyles}>
                  <OptionContent option={item} labelClassName="min-w-0" />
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

function OptionContent({ option, labelClassName }: { option: Option; labelClassName: string }) {
  const { lead, image, label, detail } = option;
  return (
    <>
      {lead && (
        <span className="min-w-16 shrink-0 text-xs text-muted-foreground tabular-nums">
          {lead}
        </span>
      )}
      {image && (
        <img
          src={image}
          alt=""
          loading="lazy"
          // The edge shows where a white or a black flag ends.
          className="h-3.5 w-5.25 shrink-0 rounded-[0.125rem] outline -outline-offset-1 outline-foreground/20"
        />
      )}
      <span className={labelClassName}>{label}</span>
      {detail && (
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{detail}</span>
      )}
    </>
  );
}

export { Combobox };
