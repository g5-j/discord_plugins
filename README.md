# Online Tracker

A Sunbird JavaScript plugin that notifies you when a manually selected Discord user becomes active.

## Install

In Discord, open **Settings → Sunbird → Plugins → + URL** and paste:

`https://raw.githubusercontent.com/g5-j/discord_plugins/main/OnlineTracker.js`

## Configure

1. Open the Online Tracker plugin settings.
2. Leave **Enable monitoring** on.
3. Enter one or more Discord User IDs in **User IDs**, separated by commas or spaces.
4. Save the setting.

## Behavior and limits

- Watches the `PRESENCE_UPDATE` gateway event delivered to your Discord client.
- Notifies on a transition from an inactive/unknown state to `online`, `idle`, or `dnd`.
- Stores the last active state locally to avoid repeated notifications.
- Runs only while Discord and the plugin are running.
- Does not poll Discord, make extra API requests, or attempt to reveal hidden/offline status.
- Discord may not deliver presence updates for every user. The plugin can only report status changes that Discord already sends to your account.
- If the current Discord build does not expose `PRESENCE_UPDATE` to Sunbird, the plugin logs a warning and cannot monitor presence on that build.

This is a personal JavaScript plugin for Sunbird. It is not an official Discord feature.
