# Follow a clinic visit

Start with [local setup](https://github.com/ahmershahdev/careplank/wiki/Local-setup).
Use a fresh synthetic database and two separate browser profiles. Two tabs in
the same profile share a session. The actions below change the local database.

## Book a visit

1. Open the [role picker](http://127.0.0.1:3000/demo) and choose **Patient — Alex Morgan**.
2. Open **Find care** and select **Dr. Maya Chen**. Choose a free slot and enter
   a synthetic reason such as “Demo follow-up”. Confirm the booking.
3. In **Appointments**, note the date and time. In the second browser profile,
   choose **Clinician — Dr. Maya Chen** and find the visit in **Appointments**.

If someone else takes the slot first, refresh availability and choose another
time. The [booking diagram](https://github.com/ahmershahdev/careplank/wiki/Architecture)
explains why only one request succeeds.

## Check who can read a record

1. Keep Alex signed in. Sign out of the clinician profile and choose
   **Caregiver — Taylor Morgan**.
2. Open **Health records** as Taylor. On a fresh demo database, the shared
   record **Annual wellness visit** is visible.
3. As Alex, open **Care circle**, find Taylor and choose **Revoke access**.
   Confirm the change. The grant should read **Access revoked**.
4. Refresh Taylor’s **Health records**. The shared visit should disappear.
   A new request to export the revoked record should return HTTP 403.

The [browser test](https://github.com/ahmershahdev/careplank/blob/main/tests/browser/workspace.spec.js)
also runs this scenario while the caregiver is disconnected. Revocation
controls future requests. It cannot recall files already downloaded.

## Compare clinic roles

| Role | Where to look | What to check |
| --- | --- | --- |
| Patient | Care plan | Review the next follow-up task. |
| Caregiver | Care circle | Check the status of shared access. |
| Clinician | Health records | Review a patient note and its revisions. |
| Clinic scheduler | Clinic operations | Check appointment and room availability. |
| Records administrator | Health records | Review document history. |
| Administrator | Clinic operations and Audit history | Review account status and clinic activity. |

## Repeat the recovery checks

After installing dependencies, run the following from the repository root.
These tests create isolated workspaces, so you can repeat them after changing
the interactive demo.

```sh
npx playwright install chromium
npx playwright test --project=chromium session-recovery.spec.js
npx playwright test --project=chromium workspace.spec.js -g "while offline"
```

The first test checks keyboard reconnect for all six roles. The second checks
the caregiver’s record and export permissions. See the
[verification report](https://github.com/ahmershahdev/careplank/wiki/Release-verification)
for the separate Android and iOS checks.
