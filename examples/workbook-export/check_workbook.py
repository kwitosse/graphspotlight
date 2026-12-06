"""Read only the synthetic workbook written during this check."""

import argparse
import csv
from importlib.metadata import version
from io import StringIO
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from unittest.mock import patch
from xml.etree import ElementTree
from zipfile import ZipFile

from openpyxl import load_workbook

from write_workbook import MAX_ROWS_PER_SHEET, MAX_TABLE_BYTES, write_workbook


def read_tables(path: Path) -> tuple[list[list[str]], list[list[str]]]:
    workbook = load_workbook(path, data_only=False, keep_links=False)
    try:
        assert workbook.sheetnames == ["Nodes", "Edges"], workbook.sheetnames
        result = []
        for name in workbook.sheetnames:
            rows = []
            for row in workbook[name].iter_rows():
                cells = []
                for cell in row:
                    assert cell.hyperlink is None, cell.coordinate
                    if cell.value is not None:
                        assert cell.data_type == "s", (name, cell.coordinate, cell.data_type)
                    cells.append(cell.value if cell.value is not None else "")
                rows.append(cells)
            result.append(rows)
        return tuple(result)
    finally:
        workbook.close()


def inspect_ooxml(path: Path) -> None:
    ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    with ZipFile(path) as workbook:
        names = workbook.namelist()
        assert not any("externalLinks/" in name or "vbaProject" in name for name in names)
        for name in names:
            if name.endswith(".rels"):
                assert not any(
                    elem.get("TargetMode") == "External"
                    for elem in ElementTree.fromstring(workbook.read(name))
                ), name
            if name.startswith("xl/worksheets/sheet") and name.endswith(".xml"):
                sheet = ElementTree.fromstring(workbook.read(name))
                assert sheet.find(f".//{ns}f") is None, name
                assert sheet.find(f".//{ns}hyperlink") is None, name
                for cell in sheet.iter(f"{ns}c"):
                    # Some apps serialize empty cells as formatted blanks.
                    if cell.find(f"{ns}v") is not None or cell.find(f"{ns}is") is not None:
                        assert cell.get("t") in {"s", "inlineStr"}, (name, cell.attrib)


def check_limits() -> None:
    nodes = "id,label\r\n001,\r\n"
    edges = "id,source,target,directed,label\r\n"
    node_header = "id,label\r\n"
    cases = [
        ("", edges, "headers"),
        (nodes + "002\r\n", edges, "requires 2 cells"),
        (nodes + '002,"unfinished', edges, "malformed"),
        (nodes + "001,Other\r\n", edges, "unique nonblank ID"),
        (nodes, edges + "e1,,001,true,\r\n", "missing node"),
        (nodes, edges + "e1,001,001,maybe,\r\n", "true or false"),
        (nodes + "002,bad\x00text\r\n", edges, "unsupported cell characters"),
        (nodes + "002,\ud800\r\n", edges, "invalid Unicode"),
        (node_header + "002," + "🧭" * 257, edges, "512 UTF-16"),
        (node_header + "ä" * MAX_TABLE_BYTES, edges, "UTF-8 bytes"),
        (node_header + "001,\r\n" * (MAX_ROWS_PER_SHEET + 1), edges, "2000 data rows"),
    ]
    for bad_nodes, bad_edges, expected in cases:
        try:
            write_workbook(bad_nodes, bad_edges)
        except ValueError as error:
            assert expected in str(error), (expected, str(error))
        else:
            raise AssertionError(f"The writer should reject input with {expected}.")
    assert write_workbook(node_header + "002," + "🧭" * 256, edges)


def check_escape_rejection() -> None:
    node_header = "id,label\r\n"
    nodes = node_header + '001,"first line\nsecond line"\r\n'
    edges = "id,source,target,directed,label\r\n"
    cases = [
        (
            node_header + "_x005F_x005F_,\r\n_x005F_,\r\n_,\r\n",
            edges,
            "Nodes row 2, id",
        ),
        (node_header + "_x005F_,\r\n_,\r\n", edges, "Nodes row 2, id"),
        (nodes + '002,"prefix _X00aF_ suffix"\r\n', edges, "Nodes row 3, label"),
        (nodes, edges + "e_x0041_,001,001,true,\r\n", "Edges row 2, id"),
        (nodes, edges + "e1,_x0041_,001,true,\r\n", "Edges row 2, source"),
        (nodes, edges + "e1,001,_x0041_,true,\r\n", "Edges row 2, target"),
        (nodes, edges + "e1,001,001,true_x0041_,\r\n", "Edges row 2, directed"),
        (nodes, edges + "e1,001,001,true,prefix _x0041_\r\n", "Edges row 2, label"),
    ]
    with patch(
        "write_workbook.Workbook",
        side_effect=AssertionError("Workbook was constructed for rejected input."),
    ):
        for bad_nodes, bad_edges, location in cases:
            try:
                write_workbook(bad_nodes, bad_edges)
            except ValueError as error:
                expected = f"{location} contains an OOXML escape-shaped sequence."
                assert str(error).startswith(expected), error
                assert "CSV export" in str(error), error
            else:
                raise AssertionError(f"The writer should reject {location}.")
    print(f"Rejected {len(cases)} OOXML escape cases before creating a workbook.")


def calc_round_trip(original: Path, temp: Path) -> Path:
    out = temp / "calc"
    out.mkdir()
    print(subprocess.check_output(["soffice", "--version"], text=True, timeout=20).strip())
    # The isolated profile prevents an existing desktop session taking over.
    command = [
        "soffice", f"-env:UserInstallation={(temp / 'profile').as_uri()}",
        "--headless", "--convert-to", "xlsx:Calc MS Excel 2007 XML",
        "--outdir", str(out), str(original),
    ]
    result = subprocess.run(command, capture_output=True, text=True, check=True, timeout=120)
    converted = out / original.name
    assert converted.is_file(), result.stdout + result.stderr
    return converted


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--office-smoke", action="store_true")
    args = parser.parse_args()
    assert (version("XlsxWriter"), version("openpyxl"), version("et-xmlfile")) == (
        "3.2.9", "3.1.5", "2.0.0"
    )
    tables = tuple(Path(name).read_bytes().decode("utf-8") for name in ("nodes.csv", "edges.csv"))
    expected = tuple(list(csv.reader(StringIO(text, newline=""))) for text in tables)
    check_limits()
    check_escape_rejection()
    with TemporaryDirectory(prefix="workbook-export-") as directory:
        temp = Path(directory).resolve()
        empty = temp / "empty.xlsx"
        empty.write_bytes(write_workbook("id,label\r\n", "id,source,target,directed,label\r\n"))
        assert read_tables(empty) == (expected[0][:1], expected[1][:1])
        book = temp / "synthetic.xlsx"
        book.write_bytes(write_workbook(*tables))
        inspect_ooxml(book)
        assert read_tables(book) == expected
        if args.office_smoke:
            book = calc_round_trip(book, temp)
            inspect_ooxml(book)
        actual = read_tables(book)
        assert actual == expected, actual
        for name, rows in zip(("nodes", "edges"), actual):
            with Path(f"reimport-{name}.csv").open("w", encoding="utf-8", newline="") as output:
                csv.writer(output).writerows(rows)
    print("Checked workbook limits, text cells, OOXML and independent openpyxl reimport.")


if __name__ == "__main__":
    main()
