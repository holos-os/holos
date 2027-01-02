import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "cn";

// Text is 16px on touch screens, because iOS zooms in on anything smaller.
const controlStyles =
  "h-control w-full min-w-0 rounded-md border border-input bg-background px-2.5 text-sm pointer-coarse:text-base placeholder:text-muted-foreground aria-invalid:border-destructive data-disabled:opacity-60";

function Input({ className, ...props }: InputPrimitive.Props) {
  return (
    <InputPrimitive
      data-slot="input"
      className={cn(controlStyles, "focus-visible:outline-offset-0", className)}
      {...props}
    />
  );
}

export { controlStyles, Input };
