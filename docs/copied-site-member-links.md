# Copied-site Wix member links

The copied Wix site creates new member IDs. This backend can map those IDs to the existing canonical owner IDs so the existing voice profiles remain owned by their original IDs.

Configure the Render environment variable `PX_WIX_MEMBER_ID_ALIASES_JSON` as a JSON object:

```json
{"NEW_COPIED_SITE_MEMBER_ID":"EXISTING_PROFILE_OWNER_ID"}
```

Use one entry per account. The key is the member ID from the copied site; the value is the existing `owner_member_id` that owns that person's profiles. Do not put this mapping in Wix CMS, browser code, or source control.

Before configuring a link, verify both IDs against the authenticated Wix account and the existing profile records. Each target owner must be unique. The backend rejects malformed links, self-links, and chains. Requests from mapped Wix IDs are resolved to the existing owner ID after HMAC verification; non-Wix backend cookies are unchanged.

For the voice-capture sign-in exchange, a verified identity is stored under the canonical owner ID. If that owner already has a verified identity with a different email, the exchange returns HTTP 409 instead of replacing it. No voice-profile, session, certification, or model files are rewritten.

Links remain inactive until the Render variable is configured and the service restarts/redeploys. Remove an entry to stop resolving that copied-site ID to the existing owner.
