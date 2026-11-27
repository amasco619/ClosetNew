# R-48 Set 6 evaluation

Configuration is fixed to: 42 looks L01–L42; requested gemini-3.5-flash; two serial runs per arm; arms F then D; 5-second minimum between generation-request starts; temperature 0; minimal thinking; JSON response schema; max output 1,024 tokens; 6-second request timeout.

Arm F uses frozen arm-b-v1 (e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf) with print-colour switch OFF. Arm D uses draft 3b (a170bec37d8a7d565514f7119db46dcae639251cb86d5845d5d28113e9478001) with print-colour switch ON. The R-37 predicate is evaluated for D but never suppresses the evaluation model call. R-40 and all N1–N9/R6 floors are replayed offline. Parser is the production parser including R-46 null-fill behavior. No database writes, environment edits, prompt edits, deployments, ratings files, or rating sheets.

Input SHA-256: e4d9c7e663cc497bf5d510fc4e91e3a3cade99e3709b9db262ea4d6761e0a748. Preflight tables are in r48-preflight.json and r48-preflight.csv.

Status: stopped before any token-count or generation request. The preflight found source fabric facts omitted by the production exporter in both arms; the task requires stopping when any fact is missing. No R-48 model outputs were generated.
