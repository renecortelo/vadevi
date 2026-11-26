import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { largeProfile, removeLargeProfile } from "./large-profile";

/**
 * Seeds clearly fictional demonstration data (§22.3).
 *
 * Everything here is invented. Producers are named after the synthetic pattern
 * the tests already use, so nobody can mistake a row for a real winery, and no
 * row resembles a real person, address, or purchase.
 *
 * `--large` adds the large profile (`scripts/large-profile.ts`): 2,000 wines with
 * their tastings, a cellar, a wishlist, prices and events, the heaviest reader
 * the application is built for. With `--email <address>` it goes into that
 * local user's active Space instead of the demonstration one, so it can be
 * browsed after signing in to the local app as them; run it again to replace
 * it, never to add a second copy.
 *
 * This targets the **local** database only. It refuses to run against a remote
 * one, because demonstration data in a real deployment would pollute a Space
 * that people actually use.
 */

const configuration = "wrangler.example.jsonc";
const database = "vadevi-local";

if (process.argv.includes("--remote")) {
  console.error(
    "Demonstration data is local-only. Seeding a deployed database would mix invented rows " +
      "into a Space that people use.",
  );
  process.exit(1);
}

/** Deterministic ULID-shaped identifiers, so re-running replaces rather than duplicates. */
function demoId(suffix: string): string {
  return `01JDEMO${suffix.toUpperCase().padEnd(19, "0").slice(0, 19)}`;
}

const spaceId = demoId("SPACE");
const userId = demoId("USER");
const now = "2026-08-15T12:00:00.000Z";

const wines = [
  {
    country: "ES",
    id: demoId("WINE1"),
    name: "Vinya de Mostra",
    producer: "Celler Sintètic",
    region: "Penedès",
    type: "red",
    vintage: 2021,
  },
  {
    country: "FR",
    id: demoId("WINE2"),
    name: "Cuvée Imaginaire",
    producer: "Domaine Fictif",
    region: "Loire",
    type: "white",
    vintage: 2022,
  },
  {
    country: "IT",
    id: demoId("WINE3"),
    name: "Bianco Inventato",
    producer: "Cantina Esempio",
    region: "Piemonte",
    type: "white",
    vintage: 2020,
  },
  {
    country: "PT",
    id: demoId("WINE4"),
    name: "Tinto Fictício",
    producer: "Quinta Exemplo",
    region: "Douro",
    type: "red",
    vintage: 2019,
  },
];

const notes = [
  { comment: "Bright and direct. Would pour it again.", score: 88, wine: wines[0]! },
  { comment: "Lean, citrus-led, good with the synthetic fish.", score: 84, wine: wines[1]! },
  { comment: "Rounder than expected after an hour open.", score: 90, wine: wines[2]! },
];

