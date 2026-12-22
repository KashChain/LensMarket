"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  Aperture,
  Bell,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Search,
  Shield,
  ShoppingBag,
  Store,
  X,
} from "lucide-react";
import { logoutAction } from "@/app/actions/auth";
import type { SessionUser } from "@/lib/types";
import { cn, initials } from "@/lib/utils";
import { useCart } from "./cart-context";

interface NavLink {
  href: string;
  label: string;
}

const PUBLIC_LINKS: NavLink[] = [
  { href: "/marketplace", label: "Marketplace" },
  { href: "/verify", label: "Verify receipt" },
  { href: "/about", label: "How it works" },
  { href: "/contact", label: "Contact" },
];

export function Header({ user, unreadCount = 0 }: { user: SessionUser | null; unreadCount?: number }) {
  const pathname = usePathname();
  const router = useRouter();
  const { count, hydrated } = useCart();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pending, startTransition] = useTransition();

  function handleLogout() {
    startTransition(async () => {
      await logoutAction();
      setMobileOpen(false);
      router.push("/");
      router.refresh();
    });
  }

  const primary = user
    ? user.role === "admin"
      ? { href: "/admin", label: "Admin", icon: Shield }
      : user.role === "camera_shop"
        ? { href: "/seller", label: "Shop studio", icon: Store }
        : { href: "/seller", label: "Sell an item", icon: Store }
    : null;
  const dashboard = user && user.role !== "admin" ? { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard } : null;

  const isActive = (href: string) => pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur-md">
      <div className="container-page flex h-16 items-center gap-3">
        <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="LensMarket home">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ink text-brand">
            <Aperture width={20} height={20} strokeWidth={2.2} />
          </span>
          <span className="font-display text-xl font-extrabold tracking-tight text-ink">
            Lens<span className="text-brand-strong">Market</span>
          </span>
        </Link>

        <nav className="ml-4 hidden items-center gap-1 lg:flex" aria-label="Primary">
          {PUBLIC_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                "rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                isActive(link.href) ? "bg-ink/5 text-ink" : "text-ink/65 hover:bg-ink/5 hover:text-ink",
              )}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <form action="/marketplace" method="get" className="relative ml-auto hidden w-56 xl:block">
          <Search width={15} height={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" />
          <input
            type="search"
            name="q"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search cameras, lenses…"
            aria-label="Search the marketplace"
            className="field h-10 rounded-xl py-2 pl-9 pr-3 text-sm"
          />
        </form>

        <div className={cn("flex items-center gap-1.5", !user && "xl:ml-0", "ml-auto xl:ml-0")}>
          <Link
            href="/cart"
            className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-white text-ink transition-colors hover:border-ink/30"
            aria-label={`Cart${hydrated && count > 0 ? ` (${count} items)` : ""}`}
          >
            <ShoppingBag width={18} height={18} />
            {hydrated && count > 0 ? (
              <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-ink">
                {count > 99 ? "99+" : count}
              </span>
            ) : null}
          </Link>

          {user ? (
            <>
              <Link
                href="/notifications"
                className="relative hidden h-10 w-10 items-center justify-center rounded-xl border border-line bg-white text-ink transition-colors hover:border-ink/30 sm:inline-flex"
                aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
              >
                <Bell width={18} height={18} />
                {unreadCount > 0 ? (
                  <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-brand ring-2 ring-white" />
                ) : null}
              </Link>
              {dashboard ? (
                <Link
                  href={dashboard.href}
                  className="hidden h-10 items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink transition-colors hover:border-ink/30 md:inline-flex"
                >
                  <dashboard.icon width={16} height={16} />
                  {dashboard.label}
                </Link>
              ) : null}
              {primary ? (
                <Link
                  href={primary.href}
                  className="hidden h-10 items-center gap-1.5 rounded-xl bg-ink px-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink-soft md:inline-flex"
                >
                  <primary.icon width={16} height={16} />
                  {primary.label}
                </Link>
              ) : null}
              <span
                className="hidden h-9 w-9 items-center justify-center rounded-full bg-ink font-display text-xs font-bold text-brand sm:inline-flex"
                title={`${user.display_name} (${user.email})`}
              >
                {initials(user.display_name)}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                disabled={pending}
                className="hidden h-10 items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink/70 transition-colors hover:border-ink/30 hover:text-ink sm:inline-flex"
              >
                <LogOut width={16} height={16} />
                {pending ? "Signing out…" : "Sign out"}
              </button>
            </>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link href="/login" className="rounded-xl px-3 py-2 text-sm font-semibold text-ink hover:bg-ink/5">
                Sign in
              </Link>
              <Link
                href="/register"
                className="inline-flex h-10 items-center rounded-xl bg-ink px-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink-soft"
              >
                Join LensMarket
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((open) => !open)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-white text-ink md:hidden"
            aria-expanded={mobileOpen}
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X width={18} height={18} /> : <Menu width={18} height={18} />}
          </button>
        </div>
      </div>

      {mobileOpen ? (
        <div className="border-t border-line bg-paper lg:hidden">
          <div className="container-page space-y-4 py-4">
            <form action="/marketplace" method="get" className="relative">
              <Search width={15} height={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" />
              <input type="search" name="q" placeholder="Search the marketplace" className="field pl-9" />
            </form>
            <nav className="grid gap-1" aria-label="Mobile">
              {PUBLIC_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "rounded-lg px-3 py-2.5 text-sm font-medium",
                    isActive(link.href) ? "bg-ink/5 text-ink" : "text-ink/70",
                  )}
                >
                  {link.label}
                </Link>
              ))}
              {user ? (
                <>
                  <div className="my-2 border-t border-line" />
                  {dashboard ? (
                    <Link href="/dashboard" onClick={() => setMobileOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-ink/80">
                      <LayoutDashboard width={16} height={16} /> Dashboard
                    </Link>
                  ) : null}
                  {primary ? (
                    <Link href={primary.href} onClick={() => setMobileOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-ink/80">
                      <primary.icon width={16} height={16} /> {primary.label}
                    </Link>
                  ) : null}
                  <Link href="/orders" onClick={() => setMobileOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-ink/80">
                    <Package width={16} height={16} /> Orders
                  </Link>
                  <Link href="/notifications" onClick={() => setMobileOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-ink/80">
                    <Bell width={16} height={16} /> Notifications {unreadCount > 0 ? `(${unreadCount})` : ""}
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    disabled={pending}
                    className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-red-700"
                  >
                    <LogOut width={16} height={16} /> {pending ? "Signing out…" : "Sign out"}
                  </button>
                </>
              ) : (
                <>
                  <div className="my-2 border-t border-line" />
                  <Link href="/login" onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-semibold text-ink">
                    Sign in
                  </Link>
                  <Link href="/register" onClick={() => setMobileOpen(false)} className="rounded-lg bg-ink px-3 py-2.5 text-center text-sm font-semibold text-white">
                    Join LensMarket
                  </Link>
                </>
              )}
            </nav>
          </div>
        </div>
      ) : null}
    </header>
  );
}
