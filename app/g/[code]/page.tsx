import type { Metadata } from "next";
import { Suspense } from "react";
import { GroupOrder } from "@/components/GroupOrder";

export const metadata: Metadata = { title: "Group order", robots: { index: false } };

export default function Group({ params }: PageProps<"/g/[code]">) {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <Suspense>
        {params.then(({ code }) => <GroupOrder code={code} />)}
      </Suspense>
    </main>
  );
}
