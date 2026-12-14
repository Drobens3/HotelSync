"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Building2, Check, ChevronsUpDown, LogOut, Menu, Settings, Sparkles, UserRound, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Logo } from "@/components/brand/logo";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip } from "@/components/ui/tooltip";
import { useSession } from "@/lib/session";
import { CommandSearch } from "./command-search";
import { NotificationsMenu } from "./notifications-menu";
import { SidebarNav } from "./sidebar";
import { ThemeToggle } from "./theme-toggle";

function PropertySelector() {
  const { me, property, setPropertyId } = useSession();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex h-9 min-w-0 items-center gap-2 rounded-md border bg-card px-2.5 text-sm shadow-xs hover:bg-muted/50 cursor-pointer"
          aria-label="Select property"
          data-testid="property-selector"
        >
          <Building2 className="size-4 shrink-0 text-muted-foreground" />
          <span className="max-w-40 truncate font-medium">{property?.name ?? "No property"}</span>
          <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>{me.organization.name}</DropdownMenuLabel>
        {me.properties.map((p) => (
          <DropdownMenuItem key={p.id} onSelect={() => setPropertyId(p.id)}>
            <Building2 />
            <div className="min-w-0 flex-1">
              <p className="truncate">{p.name}</p>
              <p className="text-[11px] text-muted-foreground">
                {p.code} · {p.timezone}
              </p>
            </div>
            {p.id === property?.id && <Check className="text-primary!" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/app/properties">Manage properties</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function UserMenu() {
  const { me, signOut } = useSession();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="rounded-full cursor-pointer" aria-label="Account menu" data-testid="user-menu">
          <Avatar name={me.full_name} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <div className="px-2 py-2">
          <p className="truncate text-sm font-medium">{me.full_name}</p>
          <p className="truncate text-xs text-muted-foreground">{me.email}</p>
          <p className="mt-1 truncate text-[11px] text-muted-foreground">{me.roles.map((r) => r.name).join(", ")}</p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/app/settings">
            <UserRound /> Profile & security
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/app/subscription">
            <Settings /> Subscription
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => signOut()}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MobileNav() {
  const [open, setOpen] = useState(false);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger asChild>
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation">
          <Menu />
        </Button>
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-slate-950/50" />
        <DialogPrimitive.Content className="fixed inset-y-0 left-0 z-50 flex w-72 flex-col bg-sidebar shadow-xl focus:outline-none">
          <DialogPrimitive.Title className="sr-only">Navigation</DialogPrimitive.Title>
          <div className="flex h-14 items-center justify-between border-b px-4">
            <Logo />
            <DialogPrimitive.Close className="text-muted-foreground cursor-pointer" aria-label="Close navigation">
              <X className="size-4" />
            </DialogPrimitive.Close>
          </div>
          <SidebarNav onNavigate={() => setOpen(false)} />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function Topbar() {
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur sm:px-5">
      <MobileNav />
      <PropertySelector />
      <div className="mx-2 flex flex-1 justify-center">
        <CommandSearch />
      </div>
      <Tooltip content="AI assistant (Management Agent)">
        <Button variant="ghost" size="icon" asChild aria-label="Open AI assistant">
          <Link href="/app/command-center#assistant">
            <Sparkles />
          </Link>
        </Button>
      </Tooltip>
      <NotificationsMenu />
      <ThemeToggle />
      <UserMenu />
    </header>
  );
}
