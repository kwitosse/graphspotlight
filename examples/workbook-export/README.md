# Export node and edge tables into a workbook

Keep the [two-table CSV export](../../docs/guides/csv-import.md#export-two-csv-tables)
as the supported SDK route. Use this optional Python host recipe when a
recipient needs the two tables in a single workbook. It reuses the existing
graph selection, validation and ID assignment of `serializeCsvGraph` and
writes an ordinary `.xlsx` with an independent writer. The recipe adds no SDK
dependency or public API.

## Workbook contract

Pass both successful `serializeCsvGraph` tables with the default comma
delimiter and default machine mode. The SDK's spreadsheet-safe CSV mode is
for direct CSV delivery and can add apostrophes to values. Keep the
machine-mode text internal to the host conversion.

| Sheet | Columns in order                              |
| ----- | --------------------------------------------- |
| Nodes | `id`, `label`                                 |
| Edges | `id`, `source`, `target`, `directed`, `label` |

Every populated cell is written with XlsxWriter's [`write_string`](https://xlsxwriter.readthedocs.io/worksheet.html#worksheet-write-string).
IDs such as `001` and `1` stay distinct. Formula-looking text, URL text,
Unicode, embedded commas, quotes and line feeds stay literal. Direction
is the text `true` or `false`. Missing and empty labels share a blank cell,
as they do in the existing CSV export. The workbook carries the same
projection as CSV, so positions, attributes and application data fall
outside the recipe. See the CSV guide for numeric and generated IDs.

The limits are 1,500,000 UTF-8 bytes and 2,000 data rows per sheet, with
512 UTF-16 units per cell. The writer checks the fixed headers, row width,
unique nonblank IDs, endpoints and direction before producing bytes. Cell
text can include tabs and line feeds. Other C0 controls, including carriage
returns inside cells, are rejected. A literal `_xHHHH_` or `_XHHHH_` with
four hexadecimal digits anywhere in a cell is rejected because readers can
change the text. The error names the sheet, record row and column before any
workbook is created. Use the two-table CSV route for these values. Input files
and workbook templates fall outside the contract. Apply transport-level bounds
before loading text from a request. A successful response carries only the
generated workbook.

## Copy the recipe

Copy `write_workbook.py` to a Python 3.10+ host and install the optional
writer with `python -m pip install XlsxWriter==3.2.9`. After your SDK caller
has checked `exported.ok`, pass `exported.nodes.text` and
`exported.edges.text` to the Python host as `nodes_csv` and `edges_csv`.

```py
from write_workbook import write_workbook

payload = write_workbook(nodes_csv, edges_csv)
```

Return `payload` as `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`
or write it to a new host-owned `.xlsx` file. Keep the repository's complete
[MIT license](../../LICENSE) with copies of `write_workbook.py`.

The optional dependency is [XlsxWriter 3.2.9](https://pypi.org/project/xlsxwriter/3.2.9/),
BSD-2-Clause with no runtime dependencies and a 175,315-byte universal wheel.
If you redistribute XlsxWriter with the host, include its complete
[BSD-2-Clause notice](https://xlsxwriter.readthedocs.io/license.html) separately.

## Reproduce the evidence

Run this from an installed SDK checkout. The pinned verification environment
also has [openpyxl 3.1.5](https://pypi.org/project/openpyxl/3.1.5/) and
[et-xmlfile 2.0.0](https://pypi.org/project/et-xmlfile/2.0.0/), both MIT.
These reader dependencies are only for inspecting the generated fixture.

```sh
python -m venv /tmp/graphspotlight-workbook-check
/tmp/graphspotlight-workbook-check/bin/python -m pip install \
  --only-binary=:all: --require-hashes -r examples/workbook-export/requirements-check.txt
WORKBOOK_PYTHON=/tmp/graphspotlight-workbook-check/bin/python \
  node scripts/check-workbook-export-consumer.mjs --office-smoke
```

The check installs SDK tarballs outside the checkout, verifies both names
and exact strings with openpyxl, inspects OOXML for text cells and absence
of formulas and external relationships, and reimports both tables through
the public CSV adapter. It checks rejection of escape-shaped text before a
workbook can be created. `--office-smoke` requires LibreOffice `soffice` on
`PATH`. It opens and saves the synthetic workbook in an isolated Calc
profile and repeats the same checks on the saved XLSX. Omit the flag to
run the reader and graph checks alone. This is a Calc compatibility check.
Microsoft Excel compatibility still needs a smoke test with the pilot's
target Excel version.

Revisit broader support when a pilot needs one workbook and the two CSVs
cause measurable work or lose important spreadsheet text semantics. Test the
target spreadsheet application's open, save and graph reimport flow with
the actual delivery constraints before making a product compatibility claim.
