/**
 * Browser automation for the "Save to PDF" step.
 *
 * This is modeled as an Automa-style linear workflow: each step is a small,
 * named action (new-tab -> set-session -> navigate -> expand -> save-pdf).
 * See examples/automa-workflow.json for the same flow expressed as an Automa
 * visual workflow you can import into the Automa browser extension.
 */

let puppeteerModule;
async function loadPuppeteer() {
  if (!puppeteerModule) {
    try {
      puppeteerModule = (await import('puppeteer')).default;
    } catch (err) {
      throw new Error(
        "puppeteer is not installed. Run 'npm install' before using the 'fetch' command, " +
          'or use the offline \'convert <pdf>\' command instead.\n' +
          `Underlying error: ${err.message}`,
      );
    }
  }
  return puppeteerModule;
}

/**
 * Drive a headless browser to open a LinkedIn profile and export it to PDF.
 *
 * @param {string} profileUrl the public LinkedIn profile URL
 * @param {string} outputPdfPath where to write the generated PDF
 * @param {object} [opts]
 * @param {string} [opts.liAt] the `li_at` session cookie value (auth)
 * @param {boolean} [opts.headless=true] run the browser headless
 * @param {number} [opts.timeout=60000] navigation timeout in ms
 * @returns {Promise<string>} the path to the written PDF
 */
export async function saveProfileToPdf(profileUrl, outputPdfPath, opts = {}) {
  const { liAt, headless = true, timeout = 60_000 } = opts;
  const puppeteer = await loadPuppeteer();

  const browser = await puppeteer.launch({
    headless,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 1696 });
    // A realistic UA avoids LinkedIn's headless-browser challenges, which
    // otherwise stall the page and surface as navigation timeouts.
    await page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
        '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    );

    // Step: set-session — authenticate via the li_at cookie when provided.
    if (liAt) {
      await page.setCookie({
        name: 'li_at',
        value: liAt,
        domain: '.linkedin.com',
        path: '/',
        httpOnly: true,
        secure: true,
      });
    }

    // Step: navigate — load the profile. LinkedIn holds streaming/polling
    // connections open, so the network never goes "idle"; waiting on
    // 'networkidle2' reliably times out even when the page is fully usable.
    // Wait for the DOM instead, then for the profile's main content to render.
    await page.goto(profileUrl, { waitUntil: 'domcontentloaded', timeout });

    if (!isAuthWall(page.url())) {
      // Best-effort wait for the profile body; don't fail the whole run if the
      // selector lags — autoScroll/expand below still trigger lazy content.
      await page.waitForSelector('main', { timeout }).catch(() => {});
    }

    if (isAuthWall(page.url())) {
      throw new Error(
        'LinkedIn redirected to an authentication wall. Provide a valid session ' +
          'with --li-at <cookie> (or the LINKEDIN_LI_AT env var).',
      );
    }

    // Step: expand — scroll the page and click every "see more" toggle so the
    // exported PDF contains the full content of each section.
    await autoScroll(page);
    await expandAllSections(page);

    // Step: save-pdf — render the fully-expanded page to a PDF file.
    await page.pdf({
      path: outputPdfPath,
      format: 'A4',
      printBackground: true,
      margin: { top: '20px', bottom: '20px', left: '20px', right: '20px' },
    });

    return outputPdfPath;
  } finally {
    await browser.close();
  }
}

function isAuthWall(url) {
  return /\/(login|authwall|checkpoint)/.test(url);
}

/** Incrementally scrolls to the bottom to trigger lazy-loaded sections. */
async function autoScroll(page) {
  await page.evaluate(async () => {
    await new Promise((resolve) => {
      let total = 0;
      const step = 400;
      const timer = setInterval(() => {
        window.scrollBy(0, step);
        total += step;
        if (total >= document.body.scrollHeight) {
          clearInterval(timer);
          window.scrollTo(0, 0);
          resolve();
        }
      }, 150);
    });
  });
}

/** Clicks all "see more" / "show all" toggles to reveal collapsed content. */
async function expandAllSections(page) {
  await page.evaluate(() => {
    const wanted = /see more|show all|show more|…more/i;
    const buttons = Array.from(document.querySelectorAll('button, a'));
    for (const btn of buttons) {
      const label = (btn.getAttribute('aria-label') || btn.textContent || '').trim();
      if (wanted.test(label)) {
        try {
          btn.click();
        } catch {
          /* ignore individual click failures */
        }
      }
    }
  });
  // Give expanded content a moment to render before the PDF snapshot.
  await new Promise((resolve) => setTimeout(resolve, 1500));
}
