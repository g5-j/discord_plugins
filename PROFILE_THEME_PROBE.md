# Profile Theme Probe

A read-only diagnostic plugin for Sunbird. It investigates how profile cards are built and whether Discord profile API responses contain profile theme colors.

## Install

Add this raw URL in Sunbird:

`https://raw.githubusercontent.com/g5-j/discord_plugins/main/ProfileThemeProbe.js`

## Test

1. Enable **Profile Theme Probe**.
2. Open your own Discord profile, then open another user's profile.
3. Run `/pt-scan` while a profile is open.
4. Run `/pt-status`.
5. Send the relevant Sunbird plugin log output for analysis.

## What it records

- Phoenix UI node metadata: node IDs, kinds, accessibility IDs, parent IDs and child counts.
- UI events with a small metadata-only payload summary.
- Profile API response status, top-level/profile/user field names, and the `theme_colors` field when present.

## Privacy and safety

- Read-only: it does not modify Discord requests or responses.
- It does not log message contents, profile biographies, email addresses, tokens, or full API response bodies.
- It does not change account settings or claim Nitro.
- Disable or remove the plugin after collecting diagnostics.

## Known limitations

Phoenix's public UI tree metadata does not expose every rendered view property. This probe is intended to identify candidate profile nodes and verify the profile response shape; further rendering-level inspection may be needed.
