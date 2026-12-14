import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-5">
        <Link href="/" aria-label="HotelSync home">
          <Logo />
        </Link>
        <nav className="hidden items-center gap-5 text-sm text-muted-foreground md:flex" aria-label="Marketing">
          <Link href="/#product" className="hover:text-foreground">Product</Link>
          <Link href="/#agents" className="hover:text-foreground">AI agents</Link>
          <Link href="/#how" className="hover:text-foreground">How it works</Link>
          <Link href="/#pricing" className="hover:text-foreground">Pricing</Link>
          <Link href="/#faq" className="hover:text-foreground">FAQ</Link>
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle />
          <Button variant="ghost" size="sm" asChild>
            <Link href="/sign-in">Sign in</Link>
          </Button>
          <Button size="sm" asChild>
            <Link href="/sign-up">Get Started</Link>
          </Button>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Logo />
          <p className="mt-2 max-w-xs text-sm text-muted-foreground">One Platform. Multiple AI Agents. Seamless Hospitality.</p>
        </div>
        <div className="grid grid-cols-2 gap-8 text-sm sm:grid-cols-3">
          <div className="space-y-2">
            <p className="font-medium">Product</p>
            <Link href="/#agents" className="block text-muted-foreground hover:text-foreground">AI agents</Link>
            <Link href="/#pricing" className="block text-muted-foreground hover:text-foreground">Pricing</Link>
            <Link href="/#demo" className="block text-muted-foreground hover:text-foreground">Request a demo</Link>
          </div>
          <div className="space-y-2">
            <p className="font-medium">Company</p>
            <Link href="/#contact" className="block text-muted-foreground hover:text-foreground">Contact</Link>
            <Link href="/sign-in" className="block text-muted-foreground hover:text-foreground">Sign in</Link>
          </div>
          <div className="space-y-2">
            <p className="font-medium">Legal</p>
            <Link href="/privacy" className="block text-muted-foreground hover:text-foreground">Privacy policy</Link>
            <Link href="/terms" className="block text-muted-foreground hover:text-foreground">Terms of service</Link>
          </div>
        </div>
      </div>
      <div className="border-t py-4 text-center text-xs text-muted-foreground">© {new Date().getFullYear()} HotelSync. All rights reserved.</div>
    </footer>
  );
}
