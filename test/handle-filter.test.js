// @ts-check
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { isOffensiveHandle } from "../src/domain/handle-filter.js";
import english from "../src/data/handle-filter/en.js";

suite("handle-filter");

/** @param {string[]} names @param {boolean} expected */
function check(names, expected) {
  for (const name of names) assert.equal(isOffensiveHandle(name), expected, name);
}

test("uses the actual pinned English list, including entries absent from the old filter", () => {
  assert.equal(english.length, 449);
  assert.equal(new Set(english).size, 449);
  for (const word of ["bellend", "bollock", "arse", "fuck", "carpet muncher"]) {
    assert.ok(english.includes(word), word);
  }
  check(["bellend", "bollock", "arse", "FUCK", "shit", "bitch", "cunt", "nigger", "nazi", "asshole", "porn"], true);
});

test("matches exact underscore tokens and collapsed full handles", () => {
  check(["runner_fuck", "shit_runner", "runner_bitch_2", "f_u_c_k", "s_h_i_t", "b_i_t_c_h", "a_s_s", "blow_job"], true);
});

test("retains the existing l33t mapping without losing raw trailing digits", () => {
  check(["5h1t", "sh1t", "b17ch", "c0ck", "f4g", "n1gg3r", "4r5e", "p0rn", "a55"], true);
  check(["fuck123", "fuck013457", "fuck2026", "fuck99", "f_u_c_k123", "sh1t123", "b17ch_2026", "p0rn7", "a55123"], true);
});

test("preserves common whole names and their underscore, l33t and numeric forms", () => {
  check(["Dick", "Richard", "Peniston", "Fanny", "Willy", "Wang", "Cox", "Gaylord", "Hoare", "Cockburn", "Hancock", "Clitheroe", "D1ck", "Dick123", "D_i_c_k_2026", "Fanny7", "Richard2026", "Peniston123"], false);
  check(["Dick_fuck", "Willy_shit", "Fanny_bitch"], true);
});

test("does not mistake legitimate substrings for profanity", () => {
  check(["Scunthorpe", "Scunthorpe123", "assassin", "assassin2026", "classical", "Cassidy", "Dickinson", "Dickson", "Dickens", "Penistone", "cocktail", "scunthorpe_club", "cumulative", "analyst", "sexton", "sussex", "therapist", "grape", "grapefruit", "hello_runner", "athlete123"], false);
});

test("is not a fuzzy filter or reserved-identity policy", () => {
  // Neither an unlisted glued substring nor a foreign-language-only entry is expanded.
  check(["xxfuckxx", "shitake", "merde", "admin", "aerobeat", "moderator", "official"], false);
});
