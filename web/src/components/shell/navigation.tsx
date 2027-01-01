import { Link } from "@tanstack/react-router";
import { LayoutDashboard, type LucideIcon } from "lucide-react";

import { Logo } from "@/components/logo";
import { UserMenu } from "@/components/shell/user-menu";
import type { Viewer } from "@/gen/holos/app/v1/app_pb";
import { type Module, modules } from "@/lib/modules";
import { cn } from "@/lib/utils";

/**
 * One list with three layouts: a bar below the page on phones, a narrow rail on
 * tablets and a sidebar on larger screens.
 */
export function Navigation({ viewer, isAdmin }: { viewer: Viewer; isAdmin: boolean }) {
  return (
    <header
      className={cn(
        "z-40 flex border-border bg-canvas",
        "fixed inset-x-0 bottom-0 border-t pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]",
        "md:sticky md:inset-auto md:top-0 md:h-dvh md:w-22 md:shrink-0 md:flex-col md:overflow-y-auto md:border-t-0 md:border-r md:py-3 md:pr-0",
        "lg:w-58",
      )}
    >
      <Link
        to="/"
        aria-label="Holos, go to the dashboard"
        className="mx-2 hidden h-control shrink-0 items-center justify-center gap-2 rounded-md text-base font-semibold focus-visible:-outline-offset-2 md:flex lg:mx-3 lg:justify-start lg:px-2"
      >
        <Logo className="size-6 text-primary-text lg:size-5" />
        <span className="hidden lg:inline">Holos</span>
      </Link>

      <nav aria-label="Main" className="contents md:mt-3 md:flex md:flex-1 md:flex-col">
        <ul className="contents md:flex md:flex-1 md:flex-col md:gap-1 md:px-2 lg:gap-0.5 lg:px-3">
          <NavItem to="/" label="Dashboard" icon={LayoutDashboard} />
          <NavItem {...modules.people} />
          <NavItem {...modules.calendar} />
          {/* On phones, these two are in the user menu. */}
          <NavItem {...modules.settings} className="hidden md:mt-auto md:block" />
          {isAdmin && <NavItem {...modules.admin} className="hidden md:block" />}
        </ul>
      </nav>

      <div className="flex flex-1 md:mt-2 md:flex-none md:border-t md:px-2 md:pt-2 lg:px-3">
        <UserMenu viewer={viewer} isAdmin={isAdmin} />
      </div>
    </header>
  );
}

/** What entries of the navigation look like, including the one for the user menu. */
export const navItemStyles = cn(
  "flex cursor-pointer items-center text-muted-foreground select-none focus-visible:-outline-offset-2 [&_svg]:shrink-0",
  // The bar and the rail: an icon above its label.
  "min-h-14 w-full flex-col justify-center gap-1 rounded-md text-xs [&_svg]:size-5",
  // A phone on its side: the whole rail has to fit.
  "md:[@media(height<30rem)]:min-h-11 md:[@media(height<30rem)]:gap-0",
  // The sidebar: a row.
  "lg:min-h-control lg:flex-row lg:justify-start lg:gap-2.5 lg:px-2 lg:text-sm lg:[&_svg]:size-4",
  "hover:text-foreground md:hover:bg-accent",
);

interface NavItemProps extends Pick<Module, "label"> {
  to: Module["to"];
  icon: LucideIcon;
  className?: string;
}

function NavItem({ to, label, icon: Icon, className }: NavItemProps) {
  return (
    <li className={cn("flex-1 md:flex-none", className)}>
      <Link
        to={to}
        activeOptions={{ exact: to === "/" }}
        className={cn(
          navItemStyles,
          "aria-[current=page]:font-medium aria-[current=page]:text-primary-text md:aria-[current=page]:bg-primary-soft",
        )}
      >
        <Icon aria-hidden />
        {label}
      </Link>
    </li>
  );
}
