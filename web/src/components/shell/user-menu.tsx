import { Link, useMatchRoute } from "@tanstack/react-router";
import { LogOut, Moon, Sun } from "lucide-react";

import { navItemStyles } from "@/components/shell/navigation";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuLinkItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { User, Viewer } from "@/gen/holos/app/v1/app_pb";
import { Theme } from "@/gen/holos/preferences/v1/preferences_pb";
import { modules } from "@/lib/modules";
import { useSetTheme } from "@/lib/use-appearance";
import { useSignOut } from "@/lib/use-sign-out";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

export function UserMenu({ viewer, isAdmin }: { viewer: Viewer; isAdmin: boolean }) {
  const isPhone = useMediaQuery("(width < 48rem)");
  const { theme, setTheme } = useSetTheme();
  const signOut = useSignOut();
  const { name, detail } = describeUser(viewer.user);
  const matchRoute = useMatchRoute();
  // The sidebar and the rail have room for Admin.
  const links = [modules.settings, ...(isAdmin && isPhone ? [modules.admin] : [])];
  const isCurrent = links.some(({ to }) => matchRoute({ to, fuzzy: true }));

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-current={isCurrent || undefined}
        className={cn(
          navItemStyles,
          "lg:not-aria-[current]:text-foreground",
          "data-popup-open:text-foreground md:data-popup-open:bg-accent",
        )}
      >
        <span
          aria-hidden
          className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-[0.625rem] font-semibold text-primary-foreground lg:-mx-0.5"
        >
          {name.slice(0, 1).toUpperCase()}
        </span>
        <span className="sr-only">Account menu</span>
        <span aria-hidden className="lg:hidden">
          Account
        </span>
        <span className="min-w-0 truncate max-lg:sr-only">{name}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align={isPhone ? "end" : "start"}>
        <div className="px-2 py-1.5">
          <p className="truncate font-medium">{name}</p>
          {detail && <p className="truncate text-xs text-muted-foreground">{detail}</p>}
        </div>
        <DropdownMenuSeparator />
        {links.map(({ to, label, icon: Icon }) => (
          <DropdownMenuLinkItem key={to} render={<Link to={to} />}>
            <Icon aria-hidden className="text-muted-foreground" />
            {label}
          </DropdownMenuLinkItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Theme</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
            <DropdownMenuRadioItem value={Theme.LIGHT}>
              <Sun aria-hidden className="text-muted-foreground" />
              Light
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value={Theme.DARK}>
              <Moon aria-hidden className="text-muted-foreground" />
              Dark
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={signOut}>
          <LogOut aria-hidden className="text-muted-foreground" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The identity provider may share a name, an email address, both or neither. */
export function describeUser(user: User | undefined): { name: string; detail?: string } {
  const name = user?.name.trim();
  const email = user?.email.trim();
  if (name) return { name, detail: email || undefined };
  return { name: email || "Your account" };
}
