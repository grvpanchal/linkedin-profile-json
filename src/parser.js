import { emptyProfile } from './schema.js';

/**
 * Section headers as they appear in LinkedIn's "Save to PDF" export.
 * Each canonical key maps to the header variants we may encounter.
 */
const SECTION_HEADERS = {
  summary: ['summary', 'about'],
  experience: ['experience', 'work experience'],
  education: ['education'],
  skills: ['top skills', 'skills'],
  languages: ['languages'],
  certifications: ['certifications', 'licenses & certifications', 'licenses and certifications'],
  honors: ['honors-awards', 'honors & awards', 'honors and awards', 'honors'],
  projects: ['projects'],
  volunteer: ['volunteer experience', 'volunteering', 'volunteer'],
  publications: ['publications'],
  contact: ['contact'],
};

// Month names used to anchor date detection.
const MONTHS =
  '(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)';

// A single date token like "January 2020", "2020", or "Present".
const DATE_TOKEN = `(?:${MONTHS}\\s+\\d{4}|\\d{4}|Present|present)`;

// A date range such as "January 2020 - Present (3 yrs 2 mos)".
const DATE_RANGE_RE = new RegExp(
  `^(${DATE_TOKEN})\\s*[-–—to]+\\s*(${DATE_TOKEN})(?:\\s*\\(([^)]+)\\))?$`,
);

/**
 * Parse extracted PDF text into the canonical profile schema.
 * @param {string} text full text extracted from the profile PDF
 * @param {{ profileUrl?: string, fetchedAt?: string }} [meta]
 * @returns {object} a canonical profile object
 */
export function parseProfileText(text, meta = {}) {
  const profile = emptyProfile();
  profile.source.profileUrl = meta.profileUrl ?? null;
  profile.source.fetchedAt = meta.fetchedAt ?? new Date().toISOString();
  profile.raw.text = text;

  const lines = text.split('\n').map((l) => l.trim());
  const { header, sections } = splitIntoSections(lines);

  parseHeader(header, profile);

  if (sections.summary) {
    profile.basics.summary = joinBlock(sections.summary) || null;
  }
  if (sections.experience) profile.experience = parseExperience(sections.experience);
  if (sections.education) profile.education = parseEducation(sections.education);
  if (sections.skills) profile.skills = parseList(sections.skills);
  if (sections.languages) profile.languages = parseLanguages(sections.languages);
  if (sections.certifications) profile.certifications = parseCertifications(sections.certifications);
  if (sections.honors) profile.honors = parseHonors(sections.honors);
  if (sections.projects) profile.projects = parseProjects(sections.projects);
  if (sections.volunteer) profile.volunteer = parseVolunteer(sections.volunteer);
  if (sections.publications) profile.publications = parsePublications(sections.publications);

  return profile;
}

/* ------------------------------------------------------------------ */
/* Section splitting                                                   */
/* ------------------------------------------------------------------ */

/** Returns the canonical section key for a line, or null if it isn't a header. */
function matchHeader(line) {
  const normalized = line.toLowerCase().replace(/[:]+$/, '').trim();
  for (const [key, variants] of Object.entries(SECTION_HEADERS)) {
    if (variants.includes(normalized)) return key;
  }
  return null;
}

/**
 * Partitions lines into a leading header block (everything before the first
 * recognized section) and a map of canonical-section-key -> lines.
 */
function splitIntoSections(lines) {
  const header = [];
  const sections = {};
  let current = null;

  for (const line of lines) {
    const key = matchHeader(line);
    if (key) {
      current = key;
      if (!sections[current]) sections[current] = [];
      continue;
    }
    if (current) {
      sections[current].push(line);
    } else {
      header.push(line);
    }
  }
  return { header, sections };
}

/* ------------------------------------------------------------------ */
/* Header (name / headline / location / connections)                   */
/* ------------------------------------------------------------------ */

function parseHeader(headerLines, profile) {
  const lines = headerLines.filter(Boolean);
  if (lines.length === 0) return;

  // The first substantive line is the name in LinkedIn PDF exports.
  profile.basics.name = lines[0] || null;
  if (lines[1] && !isMeta(lines[1])) profile.basics.headline = lines[1];

  for (const line of lines) {
    const conn = line.match(/([\d,]+\+?)\s+connections?/i);
    if (conn) profile.basics.connections = conn[1];
    const foll = line.match(/([\d,]+\+?)\s+followers?/i);
    if (foll) profile.basics.followers = foll[1];
    if (!profile.basics.location && isLocationLine(line)) {
      profile.basics.location = line;
    }
  }
}

function isMeta(line) {
  return /connections?|followers?/i.test(line);
}

function isLocationLine(line) {
  // A location is short, free of sentence punctuation, and either contains a
  // comma (City, Region) or a recognizable place/work-arrangement keyword.
  if (!line || isMeta(line)) return false;
  if (line.length > 80) return false;
  if (/[.!?]$/.test(line)) return false; // looks like a sentence, not a place
  if (/^(Remote|Hybrid|On-site|Onsite)\b/i.test(line)) return true;
  if (/,/.test(line)) return true;
  return /\b(Area|Region|Greater|Metropolitan|United States|United Kingdom|India|Kingdom|California|New York|London)\b/i.test(
    line,
  );
}

/* ------------------------------------------------------------------ */
/* Experience                                                          */
/* ------------------------------------------------------------------ */

