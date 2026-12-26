# Careplank

Try a clinic visit from both sides of the desk. Use a synthetic patient to
book a visit, then switch roles to see which details each person can access.

**[Run locally](https://github.com/ahmershahdev/careplank/wiki/Local-setup)** · [Source](https://github.com/ahmershahdev/careplank) · [Release history](https://github.com/ahmershahdev/careplank/releases)

| Public site and scheduling | Patient and clinic workspaces |
| --- | --- |
| [![Hospital illustration and workspace entry](https://raw.githubusercontent.com/ahmershahdev/careplank/main/docs/screenshots/welcome.png)](https://raw.githubusercontent.com/ahmershahdev/careplank/main/docs/screenshots/welcome.png) | [![Patient overview with the next appointment and care plan](https://raw.githubusercontent.com/ahmershahdev/careplank/main/docs/screenshots/overview.png)](https://raw.githubusercontent.com/ahmershahdev/careplank/main/docs/screenshots/overview.png) |
| [![Provider directory with availability in dark mode](https://raw.githubusercontent.com/ahmershahdev/careplank/main/docs/screenshots/providers.png)](https://raw.githubusercontent.com/ahmershahdev/careplank/main/docs/screenshots/providers.png) | [![Clinic operations with appointment counts, requests and consent](https://raw.githubusercontent.com/ahmershahdev/careplank/main/docs/screenshots/operations.png)](https://raw.githubusercontent.com/ahmershahdev/careplank/main/docs/screenshots/operations.png) |

## Project walkthrough

[Project page](https://ahmershah.dev/projects/careplank) · [Narrated video (6:20)](https://ahmershah.dev/projects/careplank/walkthrough-720.mp4) · [Engineering article (7 min)](https://ahmershah.dev/blogs/careplank-the-last-appointment-slot) · [Case study (7 min)](https://ahmershah.dev/blogs/careplank-case-study-a-clinic-visit)

The portfolio owner will publish these pages and the video separately. Until then,
these links may return 404. Open the local demo to try the same visit.

## Take a tour

1. Start on the [demo page](http://127.0.0.1:3000/demo). Choose **Patient**
   and use **Find care** to book a visit.
2. Sign out. Open a separate browser profile for the clinician and review the
   schedule. Use synthetic text for messages and notes.
3. Choose **Administrator** and open **Clinic operations**. Compare the clinic
   totals with the appointment you just booked.
4. Invite a patient with a unique address ending in `.invalid`. Follow the
   [account setup guide](https://github.com/ahmershahdev/careplank/wiki/Local-setup#accounts)
   to retrieve the local email code.

[Review open issues and the checks needed to close them](https://github.com/ahmershahdev/careplank/wiki/Roadmap#open-milestones)

## Engineering guide

| Question | Page |
| --- | --- |
| How does booking work? | [Architecture and SQLite diagrams](https://github.com/ahmershahdev/careplank/wiki/Architecture) |
| What happens to an upload? | [Local scanner](https://github.com/ahmershahdev/careplank/wiki/Local-setup#containers-and-uploads) |
| Which checks have run? | [Verification report](https://github.com/ahmershahdev/careplank/wiki/Release-verification) |
| Which features are proposals? | [Roadmap](https://github.com/ahmershahdev/careplank/wiki/Roadmap) and [milestones](https://github.com/ahmershahdev/careplank/milestones) |

Keep real patient information out of the demo, screenshots and issue reports.
Use the [security policy](https://github.com/ahmershahdev/careplank/blob/main/SECURITY.md) for private reports.
