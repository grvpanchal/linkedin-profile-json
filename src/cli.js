#!/usr/bin/env node
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { Command } from 'commander';
import { saveProfileToPdf } from './automation.js';
import { extractPdfText } from './pdfToText.js';
import { parseProfileText } from './parser.js';
import { SCHEMA_VERSION } from './schema.js';

const program = new Command();

program
  .name('linkedin-profile-json')
  .description(
    'Automate "Save to PDF" for a LinkedIn profile URL and convert it into structurally consistent JSON.',
  )
  .version(SCHEMA_VERSION);

program
  .command('fetch')
  .description('Full pipeline: open a profile URL, save it to PDF, then convert to JSON.')
  .argument('<url>', 'LinkedIn profile URL')
  .option('-o, --out <file>', 'output JSON file path', 'profile.json')
  .option('-p, --pdf <file>', 'where to keep the intermediate PDF', 'profile.pdf')
  .option('--li-at <cookie>', 'LinkedIn li_at session cookie (defaults to $LINKEDIN_LI_AT)')
  .option('--no-headless', 'run the browser with a visible window')
  .option('--keep-raw', 'keep the raw extracted text in the JSON output', false)
  .action(async (url, options) => {
    const liAt = options.liAt || process.env.LINKEDIN_LI_AT || null;
    const pdfPath = resolve(options.pdf);

    log(`Saving profile to PDF: ${url}`);
    await saveProfileToPdf(url, pdfPath, { liAt, headless: options.headless });
    log(`PDF written: ${pdfPath}`);

    const { text } = await extractPdfText(pdfPath);
    const profile = parseProfileText(text, { profileUrl: url });
    await writeJson(options.out, profile, options.keepRaw);
    log(`JSON written: ${resolve(options.out)}`);
  });

program
  .command('convert')
  .description('Offline: convert an already-saved profile PDF into JSON.')
  .argument('<pdf>', 'path to a profile PDF')
  .option('-o, --out <file>', 'output JSON file path (default: stdout)')
  .option('-u, --url <url>', 'profile URL to record in the JSON source metadata')
  .option('--keep-raw', 'keep the raw extracted text in the JSON output', false)
  .action(async (pdf, options) => {
    const { text } = await extractPdfText(resolve(pdf));
    const profile = parseProfileText(text, { profileUrl: options.url || null });
    if (options.out) {
      await writeJson(options.out, profile, options.keepRaw);
      log(`JSON written: ${resolve(options.out)}`);
    } else {
      if (!options.keepRaw) profile.raw.text = null;
      process.stdout.write(`${JSON.stringify(profile, null, 2)}\n`);
    }
  });

program.parseAsync(process.argv).catch((err) => {
  console.error(`\nError: ${err.message}`);
  process.exitCode = 1;
});

/* ------------------------------------------------------------------ */

async function writeJson(outPath, profile, keepRaw) {
  if (!keepRaw) profile.raw.text = null;
  const target = resolve(outPath);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, `${JSON.stringify(profile, null, 2)}\n`, 'utf8');
}

function log(message) {
  console.error(message); // logs go to stderr so stdout stays clean for JSON
}
