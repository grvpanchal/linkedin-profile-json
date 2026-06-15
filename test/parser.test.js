import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseProfileText } from '../src/parser.js';
import { emptyProfile, normalizeProfile } from '../src/schema.js';

// A representative sample of text as extracted from a LinkedIn "Save to PDF".
const SAMPLE = `Jane Doe
Senior Software Engineer at Acme Corp
San Francisco Bay Area
500+ connections

Summary
Engineer who builds reliable backend systems.
I care about developer experience.

Experience
Senior Software Engineer
Acme Corp
January 2021 - Present (3 yrs 5 mos)
San Francisco, California
Lead the payments platform team.

Software Engineer
Globex
June 2018 - December 2020 (2 yrs 7 mos)
Remote
Built internal tooling.

Education
Stanford University
Master's degree, Computer Science
2016 - 2018

Top Skills
Node.js • Distributed Systems • Go

Languages
English (Native or Bilingual)
Spanish (Professional Working)

Certifications
AWS Certified Solutions Architect
Amazon Web Services
March 2022
`;

test('parser produces the canonical schema shape', () => {
  const profile = parseProfileText(SAMPLE, { profileUrl: 'https://linkedin.com/in/jane' });
  // Every top-level key from the empty schema must be present.
  for (const key of Object.keys(emptyProfile())) {
    assert.ok(key in profile, `missing key: ${key}`);
  }
});

test('parses basics', () => {
  const { basics } = parseProfileText(SAMPLE);
  assert.equal(basics.name, 'Jane Doe');
  assert.equal(basics.headline, 'Senior Software Engineer at Acme Corp');
  assert.equal(basics.location, 'San Francisco Bay Area');
  assert.equal(basics.connections, '500+');
  assert.match(basics.summary, /reliable backend systems/);
});

test('parses experience with date ranges', () => {
  const { experience } = parseProfileText(SAMPLE);
  assert.equal(experience.length, 2);
  assert.equal(experience[0].title, 'Senior Software Engineer');
  assert.equal(experience[0].company, 'Acme Corp');
  assert.equal(experience[0].startDate, 'January 2021');
  assert.equal(experience[0].endDate, 'Present');
  assert.equal(experience[0].duration, '3 yrs 5 mos');
  assert.equal(experience[0].location, 'San Francisco, California');
});

test('parses education, skills, languages, certifications', () => {
  const p = parseProfileText(SAMPLE);
  assert.equal(p.education[0].school, 'Stanford University');
  assert.equal(p.education[0].degree, "Master's degree");
  assert.equal(p.education[0].fieldOfStudy, 'Computer Science');

  assert.deepEqual(p.skills, ['Node.js', 'Distributed Systems', 'Go']);

  assert.equal(p.languages[0].language, 'English');
  assert.equal(p.languages[0].proficiency, 'Native or Bilingual');

  assert.equal(p.certifications[0].name, 'AWS Certified Solutions Architect');
  assert.equal(p.certifications[0].issuer, 'Amazon Web Services');
  assert.equal(p.certifications[0].issueDate, 'March 2022');
});

test('normalizeProfile guarantees array fields', () => {
  const p = normalizeProfile({ basics: { name: 'X' }, skills: 'not-an-array' });
  assert.deepEqual(p.skills, []);
  assert.equal(p.basics.name, 'X');
  assert.ok(Array.isArray(p.experience));
});
