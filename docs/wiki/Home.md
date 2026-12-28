<p align="center">
  <a href="https://github.com/ahmershahdev/careplank"><img src="https://raw.githubusercontent.com/ahmershahdev/careplank/main/public/favicon.svg" alt="Careplank repository" width="80" height="80"></a>
</p>
<h1 align="center">Careplank</h1>
<p align="center">Appointments, shared records and follow-up care for patients and clinic teams.</p>
<p align="center">
  <a href="https://github.com/ahmershahdev/careplank/wiki/Local-setup">Local setup</a> ·
  <a href="https://github.com/ahmershahdev/careplank/wiki/Clinic-walkthrough">Clinic walkthrough</a> ·
  <a href="https://github.com/ahmershahdev/careplank/wiki/Architecture">Architecture</a> ·
  <a href="https://github.com/ahmershahdev/careplank/wiki/Release-verification">Test results</a>
</p>

## Explore a clinic visit

[Project and screenshots](https://ahmershah.dev/projects/careplank) · [Video tour (6:20)](https://ahmershah.dev/projects/careplank/walkthrough-720.mp4) · [The Last Appointment Slot](https://ahmershah.dev/blogs/careplank-the-last-appointment-slot) · [Case study: One Visit, Six Roles](https://ahmershah.dev/blogs/careplank-case-study-a-clinic-visit)

The video shows v0.1.0-preview.1. For the final test results, see the [v0.1.0 release](https://github.com/ahmershahdev/careplank/releases/tag/v0.1.0).

Book an appointment as a patient, open the clinician’s schedule and see
what a caregiver can read after the patient changes a sharing permission.
The local demo includes nine accounts across six roles.

> **Local demo** — Use synthetic data only. Careplank does not diagnose
> conditions or recommend treatment. Clinicians write the care plans.

| Start here | What you can do |
| --- | --- |
| [Run the demo](https://github.com/ahmershahdev/careplank/wiki/Local-setup) | Start the server, open the role picker and try the local mailbox. |
| [Follow a visit](https://github.com/ahmershahdev/careplank/wiki/Clinic-walkthrough) | Compare two accounts, check a booking and revoke access. |
| [Review the implementation](https://github.com/ahmershahdev/careplank/wiki/Architecture) | Trace a booking through the server and SQLite diagrams. |
| [Check release readiness](https://github.com/ahmershahdev/careplank/wiki/Roadmap) | Review the [v0.1.0](https://github.com/ahmershahdev/careplank/releases/tag/v0.1.0) checks and Swift coverage exception. |

## Workspace gallery

Select a screenshot to view it at full size.

| Public site and scheduling | Patient and clinic workspaces |
| --- | --- |
| [![Hospital illustration and workspace entry](https://raw.githubusercontent.com/ahmershahdev/careplank/main/docs/screenshots/welcome.png)](https://raw.githubusercontent.com/ahmershahdev/careplank/main/docs/screenshots/welcome.png) | [![Patient overview with the next appointment and care plan](https://raw.githubusercontent.com/ahmershahdev/careplank/main/docs/screenshots/overview.png)](https://raw.githubusercontent.com/ahmershahdev/careplank/main/docs/screenshots/overview.png) |
| [![Provider directory with availability in dark mode](https://raw.githubusercontent.com/ahmershahdev/careplank/main/docs/screenshots/providers.png)](https://raw.githubusercontent.com/ahmershahdev/careplank/main/docs/screenshots/providers.png) | [![Clinic operations with appointment counts, requests and consent](https://raw.githubusercontent.com/ahmershahdev/careplank/main/docs/screenshots/operations.png)](https://raw.githubusercontent.com/ahmershahdev/careplank/main/docs/screenshots/operations.png) |

## Engineering guide

| Topic | Reference |
| --- | --- |
| Web and mobile | [Design decisions](https://github.com/ahmershahdev/careplank/wiki/Design) and [native setup](https://github.com/ahmershahdev/careplank/wiki/Local-setup#android) |
| Privacy and access | [Threat model](https://github.com/ahmershahdev/careplank/wiki/Security) and [attachment quarantine](https://github.com/ahmershahdev/careplank/wiki/Local-setup#containers-and-uploads) |
| Testing | [Workflow matrix](https://github.com/ahmershahdev/careplank/wiki/Quality#workflow-test-matrix) and [measured results](https://github.com/ahmershahdev/careplank/wiki/Release-verification) |
| Releases | [Release history](https://github.com/ahmershahdev/careplank/releases), [open issues](https://github.com/ahmershahdev/careplank/issues) and [roadmap](https://github.com/ahmershahdev/careplank/wiki/Roadmap) |

Report sensitive findings through the [security policy](https://github.com/ahmershahdev/careplank/blob/main/SECURITY.md).
Keep identifying details out of public issues and screenshots.
