# PDF Text Extractor: PDF to Markdown and Tables

This PDF text extractor turns PDF links into clean Markdown, ready for RAG, LLM prompts or a CMS, and returns every detected table as JSON rows.

## What people use it for

- **PDF to Markdown** for RAG pipelines and LLM prompts
- **Extract tables from PDF** to JSON, then to Excel or Google Sheets
- **PDF to text** in bulk, page by page, to index or search reports and papers

## What you get

- Headings, paragraphs and lists as Markdown, with words split across lines joined again
- Pages set in **two columns** read in the right order
- **Tables** as Markdown and as JSON rows, including wrapped cells
- Repeated headers, footers and page numbers removed (optional)
- Text page by page if you need to cite page numbers (optional)

## Price

**$0.005 per PDF** of up to 50 pages, then $0.005 for each further block of 50 pages. Failed links and PDFs that are only scans are **not charged**. The run stops at the spending limit you set.

## Input

```json
{ "pdfUrls": [{ "url": "https://example.com/report.pdf" }], "extractTables": true, "splitByPage": false }
```

## Output

One item per PDF:

```json
{
  "url": "https://example.com/invoice.pdf",
  "status": "ok",
  "pageCount": 1,
  "pagesConverted": 1,
  "scannedPages": [],
  "markdown": "# Invoice 2026-114\n\n| Item | Description | Qty | Unit | Total |\n| --- | --- | --- | --- | --- |\n| A-2 | Copper pipe | 12 | 9.50 | 114.00 |",
  "tables": [{ "page": 1, "rows": [["Item", "Description", "Qty", "Unit", "Total"], ["A-2", "Copper pipe", "12", "9.50", "114.00"]] }]
}
```

`status` is `ok`, `needs-ocr` (the pages are images) or `error`, with the reason in `error`. A result over 8 MB is saved in the key-value store, under the name given in `storedInKey`.

## Limits

- **No OCR.** Scanned pages are listed in `scannedPages`, never guessed.
- Tables are found from the position of the text. Clear columns work well. Merged cells, drawings and formulas can come out wrong: check important figures.
- Up to 50 MB per file, 2,000 pages, one password for the whole run.

Only convert files you have the right to use. A PDF that goes wrong? Open an issue with its link and it will be looked at.
