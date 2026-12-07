# Carbon Arena: private Cloudflare preview handoff

Status: adapter prepared; not deployed. Do not merge or route public traffic until acceptance passes.

## Recovery
- The existing encrypted `api/_lg3s-carbon-pack.cjs` is present in Git. Keep it encrypted.
- Recover the matching 32-byte hex key locally from the private recovery archive or authorized secret store. Do not print, paste, commit, upload, or include the key in logs.
- If the old key cannot decrypt the pack, rebuild from the private Elite Labs source using `tools/carbon-broadcast-pack.mjs`; a new key alone cannot decrypt the existing package. A key change invalidates old OBS links.
- Never place `api/`, the encrypted pack, or any decrypted private source in the static asset directory.

## Integration on the existing off-air RC Worker
Use the current RC Worker entrypoint/configuration, not a replacement project. Preserve the existing authentication gate and existing routes.
1. Copy the updated Live Hub JS/HTML and launch-notes JS into the RC build using its normal build pipeline. Include `cloudflare-live/carbon-route.mjs`, `api/lg3s-carbon.js`, and the encrypted pack as server-only modules, preserving their relative paths.
2. Import `routeCarbon` from the adapter. After the existing private preview access check and before static routing, call:
   ```js
   const carbon = await routeCarbon(request, env);
   if (carbon !== null) return carbon;
   ```
3. Verify that Node crypto and zlib compatibility is enabled on the RC Worker (nodejs_compat for older compatibility dates). Do not change the production compatibility date for this test.
4. From the authenticated RC project directory, bind the key using the interactive `npx wrangler secret put ICEVISION_CARBON_KEY --name <actual-private-rc-worker-name>` command. Use the existing local secret store; never include a value in a command argument or output. Confirm the target is the RC, not production. This may create a Worker version; the RC must already be private.
5. Run the existing build/preflight. Check that direct raw asset access to API source and the pack returns 404 and that unauthenticated requests to the preview are denied.
6. Run `node test-carbon-arena-sync.cjs` and `node --test test-carbon-worker-route.mjs`. These are isolated source/adapter tests, not renderer or real authorization tests.

## Acceptance
- For a real Czechia fixture, POST viewer-session and expect 204 with a Secure, HttpOnly, SameSite=Strict, fixture-scoped cookie. GET the matching broadcast HTML and nested assets and expect 200; try mismatched game IDs, missing cookies, cross-fixture cookies, viewer tokens on program access, and unauthorized staff endpoints and expect rejection. Verify the browser actually enters data-arena-mode=carbon rather than public fallback.
- Repeat with a second fixture, a repeated opponent with a different ID, rapid switching, a pending lineup and a hard refresh. Compare rink, sidebar, card and URL to the exact game ID. Test on desktop and mobile. Record screenshots and console/network errors without credentials or cookies.
- Measure cold and warm Worker CPU and memory. The Free plan CPU limit is 10 ms/request; full-pack AES-GCM decryption, gzip decompression and JSON decoding may exceed it. If it does, do not upgrade automatically: evaluate the existing Railway Node backend or per-asset encrypted packaging with access checks preserved. Do not expose a decrypted public fallback.
- Use an independent OBS test profile; do not change published scenes or existing program links. Confirm GBR and Czechia access remain separate and existing program access still works.
- Only after acceptance, review a merge and production deployment separately.
