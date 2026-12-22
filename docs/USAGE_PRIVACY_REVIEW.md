# Usage reporting copy

[Return to the verification report](ADMIN_USAGE_REPORT.md). The policy excerpts come first in each block, followed by the account notice.

## Before

```
- **Installers and updates.** We record which account requested an installer, the platform and version, and when we
  issued the link. When the desktop app checks for updates, it sends your app version, platform and a sign-in token.

## Desktop usage reporting

When you sign in, the desktop app sends usage reports to help us find and fix problems with local processing and AI
features. Reporting is on by default.

- **What a report contains.** Your account, a randomly generated installation identifier, the app and AI model versions,
  the platform, which features ran, whether they completed or failed, model download and test results, resource limits
  reached, and coarse activity time buckets.
- **GPU diagnostics.** Reports can include the app and operating-system versions, processor model and physical, performance and logical core counts, installed
  memory, worker variant and software checksum, graphics loader and probe results, adapter model and vendor and device model
  IDs, driver and Vulkan versions, available and total graphics memory, the selected processing backend and reason, probe duration, worker exit status and
  graphics-versus-processor speed check results. A runtime failure can include a random job ID, stage and fixed error code.
  GPU diagnostics linked to your account are available to CasePacket super administrators.
- **What it never contains.** Case files and names, document text, file paths, matter and document identifiers, search
  queries, prompts, AI results, credentials, user or computer names, device serial numbers, screenshots, raw worker logs
  or crash dumps. Report identifiers are generated separately from matter and document identifiers.
- **Who can see it.** Only CasePacket super administrators can see reports linked to a named account, and their access
  is logged. Product analysts see only aggregate figures. We do not use reports to train AI models.
- **How long we keep it.** Raw reports are kept for up to 90 days. Daily account usage summaries are kept for 90 days by
  default and never longer than 365 days.
- **Your choices.** Open **Usage reporting** in the account portal to delete the reports and identifiable summaries for
  your account. We keep an audit record that the deletion happened. To stop reporting for your account, email
  [{{supportEmail}}](mailto:{{supportEmail}}).

          Signed-in desktops report when the app is in use, selected actions such as document
          imports and bundle submissions, AI feature usage and setup diagnostics. Newer versions
          also report the number of input and generated tokens for measured local AI runs. These
          reports are linked to your installation and account. They exclude prompts, answers, files
          and case details.
        </p>
        <p class="usage-reporting-note text-sm">
          Deleting clears the usage reports and daily summaries held by CasePacket. Future activity
          continues to be reported.
        </p>
```

## After

```
- **Installers and updates.** We record who asked for the installer, when we issued the link, the platform and
  the version (or “store” for Microsoft Store links). A request does not tell us whether you installed the app. When the desktop app checks for updates, it sends your app version, platform and a sign-in token.

## Desktop usage reporting

When you sign in, the desktop app sends usage reports to help us find and fix problems with local processing and AI
features. Reporting runs whenever you are signed in.

- **What a report contains.** Your account, a randomly generated installation identifier, the app and AI model versions,
  the platform, which features ran, whether they completed or failed, model download and test results, resource limits
  reached, activity by clock hour and how many seconds the main window had focus. We receive counts of matters, documents, pages and bundles, when the app
  was first opened if known, and whether bundle builds, text recognition (OCR) and imports worked. Failures use
  fixed reasons rather than error messages.
- **GPU diagnostics.** Reports can include the app and operating-system versions, processor model and physical, performance and logical core counts, installed
  memory, worker variant and software checksum, graphics loader and probe results, adapter model and vendor and device model
  IDs, driver and Vulkan versions, available and total graphics memory, the selected processing backend and reason, probe duration, worker exit status and
  graphics-versus-processor speed check results. A runtime failure can include a random job ID, stage and fixed error code.
  GPU diagnostics linked to your account are available to CasePacket super administrators.
- **What it never contains.** Case files and names, document text, file paths, matter and document identifiers, search
  queries, prompts, AI results, credentials, user or computer names, device serial numbers, screenshots, raw worker logs
  or crash dumps. Report identifiers are generated separately from matter and document identifiers.
- **Who can see it.** Only CasePacket super administrators can see usage by person. We log each view. Product analysts see only aggregate figures. We do not use reports to train AI models.
- **How long we keep it.** Raw reports are kept for up to 90 days. We keep daily activity for up to 365 days.
  We keep all-time counts and first and last dates until the account or the reports are deleted.
- **Your choices.** Open **Usage reporting** in the account portal to delete the reports and identifiable summaries for
  your account. We keep an audit record that the deletion happened. Reporting continues after deletion while you are signed in.

          Signed-in desktops report when the app is in use, selected actions such as document
          imports and bundle submissions, AI feature usage and setup diagnostics. Newer versions
          also report the number of input and generated tokens for measured local AI runs. These
          reports are linked to your installation and account. They exclude prompts, answers, files
          and case details. Reports never include names or file contents. They include the app
          version, the first time the app opened if known, counts of matters, documents, pages and
          bundles, and whether bundle builds, text recognition (OCR) and imports worked. Failures
          use fixed reasons. Only super administrators can see usage by person. We log each view. We
          keep daily activity for up to 365 days and all-time counts and first and last dates until
          you delete your reports or the account is deleted.
        </p>
        <p class="usage-reporting-note text-sm">
          Deleting clears the usage reports, counts and daily summaries held by CasePacket. Future
          activity continues to be reported.
        </p>
```
