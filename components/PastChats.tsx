"use client";

import { useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { messageOf } from "@/lib/errors";

const when = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** The user's earlier chats, to reopen or delete. Mounted only while it is open. */
export function PastChats({ openKey, onOpen, onDeleted, onClose }: {
  openKey: string | null;
  onOpen: (key: string) => Promise<void>;
  onDeleted: (key: string) => void;
  onClose: () => void;
}) {
  const chats = useQuery(api.chats.list, {});
  const remove = useMutation(api.chats.remove);
  const [error, setError] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  async function deleteChat(key: string, title: string) {
    if (!window.confirm(`Delete “${title}”? You can't undo this.`)) return;
    try {
      await remove({ chat: key });
      onDeleted(key);
    } catch (e) {
      setError(messageOf(e));
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="past-chats"
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg bg-paper p-0 text-ink backdrop:bg-ink/40"
      onCancel={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex max-h-[80dvh] flex-col p-5">
        <div className="flex items-center justify-between gap-4">
          <h2 id="past-chats" className="text-2xl">Past chats</h2>
          <button type="button" className="button-quiet" onClick={onClose}>Close</button>
        </div>
        {error && <p role="alert" className="mt-3 text-beet">{error}</p>}
        {chats?.length === 0 && <p className="mt-4">No chats yet. They are saved here as you talk to Genie.</p>}
        <ul className="mt-3 min-h-0 overflow-y-auto" aria-busy={!chats}>
          {chats?.map(({ key, title, updatedAt }) => (
            <li key={key} className="flex items-center gap-2 border-b border-ink/15 last:border-0">
              <button
                type="button"
                aria-current={key === openKey || undefined}
                className="min-w-0 flex-1 cursor-pointer rounded px-1 py-2.5 text-left hover:underline aria-[current=true]:font-bold"
                onClick={() => {
                  onClose();
                  if (key !== openKey) void onOpen(key);
                }}
              >
                <span className="block truncate">{title}</span>
                <span className="block font-normal text-ink-soft">{when.format(updatedAt)}{key === openKey && ", open now"}</span>
              </button>
              <button type="button" className="link min-h-11 cursor-pointer px-1" aria-label={`Delete ${title}`} onClick={() => deleteChat(key, title)}>Delete</button>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}
