# R-48b artifact guide

Read r48b-complete-report.md for the final continuation outcome.
The earlier stopped report/manifest are historical snapshots, preserved rather than overwritten.
r48b-run.jsonl preserves the original 35 responses; r48b-resume-run.jsonl contains only continuation responses.
r48b-complete-all-attempts.jsonl combines both logs plus the unknown interrupted attempt.
r48b-complete-results.json and r48b-complete-verdicts.csv contain the last attempt per look/arm/run.
r48b-preflight.json and r48b-preflight-table.csv contain the 84-row full preflight.
r48b-complete-manifest.json contains named input/output SHA-256 hashes and the explicit read allowlist.
Raw model text and served model are retained on every recorded provider response; the interrupted provider outcome is unknown.

## Facts the production exporter cannot carry (outside the app fabric vocabulary)
- L04 dress viscose
- L08 stilettos metallic
- L20 clutch beaded
- L20 heels metallic
- L21 clutch beaded
- L21 heels metallic
- L23 flats metallic
- L33 sneakers canvas
- L37 clutch metallic
- L37 heels metallic
- L41 sneakers canvas

Configuration, historical incident, authorised retry, costs and cap accounting are documented in the complete report.
No app or prompt edits, database or environment changes, deployment, scoring or tuning.
