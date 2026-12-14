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

## Notifications

- The title identifies the status: **🟢 Online now**, **🌙 Idle**, or **⛔ Do Not Disturb**.
- The description shows the user's display name.
- When Discord provides the user's avatar, the plugin adds its Discord CDN URL as the notification image. Sunbird's documented notification image support is Desktop-only; Android/iOS notifications may show the standard notification icon instead.
- Each tracked user gets an individual notification, with that user's avatar where supported. Notifications are not combined into a generated group image.

## Commands

- `/ot-test` sends a clearly labeled test notification and checks the active-state transition logic. It does not change or pretend to report any real user's status.
- `/ot-status` reports monitoring configuration, gateway subscriptions, total and tracked-user presence events, guild-scoped events, notifications sent, and duplicate updates suppressed.

## Behavior and limits

- Subscribes to Sunbird's `presenceUpdate` event and filters by the configured user ID list. Presence payloads are accepted even when they contain `guild_id`; that field does not cause a tracked user's update to be discarded.
- Reads initial friend statuses from `readySupplemental`.
- Notifies on a transition from an inactive/unknown state to `online`, `idle`, or `dnd`.
- Stores each user's last active state locally. Repeated active updates do not create repeated notifications; an inactive update resets the state for the next active transition.
- Remembers display names and avatar URLs received in presence events for later events in the same plugin session.
- Runs only while Discord and the plugin are running.
- Does not poll Discord, make extra API requests, or attempt to reveal hidden/offline status.
- Discord may not deliver presence updates for every user. The plugin can only report status changes already delivered to your account.
- On app restart, a previously stored active state is retained to avoid duplicate notifications. If Discord did not deliver the intervening offline state while the app was closed, the plugin cannot infer that missed transition.

This is a personal JavaScript plugin for Sunbird. It is not an official Discord feature.
