/**
 * Canonical profile schema.
 *
 * Every profile we fetch is normalized into this exact shape so that the
 * output is structurally consistent regardless of which sections a given
 * profile happens to fill in. Missing data is represented as `null` (for
 * scalars) or `[]` (for collections) — keys are never dropped.
 */

export const SCHEMA_VERSION = '1.0.0';

/** Returns a fresh, empty profile object matching the canonical schema. */
export function emptyProfile() {
  return {
    schemaVersion: SCHEMA_VERSION,
    source: {
      profileUrl: null,
      fetchedAt: null,
      generator: 'linkedin-profile-json',
    },
    basics: {
      name: null,
      headline: null,
      location: null,
      summary: null,
      connections: null,
      followers: null,
    },
    experience: [], // { title, company, employmentType, location, startDate, endDate, duration, description }
    education: [], //   { school, degree, fieldOfStudy, startDate, endDate, grade, description }
    skills: [], //      string
    certifications: [], // { name, issuer, issueDate, expirationDate, credentialId, credentialUrl }
    languages: [], //   { language, proficiency }
    projects: [], //    { name, startDate, endDate, description }
    volunteer: [], //   { role, organization, cause, startDate, endDate, description }
    honors: [], //      { title, issuer, date, description }
    publications: [], //{ title, publisher, date, description }
    raw: {
      text: null, // full extracted PDF text, useful for debugging / re-parsing
    },
  };
}

/**
 * Defensive normalization: takes a partially-filled profile and merges it
 * onto a fresh empty profile, guaranteeing the canonical shape and key order.
 */
export function normalizeProfile(partial = {}) {
  const base = emptyProfile();
  return {
    ...base,
    ...partial,
    source: { ...base.source, ...(partial.source || {}) },
    basics: { ...base.basics, ...(partial.basics || {}) },
    experience: asArray(partial.experience),
    education: asArray(partial.education),
    skills: asArray(partial.skills),
    certifications: asArray(partial.certifications),
    languages: asArray(partial.languages),
    projects: asArray(partial.projects),
    volunteer: asArray(partial.volunteer),
    honors: asArray(partial.honors),
    publications: asArray(partial.publications),
    raw: { ...base.raw, ...(partial.raw || {}) },
  };
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}
