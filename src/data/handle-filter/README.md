# English handle filter data and policy

`en.js` contains all 449 English entries from `src/data/profane-words.ts` in
@2toad/profanity 3.3.0, pinned to commit
`19d6da192d61bd14544b7e417ea2613a2ba8357f`.

Upstream: https://github.com/2Toad/Profanity
Pinned source: https://raw.githubusercontent.com/2Toad/Profanity/19d6da192d61bd14544b7e417ea2613a2ba8357f/src/data/profane-words.ts
License: MIT, Copyright (c) 2019 2Toad. The complete upstream notice is in
`LICENSE`, downloaded from the same commit. Only the English array was extracted;
entry text and order are unchanged. No upstream filtering code or dependency is used.
To refresh, extract the `en` array from an explicitly approved new pin, retain its
complete license, and rerun the handle tests. Updates are not automatic.

## Bounded matching policy

The approved reports/handle-moderation plan replaces broad substring matching with
exact candidates. The module lowercases input and uses the existing ASCII mapping
0=o, 1=i, 3=e, 4=a, 5=s, 7=t. It checks the full handle, underscore-delimited tokens,
and the underscore-collapsed handle. Each candidate is checked raw, normalized,
and at each possible trailing-decimal-suffix split, raw and normalized.
Removing digits before normalization preserves recognition of `fuck123`; trying
each split also retains the l33t digits in `a55123` -> `a55` -> `ass`.
This is bounded suffix handling, not arbitrary substring matching.
The upstream entries are also compared literally and with the same mapping and
underscore collapse. Spaces, punctuation, wildcards and arbitrary substrings are
not expanded. Upstream multiword entries that have no matching legal handle spelling
therefore do not create new substring rules.

The explicit whole-name allowlist is: Dick, Richard, Peniston, Scunthorpe, Assassin,
Clitheroe, Cockburn, Hancock, Fanny, Willy, Wang, Cox, Gaylord, Hoare. These preserve
common personal/place names and legitimate words. It applies only to a complete
underscore-collapsed raw/normalized handle or its numeric-suffix-trimmed form, not
to a token inside another name. Thus `Dick123` is allowed, but `Dick_fuck` is not.
Scunthorpe, Assassin, Peniston and similar words already avoid false positives
through exact matching; listing them also makes the intended policy explicit.
This narrow exception list deliberately permits ambiguous whole names such as Dick.
There is no general promise to recognize every name or every obfuscated insult.

Syntax (3–16 ASCII letters/digits/underscores) remains the caller's responsibility.
Reserved admin/aerobeat/moderator/official identities are not profanity: keep that
existing identity policy separate when integrating `isOffensiveHandle(name)`.

## Tests

`test/handle-filter.test.js` uses the existing runner's `suite`/`test` exports and
is automatically discovered by `npm test` (`node scripts/run-tests.js`). No runner
or existing test was changed in this slice. Running the full suite requires the
owning service's normal dependencies.
