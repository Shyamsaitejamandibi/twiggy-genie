import type { UIMessage } from "ai";
import { fetchQuery } from "convex/nextjs";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Chat } from "@/components/Chat";
import { Header } from "@/components/Header";
import { api } from "@/convex/_generated/api";
import { convexAuthNextjsAccessToken } from "@/lib/convexAuth";
import { suggestionsFor } from "@/lib/suggestions";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <div className="flex h-dvh flex-col">
      <Header />
      <Suspense>
        <Conversation searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/** `/` opens the latest chat, `/?chat=<key>` a particular one and `/?chat=new` a blank one. */
async function Conversation({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const { chat: wanted } = await searchParams;
  const token = await convexAuthNextjsAccessToken();
  if (!token) redirect("/signin");
  const [me, chat] = await Promise.all([
    fetchQuery(api.users.me, {}, { token }),
    fetchQuery(api.chats.load, typeof wanted === "string" ? { chat: wanted } : {}, { token }),
  ]);
  if (!me?.onboarded) redirect("/profile");
  const open = chat && { key: chat.key, messages: JSON.parse(chat.messages) as UIMessage[] };
  return <Chat initial={open} suggestions={suggestionsFor(me, new Date())} />;
}
