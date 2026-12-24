---
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

**Breaking:** without `onError` in React or an `error` listener in Vue, failures
go to the console and the last valid graph stays. Before, React removed the whole
page. Rejected data no longer clears the filters of the graph that stays.
