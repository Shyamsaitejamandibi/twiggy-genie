import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { api } from "@/convex/_generated/api";
import { commerceFor } from "@/lib/commerce";
import { registerTools, SERVER_INSTRUCTIONS } from "@/lib/mcp/server";

export const maxDuration = 60;

const handler = withMcpAuth(
  createMcpHandler(registerTools, {
    serverInfo: { name: "twiggy", version: "1.0.0" },
    instructions: SERVER_INSTRUCTIONS,
  }),
  async (_request, bearer) => {
    if (!bearer) return undefined;
    // An expired or malformed web session makes Convex throw. Either way, it isn't a login.
    const user = await commerceFor(bearer).query(api.users.me, {}).catch(() => null);
    return user ? { token: bearer, clientId: user.id, scopes: [] } : undefined;
  },
  { required: true },
);

// Browser-based clients such as MCP Inspector call this from another origin. Access depends on
// the bearer token, never on cookies, so any origin is fine.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "*, Authorization",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id, Mcp-Protocol-Version",
};

async function serve(request: Request) {
  const response = await handler(request);
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(CORS)) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export { serve as GET, serve as POST, serve as DELETE };
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