function normalize(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("en")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function quote(value: number | string | null): string {
  if (value === null) return "NULL";
  if (typeof value === "number") return String(value);
  return `'${value.replaceAll("'", "''")}'`;
}

const statements = [
  // Re-running replaces the demonstration rows rather than duplicating them;
  // a large profile in the demonstration Space goes first, as it hangs off them.
  ...removeLargeProfile(spaceId),
  `DELETE FROM tasting_notes WHERE space_id = ${quote(spaceId)}`,
  `DELETE FROM wine_records WHERE space_id = ${quote(spaceId)}`,
  `DELETE FROM space_memberships WHERE space_id = ${quote(spaceId)}`,
  `DELETE FROM spaces WHERE id = ${quote(spaceId)}`,
  `DELETE FROM users WHERE id = ${quote(userId)}`,

  `INSERT INTO users (id, firebase_uid, email_normalized, display_name, preferred_locale, active_space_id, created_at, updated_at)
   VALUES (${quote(userId)}, ${quote("demo-firebase-uid")}, ${quote("demo@example.test")},
     ${quote("Demo Taster")}, 'en', ${quote(spaceId)}, ${quote(now)}, ${quote(now)})`,

  `INSERT INTO spaces (id, type, name, default_locale, created_by_user_id, version, created_at, updated_at)
   VALUES (${quote(spaceId)}, 'personal', ${quote("Demonstration Space")}, 'en', ${quote(userId)}, 1, ${quote(now)}, ${quote(now)})`,

  `INSERT INTO space_memberships (space_id, user_id, role, status, joined_at, version, created_at, updated_at)
   VALUES (${quote(spaceId)}, ${quote(userId)}, 'owner', 'active', ${quote(now)}, 1, ${quote(now)}, ${quote(now)})`,

  ...wines.map(
    (wine) => `INSERT INTO wine_records (
      id, space_id, display_name, normalized_name, producer_name, normalized_producer_name,
      vintage_year, non_vintage, wine_type, country_code, normalized_country_code,
      region, normalized_region, identity_status, created_by_user_id, confirmed_by_user_id,
      version, created_at, updated_at
    ) VALUES (
      ${quote(wine.id)}, ${quote(spaceId)}, ${quote(wine.name)}, ${quote(normalize(wine.name))},
      ${quote(wine.producer)}, ${quote(normalize(wine.producer))}, ${wine.vintage}, 0,
      ${quote(wine.type)}, ${quote(wine.country)}, ${quote(wine.country)},
      ${quote(wine.region)}, ${quote(normalize(wine.region))}, 'confirmed',
      ${quote(userId)}, ${quote(userId)}, 1, ${quote(now)}, ${quote(now)}
    )`,
  ),

  ...notes.map(
    (note, index) => `INSERT INTO tasting_notes (
      id, space_id, wine_id, author_user_id, mode, state, tasted_at, score_100,
      sentiment, comment, version, created_at, updated_at
    ) VALUES (
      ${quote(demoId(`NOTE${index + 1}`))}, ${quote(spaceId)}, ${quote(note.wine.id)},
      ${quote(userId)}, 'quick', 'submitted', ${quote(now)}, ${note.score},
      'like', ${quote(note.comment)}, 1, ${quote(now)}, ${quote(now)}
    )`,
  ),
];

function wrangler(...extra: string[]): string {
  return execFileSync(
    "pnpm",
    ["exec", "wrangler", "d1", "execute", database, "--local", "--config", configuration, ...extra],
    { encoding: "utf8", stdio: extra.includes("--json") ? "pipe" : "inherit" },
  );
}

/** The user `--email` names, and their active Space; they must have signed in once. */
function localUser(email: string): { spaceId: string; userId: string } {
  const output = wrangler(
    "--json",
    "--command",
    `SELECT id, active_space_id FROM users WHERE email_normalized = ${quote(email.trim().toLowerCase())}`,
  );
  const rows = (
    JSON.parse(output) as { results: { active_space_id: string | null; id: string }[] }[]
  )[0]?.results;
  const row = rows?.[0];
  if (row === undefined || row.active_space_id === null) {
    console.error(
      `No local user signed in as ${email} with an active Space. Sign in to the local app once first.`,
    );
    process.exit(1);
  }
  return { spaceId: row.active_space_id, userId: row.id };
}

const emailFlag = process.argv.indexOf("--email");
const email = emailFlag === -1 ? undefined : process.argv[emailFlag + 1];
if (email === undefined) {
  console.info(`Seeding ${wines.length} demonstration wines and ${notes.length} notes...`);
  wrangler("--command", statements.join(";\n"));
}

if (process.argv.includes("--large")) {
  const target = email === undefined ? { spaceId, userId } : localUser(email);
  // Three digits from the Space, so two Spaces' profiles never share an id.
  const tag = [...target.spaceId].reduce(
    (sum, character) => (sum * 31 + character.charCodeAt(0)) % 1000,
    7,
  );
  const profile = largeProfile({ ...target, tag });
  const directory = mkdtempSync(path.join(tmpdir(), "vadevi-large-"));
  const file = path.join(directory, "large-profile.sql");
  writeFileSync(
    file,
    [...removeLargeProfile(target.spaceId), ...profile.statements].join(";\n") + ";\n",
  );
  console.info(`Seeding the large profile: ${JSON.stringify(profile.counts)}...`);
  try {
    wrangler("--file", file);
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
}

console.info(
  "Done. Every producer, wine, and note above is invented; none refers to a real winery or person.",
);
