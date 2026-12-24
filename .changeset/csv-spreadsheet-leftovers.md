---
'@graphspotlight/adapter-csv': patch
---

Read CSV files that Excel leaves untidy. A first line such as `sep=;` is skipped when it names the delimiter in use, and rows at the end that hold separators only are ignored. Errors about blank rows, empty columns and a different `sep=` delimiter now say what to change.
