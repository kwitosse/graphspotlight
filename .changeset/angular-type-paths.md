---
'@graphspotlight/angular': patch
---

The types of `nodeTime` and `edgeTime` in `graphspotlight-timeline` name the published packages. Until now, TypeScript could not find them in an app and reported an error unless `skipLibCheck` was on.
