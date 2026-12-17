/**
 * Prepares an uploaded statement file for the Claude API.
 *
 * PDFs are sent as document blocks (the API reads text and layout itself).
 * Spreadsheets and CSV files are converted here, on the server, to plain
 * text with row numbers, so the model can cite where each value came from.
 * Spreadsheet values are taken from the cells themselves (numbers unformatted,
 * so nothing is lost to display rounding).
 *
 * Personal data: contact details have no place in an operating statement, so
 * e-mail addresses, phone numbers and US social security numbers are replaced
 * with a placeholder before the text leaves the server. (A PDF is sent as is;
 * its contents cannot be redacted reliably here.)
 */
import * as XLSX from "xlsx";

export type StatementFileKind = "pdf" | "spreadsheet" | "csv";

export const MAX_STATEMENT_BYTES = 8 * 1024 * 1024;
/** Upper bound on text sent for one spreadsheet/CSV (roughly 100k tokens). */
export const MAX_TEXT_CHARS = 350_000;

export const ACCEPTED_TYPES: Record<string, { kind: StatementFileKind; mime: string }> = {
  pdf: { kind: "pdf", mime: "application/pdf" },
  xlsx: { kind: "spreadsheet", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  xls: { kind: "spreadsheet", mime: "application/vnd.ms-excel" },
  csv: { kind: "csv", mime: "text/csv" },
};

export function fileExtension(name: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(name.trim());
  return m ? m[1]!.toLowerCase() : "";
}

/**
 * Checks the file's leading bytes match its extension, so a renamed file is
 * rejected before it is stored or sent anywhere.
 */
export function sniffMatches(ext: string, bytes: Uint8Array): boolean {
  const starts = (sig: number[]) => sig.every((b, i) => bytes[i] === b);
  switch (ext) {
    case "pdf": return starts([0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
    case "xlsx": return starts([0x50, 0x4b, 0x03, 0x04]); // ZIP
    case "xls": return starts([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]); // OLE2
    case "csv": {
      // Text: no NUL bytes in the first 4 KB.
      const n = Math.min(bytes.length, 4096);
      for (let i = 0; i < n; i++) if (bytes[i] === 0) return false;
      return n > 0;
    }
    default: return false;
  }
}

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE = /(?<![\d,.])(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?![\d,.])/g;
const SSN = /(?<!\d)\d{3}-\d{2}-\d{4}(?!\d)/g;

export function redactContactDetails(text: string): { text: string; count: number } {
  let count = 0;
  const swap = (label: string) => () => { count++; return `[${label} removed]`; };
  const out = text.replace(EMAIL, swap("email")).replace(SSN, swap("id number")).replace(PHONE, swap("phone"));
  return { text: out, count };
}

export interface PreparedText {
  text: string;
  characters: number;
  redactions: number;
  truncated: boolean;
}

function finish(raw: string): PreparedText {
  const { text, count } = redactContactDetails(raw);
  const truncated = text.length > MAX_TEXT_CHARS;
  const body = truncated ? `${text.slice(0, MAX_TEXT_CHARS)}\n[... file truncated: too long to send in full ...]` : text;
  return { text: body, characters: body.length, redactions: count, truncated };
}

function decodeText(bytes: Uint8Array): string {
  const utf8 = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  const text = utf8.includes("�") ? new TextDecoder("windows-1252").decode(bytes) : utf8;
  return text.replace(/^﻿/, "");
}

/** CSV: kept verbatim, one numbered line per row, blank rows dropped. */
export function csvToText(bytes: Uint8Array): PreparedText {
  const lines = decodeText(bytes).split(/\r\n|\n|\r/);
  const out: string[] = [];
  lines.forEach((line, i) => {
    if (line.replace(/[,;\t\s"]/g, "") !== "") out.push(`R${i + 1}: ${line}`);
  });
  if (!out.length) throw new Error("The CSV file has no rows.");
  return finish(out.join("\n"));
}

function cellText(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.v === undefined || cell.v === null || cell.t === "z") return "";
  if (cell.t === "n") return String(cell.v); // raw number, no display rounding
  if (cell.t === "d") return cell.v instanceof Date ? cell.v.toISOString().slice(0, 10) : String(cell.v);
  if (cell.t === "b") return cell.v ? "TRUE" : "FALSE";
  if (cell.t === "e") return cell.w ?? "#ERROR";
  return String(cell.w ?? cell.v).replace(/\s+/g, " ").trim();
}

/** XLSX/XLS: every sheet, every non-empty row, cells separated by " | ". */
export function spreadsheetToText(bytes: Uint8Array): PreparedText {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(bytes, { type: "array", cellDates: true, cellFormula: false, cellHTML: false });
  } catch {
    throw new Error("The spreadsheet could not be read. It may be password-protected or damaged.");
  }
  const parts: string[] = [];
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    if (!ws || !ws["!ref"]) continue;
    const hidden = wb.Workbook?.Sheets?.find((s) => s.name === name)?.Hidden ? " (hidden sheet)" : "";
    const range = XLSX.utils.decode_range(ws["!ref"]);
    const rows: string[] = [];
    for (let r = range.s.r; r <= range.e.r; r++) {
      const cells: string[] = [];
      for (let c = range.s.c; c <= range.e.c; c++) {
        cells.push(cellText(ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined));
      }
      while (cells.length && cells[cells.length - 1] === "") cells.pop();
      if (cells.some((v) => v !== "")) rows.push(`R${r + 1}: ${cells.join(" | ")}`);
    }
    if (rows.length) parts.push(`### Sheet "${name}"${hidden}\n${rows.join("\n")}`);
  }
  if (!parts.length) throw new Error("The spreadsheet has no data.");
  return finish(parts.join("\n\n"));
}
