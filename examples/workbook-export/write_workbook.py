"""An optional host writer for GraphSpotlight's machine-mode UTF-8 CSV tables."""

import csv
from io import BytesIO, StringIO
import re

from xlsxwriter import Workbook


MAX_TABLE_BYTES = 1_500_000
MAX_ROWS_PER_SHEET = 2_000
MAX_CELL_UTF16_UNITS = 512
SHEETS = (
    ("Nodes", ("id", "label")),
    ("Edges", ("id", "source", "target", "directed", "label")),
)
# Allow tabs and line feeds in cell content. CRLF table delimiters are parsed
# separately. Reject other control characters that may change across readers.
DISALLOWED_TEXT = re.compile(r"[\x00-\x08\x0b-\x1f\ufffe\uffff]")
# Spreadsheet readers can collapse literal text shaped like an OOXML escape.
OOXML_ESCAPE_PATTERN = re.compile(r"_[xX][0-9a-fA-F]{4}_")


def _read_table(name: str, headers: tuple[str, ...], text: str) -> list[list[str]]:
    if not isinstance(text, str):
        raise ValueError(f"{name} must be CSV text.")
    try:
        if len(text) > MAX_TABLE_BYTES or len(text.encode("utf-8")) > MAX_TABLE_BYTES:
            raise ValueError(f"{name} exceeds {MAX_TABLE_BYTES} UTF-8 bytes.")
    except UnicodeEncodeError as error:
        raise ValueError(f"{name} contains invalid Unicode.") from error

    records = csv.reader(StringIO(text, newline=""), strict=True)
    rows = []
    try:
        if next(records, None) != list(headers):
            raise ValueError(f"{name} requires headers {', '.join(headers)}.")
        for index, fields in enumerate(records, start=2):
            where = f"{name} row {index}"
            if index > MAX_ROWS_PER_SHEET + 1:
                raise ValueError(f"{name} exceeds {MAX_ROWS_PER_SHEET} data rows.")
            if len(fields) != len(headers):
                raise ValueError(f"{where} requires {len(headers)} cells.")
            for column, value in zip(headers, fields):
                if len(value.encode("utf-16-le")) // 2 > MAX_CELL_UTF16_UNITS:
                    raise ValueError(
                        f"{where}, {column} exceeds {MAX_CELL_UTF16_UNITS} UTF-16 units."
                    )
                if DISALLOWED_TEXT.search(value):
                    raise ValueError(f"{where}, {column} contains unsupported cell characters.")
                if OOXML_ESCAPE_PATTERN.search(value):
                    raise ValueError(
                        f"{where}, {column} contains an OOXML escape-shaped sequence. "
                        "Use the two-table CSV export to keep the original text."
                    )
            rows.append(fields)
    except csv.Error as error:
        raise ValueError(f"{name} contains malformed or oversized CSV fields.") from error
    return rows


def _check_ids(sheet: str, rows: list[list[str]]) -> set[str]:
    ids = set()
    for index, row in enumerate(rows, start=2):
        identifier = row[0]
        if not identifier.strip() or identifier in ids:
            raise ValueError(f"{sheet} row {index} needs a unique nonblank ID.")
        ids.add(identifier)
    return ids


def write_workbook(nodes_csv: str, edges_csv: str) -> bytes:
    """Write two successful machine-mode CSV exports to a fresh XLSX in memory."""
    nodes, edges = [
        _read_table(*sheet, text) for sheet, text in zip(SHEETS, (nodes_csv, edges_csv))
    ]
    node_ids = _check_ids("Nodes", nodes)
    _check_ids("Edges", edges)
    for index, (_, source, target, directed, _) in enumerate(edges, start=2):
        if source not in node_ids or target not in node_ids:
            raise ValueError(f"Edges row {index} references a missing node.")
        if directed not in ("true", "false"):
            raise ValueError(f"Edges row {index} requires true or false in directed.")

    output = BytesIO()
    with Workbook(output, {"in_memory": True}) as workbook:
        for (name, headers), records in zip(SHEETS, (nodes, edges)):
            sheet = workbook.add_worksheet(name)
            for row_index, row in enumerate([headers, *records]):
                for col_index, value in enumerate(row):
                    if value and sheet.write_string(row_index, col_index, value) != 0:
                        raise ValueError(f"Could not write {name} row {row_index + 1}.")
    return output.getvalue()
