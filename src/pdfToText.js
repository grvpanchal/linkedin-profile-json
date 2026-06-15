import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

// pdf-parse is CommonJS; import it through createRequire so this stays an ESM module.
const require = createRequire(import.meta.url);

/**
 * Extracts plain text from a PDF file on disk.
 * @param {string} pdfPath absolute or relative path to a .pdf file
 * @returns {Promise<{ text: string, numpages: number, info: object }>}
 */
export async function extractPdfText(pdfPath) {
  const pdfParse = require('pdf-parse');
  const buffer = await readFile(pdfPath);
  const data = await pdfParse(buffer);
  return {
    text: normalizeWhitespace(data.text || ''),
    numpages: data.numpages || 0,
    info: data.info || {},
  };
}

/**
 * Collapses noisy whitespace while preserving line structure, which the
 * section parser relies on. Trailing spaces are trimmed and runs of blank
 * lines are collapsed to a single blank line.
 */
function normalizeWhitespace(text) {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[\t ]+/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
