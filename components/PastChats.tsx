"use client";

import { useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { messageOf } from "@/lib/errors";

const when = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
export const newChatPath = () => `/?chat=${crypto.randomUUID()}`;

/** A button that lists the user's chats, to reopen or delete. */
export function PastChats({ openKey, disabled }: { openKey: string; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  // Next keeps a page alive after you leave it. Close the list, or Back would bring it up again.
  useEffect(() => {
    const element = dialog.current;
    return () => element?.close();
  }, []);

  return (
    <>
      <button
        type="button"
        className="link cursor-pointer"
        disabled={disabled}
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        Past chats
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="past-chats"
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg bg-paper p-0 text-ink backdrop:bg-ink/40"
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      >
        <div className="flex max-h-[80dvh] flex-col p-5">
          <div className="flex items-center justify-between gap-4">
            <h2 id="past-chats" className="text-2xl">Past chats</h2>
            <button type="button" className="button-quiet" onClick={() => dialog.current?.close()}>Close</button>
          </div>
          {open && <ChatList openKey={openKey} dialog={dialog} />}
        </div>
      </dialog>
    </>
  );
}

function ChatList({ openKey, dialog }: { openKey: string; dialog: { current: HTMLDialogElement | null } }) {
  const router = useRouter();
  const chats = useQuery(api.chats.list, {});
  const remove = useMutation(api.chats.remove);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  async function deleteChat(key: string, title: string) {
    if (!window.confirm(`Delete “${title}”? You can't undo this.`)) return;
    setError(null);
    setDeleting(key);
    try {
      await remove({ chat: key });
      // Null once the user has moved to another chat, which must stay as it is.
      if (key === openKey && dialog.current) router.replace(newChatPath());
      // The button that had the focus is gone.
      dialog.current?.querySelector("button")?.focus();
    } catch (e) {
      setError(messageOf(e));
    }
    setDeleting(null);
  }

  if (!chats) return <p role="status" className="mt-4">Loading your chats</p>;
  return (
    <>
      {error && <p role="alert" className="mt-3 text-beet">{error}</p>}
      {chats.length === 0 ? (
        <p className="mt-4">No chats yet. They are saved here as you talk to Genie.</p>
      ) : (
        <ul className="-mx-1.5 mt-3 min-h-0 overflow-y-auto p-1.5">
          {chats.map(({ key, title, updatedAt }) => (
            <li key={key} className="flex items-center gap-2 border-b border-ink/15 last:border-0">
              <button
                type="button"
                aria-current={key === openKey || undefined}
                className="min-w-0 flex-1 cursor-pointer rounded px-1 py-2.5 text-left hover:underline aria-[current=true]:font-bold"
                onClick={() => {
                  dialog.current?.close();
                  if (key !== openKey) router.push(`/?chat=${key}`);
                }}
              >
                <span className="block truncate">{title}</span>
                <span className="block font-normal text-ink-soft">{when.format(updatedAt)}{key === openKey && ", open now"}</span>
              </button>
              <button
                type="button"
                className="link min-h-11 cursor-pointer px-1"
                aria-label={`Delete ${title}`}
                disabled={deleting !== null}
                onClick={() => deleteChat(key, title)}
              >
                {deleting === key ? "Deleting" : "Delete"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
