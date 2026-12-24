import { convexAuthNextjsProxy, nextjsProxyRedirect } from "@/lib/convexAuth";

const AUTH_PAGES = ["/signin", "/signup"];

export default convexAuthNextjsProxy(async (request, { isAuthenticated }) => {
  const onAuthPage = AUTH_PAGES.includes(request.nextUrl.pathname);
  const signedIn = await isAuthenticated();
  // The chat answers for itself with a 401. A redirect would reach the app as an unreadable error.
  if (request.nextUrl.pathname === "/api/chat") return;
  if (!onAuthPage && !signedIn) return nextjsProxyRedirect(request, "/signin");
  if (onAuthPage && signedIn) return nextjsProxyRedirect(request, "/");
});

export const config = {
  // Skipped: auth routes (they manage their own cookies), bearer-token endpoints, and group
  // links, which work without an account.
  matcher: ["/((?!auth(?:/|$)|mcp(?:/|$)|api/eval(?:/|$)|g/|_next/|.*\\.[a-z0-9]+$).*)"],
};
