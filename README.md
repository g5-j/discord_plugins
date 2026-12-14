# Online Tracker

A Sunbird JavaScript plugin that notifies you when selected Discord friends become active.

## Install

In Discord, open **Settings → Sunbird → Plugins → + URL** and paste:

`https://raw.githubusercontent.com/g5-j/discord_plugins/main/OnlineTracker.js`

## Configure

1. Open the Online Tracker plugin settings.
2. Leave **Enable monitoring** on.
3. Enter one or more Discord User IDs in **User IDs**, separated by commas or spaces.
4. Save the setting.

## Commands

- `/ot-test` sends a clearly labeled test notification and checks the active-state transition logic. It does not change or pretend to report any real user's status.
- `/ot-status` privately reports whether monitoring is enabled, how many valid IDs are configured, whether both gateway events were subscribed to, and how many events have reached the plugin.

## Behavior and limits

- Subscribes to Sunbird's `presenceUpdate` event for friend presence changes.
- Reads initial friend statuses from `readySupplemental`.
- Notifies on a transition from an inactive/unknown state to `online`, `idle`, or `dnd`.
- Stores the last active state locally to avoid repeated notifications.
- Runs only while Discord and the plugin are running.
- Does not poll Discord, make extra API requests, or attempt to reveal hidden/offline status.
- Discord may not deliver presence updates for every user. The plugin can only report status changes already delivered to your account.

This is a personal JavaScript plugin for Sunbird. It is not an official Discord feature.
