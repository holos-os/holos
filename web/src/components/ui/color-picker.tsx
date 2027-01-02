import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { cn } from "cn";
import { type KeyboardEvent, type PointerEvent, type ReactElement, useRef, useState } from "react";

import { normalizeHex } from "@/lib/accent";
import { type Hsv, hexToHsv, hsvToHex } from "@/lib/hsv";

import { Field, FieldError } from "./field";
import { Input } from "./input";
import { popupStyles } from "./popup";

interface ColorFieldsProps {
  /** As #rrggbb. */
  value: string;
  /** Called for every colour on the way to the final one, such as during a drag. */
  onValueChange: (value: string) => void;
}

interface ColorPickerProps extends ColorFieldsProps {
  /** The button that opens the picker. */
  trigger: ReactElement;
}

/** Any colour, chosen by eye or by its code in a popup. */
function ColorPicker({ trigger, ...props }: ColorPickerProps) {
  const actions = useRef<PopoverPrimitive.Root.Actions>(null);
  return (
    <PopoverPrimitive.Root actionsRef={actions}>
      <PopoverPrimitive.Trigger render={trigger} />
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Positioner
          sideOffset={6}
          collisionPadding={8}
          className="z-50 outline-none"
        >
          <PopoverPrimitive.Popup
            aria-label="Choose a colour"
            className={cn(
              popupStyles,
              "flex max-h-(--available-height) w-60 flex-col gap-2 overflow-y-auto p-3",
            )}
          >
            <ColorFields {...props} onDone={() => actions.current?.close()} />
          </PopoverPrimitive.Popup>
        </PopoverPrimitive.Positioner>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

function ColorFields({
  value,
  onValueChange,
  onDone,
}: ColorFieldsProps & { onDone: () => void }) {
  // Remembers what the value cannot hold: the hue of a grey, and the exact
  // position of a thumb between two values.
  const [chosen, setChosen] = useState(() => hexToHsv(value));
  const hsv = hsvToHex(chosen) === value ? chosen : hexToHsv(value, chosen);
  const choose = (next: Hsv) => {
    setChosen(next);
    onValueChange(hsvToHex(next));
  };
  return (
    <>
      <SaturationAndBrightness hsv={hsv} onChange={choose} />
      <Hue hsv={hsv} onChange={choose} />
      <HexField
        value={value}
        onValueChange={(hex) => choose(hexToHsv(hex, hsv))}
        onDone={onDone}
      />
    </>
  );
}

interface HsvProps {
  hsv: Hsv;
  onChange: (hsv: Hsv) => void;
}

const pureHue = (h: number) => hsvToHex({ h, s: 1, v: 1 });

/** Two rings, so that a thumb stands out from any colour. */
const thumbStyles =
  "size-4 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.55)] forced-color-adjust-none";

/** The ring is around the whole track, because it could not be seen against every colour in it. */
const trackStyles =
  "inset-ring inset-ring-foreground/15 outline-offset-2 outline-ring forced-color-adjust-none has-focus-visible:outline-2";

const clamp = (number: number, max: number) => Math.min(max, Math.max(0, number));

/** The axis and the percentage points that a key moves by. Shift makes that ten times as much. */
const moves: Record<string, ["s" | "v", number] | undefined> = {
  ArrowLeft: ["s", -1],
  ArrowRight: ["s", 1],
  ArrowDown: ["v", -1],
  ArrowUp: ["v", 1],
  Home: ["s", -100],
  End: ["s", 100],
  PageDown: ["v", -10],
  PageUp: ["v", 10],
};

/**
 * One area for the eye and the pointer, and a slider for each axis for screen
 * readers. They share one tab stop: the arrow keys move between them, so that
 * what changed is read out.
 */
function SaturationAndBrightness({ hsv, onChange }: HsvProps) {
  const [axis, setAxis] = useState<"s" | "v">("s");
  const inputs = { s: useRef<HTMLInputElement>(null), v: useRef<HTMLInputElement>(null) };

  const pick = (event: PointerEvent<HTMLElement>) => {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    onChange({
      h: hsv.h,
      s: clamp((event.clientX - left) / width, 1),
      v: 1 - clamp((event.clientY - top) / height, 1),
    });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const move = moves[event.key];
    if (!move || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const [target, amount] = move;
    const percent = Math.round(hsv[target] * 100) + amount * (event.shiftKey ? 10 : 1);
    onChange({ ...hsv, [target]: clamp(percent, 100) / 100 });
    inputs[target].current?.focus();
  };

  return (
    <div
      className={cn(trackStyles, "relative h-36 shrink-0 touch-none rounded-md select-none")}
      style={{
        backgroundImage: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${pureHue(hsv.h)})`,
      }}
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        pick(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) pick(event);
      }}
      // Otherwise the press would move the focus to the popup.
      onMouseDown={(event) => {
        event.preventDefault();
        inputs[axis].current?.focus();
      }}
    >
      {(["s", "v"] as const).map((name) => (
        <input
          key={name}
          ref={inputs[name]}
          type="range"
          aria-label={name === "s" ? "Saturation" : "Brightness"}
          aria-orientation={name === "s" ? "horizontal" : "vertical"}
          aria-valuetext={`${Math.round(hsv[name] * 100)}%`}
          tabIndex={name === axis ? 0 : -1}
          value={Math.round(hsv[name] * 100)}
          onChange={(event) => onChange({ ...hsv, [name]: event.currentTarget.valueAsNumber / 100 })}
          onFocus={() => setAxis(name)}
          onKeyDown={onKeyDown}
          className="pointer-events-none absolute inset-0 size-full opacity-0"
        />
      ))}
      <span
        aria-hidden
        className={cn(thumbStyles, "absolute -translate-x-1/2 translate-y-1/2")}
        style={{
          left: `${hsv.s * 100}%`,
          bottom: `${hsv.v * 100}%`,
          backgroundColor: hsvToHex(hsv),
        }}
      />
    </div>
  );
}

const hues = [0, 60, 120, 180, 240, 300, 360].map(pureHue);
// The ends of the track are as far outside the scale as half a thumb.
const spectrum = `linear-gradient(to right, ${hues[0]} 0.5rem, ${hues.slice(1, -1).join(", ")}, ${hues[0]} calc(100% - 0.5rem))`;

function Hue({ hsv, onChange }: HsvProps) {
  return (
    <SliderPrimitive.Root
      min={0}
      max={360}
      value={hsv.h}
      onValueChange={(h) => onChange({ ...hsv, h })}
      className="shrink-0"
    >
      <SliderPrimitive.Control className="flex h-control cursor-pointer touch-none items-center px-2 select-none">
        <div
          className={cn(trackStyles, "-mx-2 flex-1 rounded-full px-2")}
          style={{ backgroundImage: spectrum }}
        >
          <SliderPrimitive.Track className="h-3">
            <SliderPrimitive.Thumb
              aria-label="Hue"
              getAriaValueText={(_, h) => `${Math.round(h)}°`}
              className={thumbStyles}
              style={{ backgroundColor: pureHue(hsv.h) }}
            />
          </SliderPrimitive.Track>
        </div>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

function HexField({ value, onValueChange, onDone }: ColorFieldsProps & { onDone: () => void }) {
  // What is being typed, which is not a colour until it is complete.
  const [draft, setDraft] = useState<string>();
  const isInvalid = draft !== undefined && !normalizeHex(draft);
  return (
    <Field invalid={isInvalid}>
      <Input
        aria-label="Hex colour"
        value={draft ?? value}
        onValueChange={(text) => {
          setDraft(text);
          const hex = normalizeHex(text);
          if (hex) onValueChange(hex);
        }}
        onBlur={() => setDraft(undefined)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          onDone();
        }}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        className="tabular-nums"
      />
      {/* Not an alert, which would interrupt everybody who is still typing. */}
      <FieldError role="status">{isInvalid && "Enter a colour such as #7c3aed."}</FieldError>
    </Field>
  );
}

export { ColorPicker };
