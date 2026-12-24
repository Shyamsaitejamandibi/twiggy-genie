"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { messageOf } from "@/lib/errors";

const newShareCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => (b % 36).toString(36)).join("");

/**
 * The host's side of a group order. The link stays on screen while it works, because phones
 * may refuse to copy it: Safari wants a fresh tap, and plain http has no clipboard at all.
 */
export function ShareCart({ shareCode, limit }: { shareCode: string | null; limit: number | null }) {
  const share = useMutation(api.groups.share);
  const stop = useMutation(api.groups.stop);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const linkTo = (code: string) => `${window.location.origin}/g/${code}`;

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      return "Link copied. Send it to your friends.";
    } catch {
      return "Select the link above and copy it, then send it to your friends.";
    }
  }

  async function run(work: () => Promise<string | null>) {
    setBusy(true);
    try {
      setNote(await work());
    } catch (e) {
      setNote(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  const open = () =>
    run(async () => {
      const lifted = limit ? ` Your ₹${limit} limit is off for this group order, so check the total before you say yes.` : "";
      return (await copy(linkTo(await share({ code: newShareCode() })))) + lifted;
    });

  if (!shareCode) {
    return (
      <div className="mt-2">
        <button type="button" className="link min-h-11 cursor-pointer" disabled={busy} onClick={open}>Order with friends</button>
        {note && <p role="status">{note}</p>}
      </div>
    );
  }
  const link = linkTo(shareCode);
  return (
    <div className="bill-rule mt-4 pt-3">
      <label className="block">
        Friends can add dishes with this link
        <input readOnly value={link} onFocus={(e) => e.target.select()} className="field mt-1" />
      </label>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        {"share" in navigator && (
          // Closing the share sheet rejects too, and needs no message.
          <button type="button" className="button-quiet" onClick={() => navigator.share({ title: "Add your dish", url: link }).catch(() => {})}>Send link</button>
        )}
        <button type="button" className="button-quiet" onClick={() => run(() => copy(link))}>Copy link</button>
        <button type="button" className="link min-h-11 cursor-pointer" disabled={busy} onClick={() => run(async () => { await stop({}); return "The link no longer works. Dishes already added are still here."; })}>
          Stop sharing
        </button>
      </div>
      {limit !== null && (
        <p className="mt-1">
          Your ₹{limit} limit counts friends&apos; dishes too.{" "}
          <button type="button" className="link min-h-11 cursor-pointer" disabled={busy} onClick={() => run(async () => { await share({ code: shareCode }); return `Your ₹${limit} limit is off for this group order.`; })}>
            Turn it off
          </button>
        </p>
      )}
      {note && <p role="status" className="mt-1">{note}</p>}
    </div>
  );
}