function parseExperience(lines) {
  const blocks = splitEntries(lines);
  return blocks.map((block) => {
    const entry = {
      title: null,
      company: null,
      employmentType: null,
      location: null,
      startDate: null,
      endDate: null,
      duration: null,
      description: null,
    };
    const rest = [];
    for (const line of block) {
      const range = parseDateRange(line);
      if (range && !entry.startDate) {
        entry.startDate = range.start;
        entry.endDate = range.end;
        entry.duration = range.duration;
        continue;
      }
      rest.push(line);
    }
    // LinkedIn export convention (dates removed): title, company, [location], description.
    if (rest[0]) entry.title = rest.shift();
    if (rest[0]) entry.company = rest.shift();
    if (rest.length && isLocationLine(rest[0])) entry.location = rest.shift();
    if (rest.length) entry.description = rest.join('\n');
    return entry;
  });
}

/* ------------------------------------------------------------------ */
/* Education                                                           */
/* ------------------------------------------------------------------ */

function parseEducation(lines) {
  const blocks = splitEntries(lines);
  return blocks.map((block) => {
    const entry = {
      school: null,
      degree: null,
      fieldOfStudy: null,
      startDate: null,
      endDate: null,
      grade: null,
      description: null,
    };
    const rest = [];
    for (const line of block) {
      const range = parseDateRange(line);
      if (range && !entry.startDate) {
        entry.startDate = range.start;
        entry.endDate = range.end;
        continue;
      }
      rest.push(line);
    }
    if (rest[0]) entry.school = rest.shift();
    if (rest[0]) {
      // "Bachelor's degree, Computer Science" -> degree + fieldOfStudy
      const [degree, ...field] = rest.shift().split(/,\s*/);
      entry.degree = degree || null;
      if (field.length) entry.fieldOfStudy = field.join(', ');
    }
    if (rest.length) entry.description = rest.join('\n');
    return entry;
  });
}

/* ------------------------------------------------------------------ */
/* Simpler list-style sections                                         */
/* ------------------------------------------------------------------ */

function parseList(lines) {
  return lines
    .flatMap((line) => line.split(/[•·|]/))
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseLanguages(lines) {
  return lines.filter(Boolean).map((line) => {
    const m = line.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    if (m) return { language: m[1].trim(), proficiency: m[2].trim() };
    // "English — Native" or "English: Native"
    const m2 = line.match(/^(.+?)\s*[-–—:]\s*(.+)$/);
    if (m2) return { language: m2[1].trim(), proficiency: m2[2].trim() };
    return { language: line.trim(), proficiency: null };
  });
}

function parseCertifications(lines) {
  const blocks = splitEntries(lines);
  return blocks.map((block) => ({
    name: block[0] || null,
    issuer: block[1] && !parseDateRange(block[1]) ? block[1] : null,
    issueDate: findDate(block),
    expirationDate: null,
    credentialId: findValue(block, /credential id[:\s]+(.+)/i),
    credentialUrl: findValue(block, /(https?:\/\/\S+)/i),
  }));
}

function parseHonors(lines) {
  const blocks = splitEntries(lines);
  return blocks.map((block) => ({
    title: block[0] || null,
    issuer: block[1] && !parseDateRange(block[1]) ? block[1] : null,
    date: findDate(block),
    description: block.slice(2).join('\n') || null,
  }));
}

function parseProjects(lines) {
  const blocks = splitEntries(lines);
  return blocks.map((block) => {
    const range = block.map(parseDateRange).find(Boolean);
    return {
      name: block[0] || null,
      startDate: range ? range.start : null,
      endDate: range ? range.end : null,
      description: block.filter((l) => !parseDateRange(l)).slice(1).join('\n') || null,
    };
  });
}

function parseVolunteer(lines) {
  const blocks = splitEntries(lines);
  return blocks.map((block) => {
    const range = block.map(parseDateRange).find(Boolean);
    return {
      role: block[0] || null,
      organization: block[1] && !parseDateRange(block[1]) ? block[1] : null,
      cause: null,
      startDate: range ? range.start : null,
      endDate: range ? range.end : null,
      description: block.slice(2).filter((l) => !parseDateRange(l)).join('\n') || null,
    };
  });
}

function parsePublications(lines) {
  const blocks = splitEntries(lines);
  return blocks.map((block) => ({
    title: block[0] || null,
    publisher: block[1] && !parseDateRange(block[1]) ? block[1] : null,
    date: findDate(block),
    description: block.slice(2).join('\n') || null,
  }));
}

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

/**
 * Splits a section's lines into entry blocks. Blank lines are treated as
 * entry separators; if a section has no blank lines, the whole section is
 * returned as a single block.
 */
function splitEntries(lines) {
  const blocks = [];
  let current = [];
  for (const line of lines) {
    if (line === '') {
      if (current.length) {
        blocks.push(current);
        current = [];
      }
    } else {
      current.push(line);
    }
  }
  if (current.length) blocks.push(current);
  return blocks;
}

function joinBlock(lines) {
  return lines.filter(Boolean).join('\n').trim();
}

/** Parses a date-range line into { start, end, duration } or null. */
function parseDateRange(line) {
  const m = line.match(DATE_RANGE_RE);
  if (!m) return null;
  return {
    start: m[1].trim(),
    end: /present/i.test(m[2]) ? 'Present' : m[2].trim(),
    duration: m[3] ? m[3].trim() : null,
  };
}

/** Finds the first standalone date token in a block of lines. */
function findDate(lines) {
  const single = new RegExp(`^${DATE_TOKEN}$`);
  for (const line of lines) {
    if (single.test(line.trim())) return line.trim();
    const range = parseDateRange(line);
    if (range) return range.start;
  }
  return null;
}

function findValue(lines, re) {
  for (const line of lines) {
    const m = line.match(re);
    if (m) return m[1].trim();
  }
  return null;
}
