"use client";

import { useAuthActions } from "@convex-dev/auth/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const LINKS = [
  ["/", "Genie"],
  ["/orders", "Orders"],
  ["/connect", "Assistants"],
  ["/profile", "Profile"],
] as const;

export function Header() {
  const { signOut } = useAuthActions();
  const path = usePathname();
  const router = useRouter();
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-3 sm:px-6">
      <Link href="/" className="text-2xl font-extrabold tracking-tight [font-stretch:125%]">
        Twiggy Genie
      </Link>
      <nav className="-mx-2 flex items-center overflow-x-auto text-base whitespace-nowrap">
        {LINKS.map(([href, label]) => (
          <Link
            key={href}
            href={href}
            aria-current={path === href ? "page" : undefined}
            className="rounded px-2 py-2 hover:underline aria-[current=page]:font-bold"
          >
            {label}
          </Link>
        ))}
        <button
          className="cursor-pointer rounded px-2 py-2 hover:underline"
          onClick={async () => {
            await signOut();
            router.push("/signin");
          }}
        >
          Sign out
        </button>
      </nav>
    </header>
  );
}
