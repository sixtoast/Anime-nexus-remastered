# Lexical inverted-posting retrieval checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/lexical-posting-retrieval`  
**Base:** `6479148fbf5afd82dde64cd230d5ab2de9dfc794`  
**Scope:** Backend local lexical retrieval only. No UI changes.

## Problem

`searchLexical` previously iterated every indexed document for every query, even though BM25 returns a positive score only when a document contains at least one query term.

## Change

- Build a term-to-document inverted posting map while constructing the existing lexical index.
- Preserve full-catalogue document frequencies and average document length for BM25 IDF and length normalisation.
- Union postings for the normalised query terms and score only candidate documents.
- Keep `searchLexical` as a hits-only compatibility wrapper.
- Add `searchLexicalWithDiagnostics` with query-term count, posting visits, candidate-document count and total indexed documents.
- Extend the lexical test with 24 unrelated documents. The query should visit two postings and score two candidate documents in a 27-document index.
- Document the index and diagnostic behaviour.

## Expected complexity

Query scoring is restricted to the union of query-term postings rather than every indexed document. Posting visits can count the same document once per matching term; candidate-document count is deduplicated. BM25 statistics remain global to the full catalogue. No wall-clock performance claim is made.

## Boundaries

- No BM25 formula, token normalisation, evidence provenance, ranking, quotas, UI, provider behaviour or dependencies changed.
- Existing hits-only API remains available.

## Validation

- PR #93 library test workflow `49604526426`: **307 tests / 41 suites / 0 failures**.
- PR #93 quality workflow `49604526944`: artwork-layout tests passed; TypeScript check failed on the same pre-existing unrelated UI error `app/anime/[id]/page.tsx:83` (`ArtworkResolution` union not narrowed to the approved-artwork shape). The UI file was not changed.
- Merged squash commit: `0d99d132b3d58043f7aaf388acbdcbee353b9cd1`.
- Branch reset to the merge commit and compared with `main`: **0 ahead / 0 behind**.
