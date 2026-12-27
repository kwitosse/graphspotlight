# Security policy

## Supported versions

GraphSpotlight is in public alpha. Security fixes go into the next release only.

| Version                      | Security fixes |
| ---------------------------- | -------------- |
| Latest published npm version | Yes            |
| Any older version            | No, update     |

All `@graphspotlight/*` packages are released together. Keep them on the same
version.

## Report a vulnerability

Report it privately. Sign in to GitHub and choose **Report a vulnerability** under
the repository's
[Security advisories](https://github.com/kwitosse/graphspotlight/security/advisories).
Include:

- the package and version, or the source commit
- what an attacker could do
- the smallest example that shows it, without real credentials or private data

Do not put the details in an issue, pull request, discussion or public attachment.

## What to expect

This is a small open source project, maintained as time allows. There is no
guaranteed response time and no bug bounty. Reports are handled as well as
possible, serious ones first.

- You get an answer in the advisory once the report has been read.
- If the problem is confirmed, the fix is prepared in private where possible,
  released, and then described in a public advisory. You are credited if you want.
- If you plan to publish your findings, say so in the report, so that a date can be
  agreed.

If a problem blocks you before a fix is out, the MIT license lets you patch your
own copy.

## In your app

- Labels, tooltips and data are drawn as text. HTML that your own code puts into
  the page, for example in an HTML node or a custom panel, is yours to escape.
- See
  [Content Security Policy](./docs/getting-started/isolated-consumers.md#assets-base-paths-and-csp)
  for the policy that GraphSpotlight needs.
- Pin the version and check updates before you ship them.
