---
search: false
---

# GraphSpotlight launch checklist

The GitHub repository starts private. Verification is separate from making the
repository public, deploying a site, or publishing packages.

1. Verify the intended npm owner or organization controls `@graphspotlight`.
   Check the approved name and domain independently before broad public use.
2. Confirm the chosen Git refs, contributor metadata, licenses, notices and
   provenance are approved for public access. Automated scanners are not rights
   clearance. Review the standalone SDK and artifact contents before changing visibility.
3. Run the standalone SDK verification and test separately installed Vanilla and
   React consumers from the exact release candidate. Keep the candidate hashes.
4. Review the generated docs and demo site artifact before publication. The new
   site does not copy the old evidence directory. Recheck the actual files,
   exposed assets, source links, and attribution. Set `GRAPHSPOTLIGHT_SITE_ORIGIN`
   to the approved HTTPS origin; local builds use a non-routable placeholder.
5. If authorized, configure first-publish ownership and a protected OIDC release
   environment. Rehearse the fixed-family alpha from a clean revision. Publish
   only the verified candidate and check registry integrity, installation, and
   fresh browser quickstarts afterward.
