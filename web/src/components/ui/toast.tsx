import { Toast as ToastPrimitive } from "@base-ui/react/toast";
import { CircleAlert, X } from "lucide-react";

/** Reports the result of an action that has no place of its own on the page. */
export const toast = ToastPrimitive.createToastManager();

export function Toaster() {
  return (
    <ToastPrimitive.Provider toastManager={toast} limit={3} timeout={8000}>
      <ToastPrimitive.Portal>
        <ToastPrimitive.Viewport className="fixed right-4 bottom-[calc(var(--nav-inset)+1rem)] left-4 z-50 flex flex-col gap-2 outline-none sm:left-auto sm:w-96">
          <ToastList />
        </ToastPrimitive.Viewport>
      </ToastPrimitive.Portal>
    </ToastPrimitive.Provider>
  );
}

function ToastList() {
  const { toasts } = ToastPrimitive.useToastManager();
  return toasts.map((item) => (
    <ToastPrimitive.Root
      key={item.id}
      toast={item}
      className="rounded-lg border bg-popover text-popover-foreground shadow-lg transition-[translate,opacity] duration-200 ease-out data-ending-style:opacity-0 data-limited:hidden data-starting-style:translate-y-2 data-starting-style:opacity-0"
    >
      <ToastPrimitive.Content className="flex items-start gap-2.5 py-3 pr-2 pl-3">
        <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
        <div className="min-w-0 flex-1">
          <ToastPrimitive.Title className="text-sm font-medium" />
          <ToastPrimitive.Description className="text-sm text-muted-foreground" />
        </div>
        <ToastPrimitive.Close
          aria-label="Dismiss"
          className="-my-1.5 flex size-control shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent"
        >
          <X aria-hidden className="size-4" />
        </ToastPrimitive.Close>
      </ToastPrimitive.Content>
    </ToastPrimitive.Root>
  ));
}
