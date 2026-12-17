# Log: docs

- Branch `docs/docs`, reset to `batch/compiler-rewrite` (91abbdc). No criterion held: all six pages still described the 0.8 Babel plugin.
- Test design: an HTML comment marker before a fence (`<!-- forgetti: react|preact|output|diagnostics -->`). Inputs are compiled. Outputs are compared after `oxfmt` `format()` on both sides, diagnostics as JSON. Every other js/jsx/ts/tsx block must parse with `oxc-parser`, and its value imports from `forgetti` must be exports.
- happy-dom replaces `URL`, so `readFileSync(new URL(...))` fails in this package's tests. The test uses `node:path`.
- First run caught two real drifts (a missing blank line after imports, a TS declaration without `declare`), so the comparison is exact after formatting.
- `unsupported-syntax` is in `BailoutReason` but no phase reports it. Documented as reserved.
- `test/docs` scoped run: 45 tests pass.
