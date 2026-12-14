"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Command } from "cmdk";
import { Building2, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { NAV } from "@/lib/navigation";
import { useSession } from "@/lib/session";

/** Global search (⌘K). Phase 1 searches pages and properties; guest and
 * reservation search is added with those modules in Phase 2. */
export function CommandSearch() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { me, setPropertyId } = useSession();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-9 w-full max-w-sm items-center gap-2 rounded-md border bg-card px-3 text-sm text-muted-foreground shadow-xs hover:bg-muted/50 cursor-pointer"
        aria-label="Search"
      >
        <Search className="size-4" />
        <span className="hidden sm:inline">Search pages and properties…</span>
        <kbd className="ml-auto hidden rounded border bg-muted px-1.5 font-mono text-[10px] sm:inline">⌘K</kbd>
      </button>
      <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-slate-950/40" />
          <DialogPrimitive.Content className="fixed left-1/2 top-[15%] z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-xl border bg-popover shadow-2xl">
            <DialogPrimitive.Title className="sr-only">Search</DialogPrimitive.Title>
            <Command className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground">
              <div className="flex items-center gap-2 border-b px-3">
                <Search className="size-4 text-muted-foreground" />
                <Command.Input
                  autoFocus
                  placeholder="Search pages and properties…"
                  className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                />
              </div>
              <Command.List className="max-h-80 overflow-y-auto p-1">
                <Command.Empty className="py-8 text-center text-sm text-muted-foreground">No results.</Command.Empty>
                {NAV.map((section) => (
                  <Command.Group key={section.title} heading={section.title}>
                    {section.items.map((item) => (
                      <Command.Item
                        key={item.href}
                        value={`${item.label} ${item.description}`}
                        onSelect={() => go(item.href)}
                        className="flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm data-[selected=true]:bg-muted"
                      >
                        <item.icon className="size-4 text-muted-foreground" />
                        {item.label}
                        {item.availability !== "live" && (
                          <span className="ml-auto text-[11px] text-muted-foreground">Phase {item.availability}</span>
                        )}
                      </Command.Item>
                    ))}
                  </Command.Group>
                ))}
                <Command.Group heading="Properties">
                  {me.properties.map((p) => (
                    <Command.Item
                      key={p.id}
                      value={`property ${p.name} ${p.code} ${p.city ?? ""}`}
                      onSelect={() => {
                        setPropertyId(p.id);
                        go("/app");
                      }}
                      className="flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm data-[selected=true]:bg-muted"
                    >
                      <Building2 className="size-4 text-muted-foreground" />
                      Switch to {p.name}
                    </Command.Item>
                  ))}
                </Command.Group>
              </Command.List>
            </Command>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
