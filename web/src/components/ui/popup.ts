/**
 * What every menu and list that opens from a control looks like. It grows out of
 * the control, except when opened with the keyboard, which data-instant marks.
 */
export const popupStyles =
  "origin-(--transform-origin) rounded-lg border bg-popover text-popover-foreground shadow-md outline-none transition-[scale,opacity] duration-120 ease-out data-ending-style:opacity-0 data-instant:transition-none data-starting-style:scale-[0.98] data-starting-style:opacity-0";

/** A row in one. */
export const popupItemStyles =
  "flex min-h-control w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-sm outline-none select-none data-highlighted:bg-accent data-disabled:cursor-default data-disabled:opacity-60 [&_svg]:size-4 [&_svg]:shrink-0";
