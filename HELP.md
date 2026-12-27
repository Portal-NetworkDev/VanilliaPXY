## HELP

Full FAQ. If your question is not answered here, email support@portal-network.com.

## FAQ

What is VanilliaPXY?

A web proxy server. It fetches sites for the browser and rewrites them so they keep working through the proxy.

How do I put VanilliaPXY in my web proxy?

Open `/vanillia?url=https://example.com/` or `/vanillia/https://example.com/`. See the README for configuration, the Node server and the Cloudflare Worker.

Does VanilliaPXY block ads?

Yes. A built-in ad blocker blocks common ad and tracker requests and hides common ad spaces. Set `AD_BLOCK=false` to turn it off.

What does PXY stand for?

Proxy.

Why do some sites need `ALLOW_PRIVATE_TARGETS`?

By default the proxy refuses to connect to private and loopback addresses. Enable it only for local development or trusted networks.

How are cookies handled?

Cookies are stored in a server-side jar per browser session. HttpOnly cookies stay on the server. Other cookies are also mirrored to the browser so `document.cookie` keeps working.

How are logins kept working?

Requests carry the original upstream `Referer`, `Origin` and `Sec-Fetch-*` headers, cookies are matched by domain and path, and redirects are rewritten through the proxy so every step of a login flow stays inside it.
