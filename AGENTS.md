# Project Architecture

- Render machine artwork through `MachineImage`, with hosted defaults keyed by machine ID and admin image URLs taking precedence, so presentation never alters investment records.
- Reuse `ServiceIcon` and semantic navigation palette tokens for service badges to keep dashboard and profile visuals consistent across themes.

- Reuse `AuthPageShell` for public account-entry pages so shared trust, navigation, and legal presentation stays consistent.
- Keep account-entry validation and remembered-device preference helpers in `auth-entry`; the managed auth client remains unchanged.
- Keep notification inbox filtering and date grouping in `notification-center`; preserve broadcasts as updates without per-user read receipts because the existing system stores only personal read state.
- Keep video playback, reward progress and social overlays in `VideoFeedItem`, social data hooks in `useVideoSocial`, and watch eligibility in `video-watch`; likes, comments, follows and stats never touch the earning RPCs, which stay the only reward path.
- Normalize provider wallet balances inside the balance function with its tested parser; read nested raw amounts and reject missing balances to avoid displaying a false zero.
- Use shared payment failure classification and payment confirmation tracking for collections; only approved deposit records signify success, and unknown outcomes remain pending rather than permitting duplicate payments.