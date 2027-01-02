import { Field as FieldPrimitive } from "@base-ui/react/field";
import { Fieldset as FieldsetPrimitive } from "@base-ui/react/fieldset";
import { cn } from "cn";

/** A control with its label, hint and error, which it connects for screen readers. */
function Field({ className, ...props }: FieldPrimitive.Root.Props) {
  return (
    <FieldPrimitive.Root className={cn("flex min-w-0 flex-col gap-1.5", className)} {...props} />
  );
}

const labelStyles = "text-sm font-medium";

function FieldLabel({ className, ...props }: FieldPrimitive.Label.Props) {
  return <FieldPrimitive.Label className={cn(labelStyles, "w-fit", className)} {...props} />;
}

function FieldHint({ className, ...props }: FieldPrimitive.Description.Props) {
  return (
    <FieldPrimitive.Description
      className={cn("text-xs text-pretty text-muted-foreground", className)}
      {...props}
    />
  );
}

/** Shown whenever it has content. Set invalid on the Field as well. */
function FieldError({ className, children, ...props }: FieldPrimitive.Error.Props) {
  return (
    <FieldPrimitive.Error
      match={Boolean(children)}
      role="alert"
      className={cn("text-xs text-pretty text-destructive", className)}
      {...props}
    >
      {children}
    </FieldPrimitive.Error>
  );
}

/** A label for a group of controls, such as radio buttons. */
function Fieldset({ className, ...props }: FieldsetPrimitive.Root.Props) {
  return (
    <FieldsetPrimitive.Root className={cn("flex min-w-0 flex-col gap-1.5", className)} {...props} />
  );
}

function FieldsetLegend({ className, ...props }: FieldsetPrimitive.Legend.Props) {
  return <FieldsetPrimitive.Legend className={cn(labelStyles, className)} {...props} />;
}

export { Field, FieldError, FieldHint, FieldLabel, Fieldset, FieldsetLegend };
