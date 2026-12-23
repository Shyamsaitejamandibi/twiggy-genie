"use client";

import { useMutation, useQuery } from "convex/react";
import { useState, useSyncExternalStore } from "react";
import { api } from "@/convex/_generated/api";
import { messageOf } from "@/lib/errors";
import { sha256Hex } from "@/lib/tokens";

/** Made here in the browser. Only its hash is sent, so nobody can look it up later. */
function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return `twg_${btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "")}`;
}

const never = () => () => {};

export function ConnectPanel() {
  const tokens = useQuery(api.users.listTokens, {});
  const create = useMutation(api.users.createToken);
  const revoke = useMutation(api.users.revokeToken);
  const origin = useSyncExternalStore(never, () => window.location.origin, () => "");
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const url = `${origin}/mcp`;
  const shown = token ?? "YOUR_TOKEN";

  async function add(label: string) {
    const fresh = newToken();
    try {
      await create({ tokenHash: await sha256Hex(fresh), label });
      setToken(fresh);
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
  }

  const setups: [string, string][] = [
    ["Claude Code", `claude mcp add --transport http twiggy ${url} --header "Authorization: Bearer ${shown}"`],
    ["Cursor, in .cursor/mcp.json", JSON.stringify({ mcpServers: { twiggy: { url, headers: { Authorization: `Bearer ${shown}` } } } }, null, 2)],
    [
      "Claude Desktop, in claude_desktop_config.json",
      JSON.stringify({ mcpServers: { twiggy: { command: "npx", args: ["-y", "mcp-remote", url, "--header", "Authorization:${TWIGGY_AUTH}"], env: { TWIGGY_AUTH: `Bearer ${shown}` } } } }, null, 2),
    ],
  ];

  return (
    <div className="flex flex-col gap-8">
      <section>
        <h2 className="text-xl">Get a token</h2>
        <form
          className="mt-3 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void add(String(new FormData(e.currentTarget).get("label")));
          }}
        >
          <label className="flex-1">
            Which assistant is it for?
            <input name="label" required maxLength={40} placeholder="Claude on my laptop" className="field mt-1" />
          </label>
          <button className="button">Create token</button>
        </form>
        {error && <p role="alert" className="mt-2 text-beet">{error}</p>}
        {token && (
          <div className="bill mt-4 px-5 pt-6 pb-4">
            <p className="font-bold">Copy this now. You won&apos;t see it again.</p>
            <code className="mt-1 block break-all">{token}</code>
            <p className="mt-2">Anyone who has it can order as you, so keep it private. It lasts 90 days.</p>
          </div>
        )}
      </section>
      <section>
        <h2 className="text-xl">Add Twiggy to your assistant</h2>
        {setups.map(([name, snippet]) => (
          <div key={name} className="mt-4">
            <h3 className="font-semibold">{name}</h3>
            <pre className="mt-1 overflow-x-auto rounded-md bg-paper p-3 text-sm">{snippet}</pre>
          </div>
        ))}
      </section>
      {tokens && tokens.length > 0 && (
        <section>
          <h2 className="text-xl">Assistants with access</h2>
          <ul className="mt-2">
            {tokens.map((t) => (
              <li key={t.id} className="flex min-h-12 items-center justify-between gap-4 border-b border-ink/15">
                <span>{t.label}<span className="text-ink-soft">, until {new Date(t.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "long" })}</span></span>
                <button className="link min-h-11 cursor-pointer" onClick={() => void revoke({ id: t.id })}>Remove access</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
