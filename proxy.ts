import { convexAuthNextjsProxy, nextjsProxyRedirect } from "@/lib/convexAuth";

const AUTH_PAGES = ["/signin", "/signup"];

export default convexAuthNextjsProxy(async (request, { isAuthenticated }) => {
  const onAuthPage = AUTH_PAGES.includes(request.nextUrl.pathname);
  const signedIn = await isAuthenticated();
  if (!onAuthPage && !signedIn) return nextjsProxyRedirect(request, "/signin");
  if (onAuthPage && signedIn) return nextjsProxyRedirect(request, "/");
});

export const config = {
  // Skipped: auth routes (they manage their own cookies), bearer-token endpoints, and group
  // links, which work without an account.
  matcher: ["/((?!auth(?:/|$)|mcp(?:/|$)|api/eval(?:/|$)|g/|_next/|.*\\.[a-z0-9]+$).*)"],
};
