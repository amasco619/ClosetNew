# R-48b Set 6 preflight and judge run

Preflight passed; **run stopped incomplete after a read-boundary incident**. 36 requests started, 35 responses recorded, 1 request outcome unknown. See r48b-report.md before using these results.

## Inputs and hashes

- Corrected fixture SHA-256: b8c2390322bc7f6f168ca075583df50f6608af54dea0f2f8c2bff5a28506879c (set6-looks-structured-v3_1795891790866.json).
- Previous fixture SHA-256: e4d9c7e663cc497bf5d510fc4e91e3a3cade99e3709b9db262ea4d6761e0a748 (set6-looks-structured_1795787553583.json).
- Exact diff: four leaf changes only: L22 items[0].fabric, L31 items[0].fabric, L32 items[0].fabric and L35 items[0].fabric; each Ankara → Ankara/wax print.
- Draft 3b SHA-256: a170bec37d8a7d565514f7119db46dcae639251cb86d5845d5d28113e9478001.
- Frozen arm-b-v1 SHA-256: e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf.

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

These are the only source facts missing from exported text in both arms. The corrected Ankara/wax-print facts export. Arm F print-colour omissions are intentional because the print-colour switch is OFF; Arm D carries the print-colour answers. No other colour, pattern, sleeve, hem, back/strap, print-colour, brief or constraint fact is missing.

## Configuration

- 42 looks, L01–L42; arms F then D; 84 unique request bodies, built through the production schema, profile constraint normalizer, guard, exporter and body builder.
- Arm F: frozen arm-b-v1, print-colour switch OFF. Arm D: draft 3b, print-colour switch ON.
- Ask schema only when guard.missing maps to a non-empty allowed missing_fact enum. R-46 parser fill, floors N1–N9/R6, R-40 conversion and R-37 predicate are replayed offline. R-37 is evaluated for Arm D but does not suppress its experimental model call.
- All floor switches ON. Temperature 0, minimal thinking, JSON schema, max output 1,024 tokens, 6-second request timeout, 5-second spacing. Requested model gemini-3.5-flash.
- Two serial runs per arm, L01 to L42 in each run: 168 planned calls. Hard caps: 220 judge-generation calls and US$1.00 estimated cost. No cache.
- At the historical standard-rate basis used in prior judge regressions, reserving 1,024 output tokens for every planned request would total US$1.114409. The runner will check before each request that its input plus full output-token reserve cannot push observed estimated spend above US$1.00, and will stop before crossing either cap.
- No database writes, persistent environment edits, prompt or application edits. A whole-repository SHA-256 integrity check may have opened prohibited files; the run was stopped, and compliance with the no-open restriction cannot be certified. No rating text was displayed or sent in judge requests.
