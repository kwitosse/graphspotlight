---
title: Questions Companies Ask Before Using It
description: License, dependencies, SBOM, security, privacy, browsers, accessibility and support of GraphSpotlight, with the proof for each answer.
---

# Questions companies ask

Short answers for a security, legal or architecture review, each with the place
where you can check it. They describe `0.1.0-alpha.10` unless a line says otherwise.

| Question                     | Short answer                                                                                |
| ---------------------------- | ------------------------------------------------------------------------------------------- |
| Is it ready for production?  | It is a public alpha. The API can still change. [Stability](#stability-and-version-1-0)     |
| What does it cost?           | Nothing. MIT license, also in closed-source products. [License](#license)                   |
| Does it send data anywhere?  | No. [Data and privacy](#data-and-privacy)                                                   |
| What do we install with it?  | Up to seven third-party packages, listed in an SBOM. [Dependencies](#dependencies-and-sbom) |
| Which browsers work?         | Chrome and Edge 99, Firefox 125, Safari 16.4, or newer. [Browsers](#browsers)               |
| Is it accessible?            | Partly, with known gaps. [WCAG 2.2 AA](../concepts/wcag.md)                                 |
| Is there a support contract? | No. [Support](#support)                                                                     |

## License

GraphSpotlight's own code is under the
[MIT license](https://github.com/kwitosse/graphspotlight/blob/main/LICENSE).
There is no license key, no domain list and no watermark. Third-party packages keep
their own licenses. In the SBOM these are MIT, ISC and Apache-2.0.

The optional ELK layout needs `elkjs`, which you install yourself. It is licensed
under EPL-2.0 or GPL-3.0-or-later, so have it reviewed separately.

## Data and privacy

The packages draw data that your app passes to them. They contain no telemetry, no
analytics and no call to a server of ours. They do not set cookies or use browser
storage. A search for `fetch`, `XMLHttpRequest`, `sendBeacon`, `localStorage` and
similar calls in the package sources finds none.

The browser does load what your own data names, such as the URL of a node image or
the tiles of a map provider.

## Dependencies and SBOM

Each release gets a software bill of materials in CycloneDX 1.6 format, starting
with `0.1.0-alpha.5`. It names every GraphSpotlight package and every third-party
package they need, with version, license and SHA-512 hash:
[SBOM files](https://github.com/kwitosse/graphspotlight/tree/main/release/sbom).

The third-party versions are the ones a release was built and tested with. Your
install can pick newer ones within the allowed ranges. For the exact list in your
app, run this in your project:

```sh
npm sbom --sbom-format cyclonedx --omit dev
```

Frameworks and tools such as React, Vue, MapLibre and Playwright are peer
dependencies. You choose their version, so the SBOM only records the allowed range.

## Where a package comes from

GitHub Actions builds and publishes the packages from a commit on `main`, without a
stored npm token. npm shows that commit under **Provenance** on each package page.
To check the signatures and the provenance of what you installed:

```sh
npm audit signatures
```

The packages have no install scripts.

## Security

- [Report a vulnerability](https://github.com/kwitosse/graphspotlight/blob/main/SECURITY.md)
  in private. There is no guaranteed response time.
- The code runs under a strict [Content Security Policy](../getting-started/isolated-consumers.md#assets-base-paths-and-csp).
  It uses no `eval`.
- Labels and tooltip texts are drawn as text, never as HTML. Content that your own
  code puts into HTML nodes is yours to escape.
- There has been no external security audit.

## Browsers

| Browser         | Oldest version | How we know                                                                     |
| --------------- | -------------- | ------------------------------------------------------------------------------- |
| Chrome and Edge | 99             | Checked in Chromium 99: layout, click, drag, keyboard, WebGL and PNG export     |
| Firefox         | 125            | From the browser functions the code uses. We did not run this version           |
| Safari          | 16.4           | From the browser functions the code uses. We did not run this version or Safari |

In Chromium 98 a graph with a minimap no longer draws. The Firefox limit comes from
labels with a maximum width. The packages use ES2022 syntax, and a bundler can translate the syntax for
older browsers but does not add missing browser functions.

The browser tests of this website run in Chromium 149, Firefox 151 and WebKit 26.5.
WebKit is the engine of Safari, but this is its Linux build and not Safari itself.
Phones and tablets are only simulated. Test the browsers and devices that your
users have. Optional packages can need more, for example a MapLibre version with its
own limits.

## Stability and version 1.0

Every version so far is an alpha, and a new one can contain breaking changes. The
release notes list them. Pin an exact version. Fixes come with the next version,
and older alpha versions have not received any.

[What is still open before version 1.0](../versioning.md#before-version-1-0) lists
the missing work. There is no date.

## Accessibility

[Accessibility and WCAG 2.2 AA](../concepts/wcag.md) goes through the criteria one
by one: what we tested, what your app has to add and what is missing. It is a
self-assessment and not a certificate.

## Support

There is no support contract, no paid support and no promised response time. You can
[report a problem](https://github.com/kwitosse/graphspotlight/issues) or ask in
[GitHub Discussions](https://github.com/kwitosse/graphspotlight/discussions). The
project is small and has one maintainer. The MIT license lets you fix and keep your
own copy at any time.

If you need a contract with a vendor, look at the commercial libraries in our
[comparison](../compare/index.md).
