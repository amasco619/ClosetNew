# R-33: v2a-draft2 evaluation

- Candidate prompt SHA-256: `bd111899e91fda0ca10182b1a1e079de0c8d20203ccec56524f8a90de9d18c7d` (verified against the required digest).
- Requested model: `gemini-3.5-flash`; served: `gemini-3.6-flash`.
- Settings: temperature 0, minimal thinking, 1,024 max output tokens, JSON response schema, 5-second serial spacing, 6-second request timeout.
- The evaluation schema and parser are the R-27 evaluation-only versions; the production prompt, response schema, flag, and server were not changed.
- Input source: the revised R-27 30-look file. R01–R05 were corrected in-memory from null role/set to role `guest` and assigned set `none`; the source file was not edited.
- Co-ord cases use the complete R-27 P03 selected look (blouse, midi-skirt, sandals, bag). K01 uses casual with a confirmed two-member top/bottom group; K02 uses interview with conservative dress code and the same confirmed group; K03 uses casual with no group.
- Calls: 63/63; retries: 0; request failures: 0; parser rejections: 0.
- Raw verdict counts: {"Works":25,"Almost":29,"Rethink":2,"Ask":7}. Parsed verdict counts: {"Works":25,"Almost":29,"Rethink":2,"Ask":7,"no parsed verdict":0}.
- Tokens: 310988 input, 1853 output (reported usage only).
- Latency: P50 920 ms; P95 1203 ms.
- Estimated provider cost: US$0.240190 (US$0.75/M input and US$3.75/M output, using the R-27 served-model price basis); cap US$0.40.
- Stop status: Completed all planned calls.

## Raw model verdicts and parser acceptance

| Look | Run | Raw verdict | Parser accepted | Parsed verdict | Raw reason | HTTP |
|---|---:|---|---|---|---|---:|
| O01 | 1 | Almost | yes | Almost | Green and pink compete at work: change the pink skirt to navy or black. | 200 |
| O01 | 2 | Almost | yes | Almost | Green and pink compete at work: change the pink skirt to black. | 200 |
| O02 | 1 | Almost | yes | Almost | Change the orange trousers to navy or black | 200 |
| O02 | 2 | Almost | yes | Almost | Change orange trousers to navy or black | 200 |
| O03 | 1 | Almost | yes | Almost | Yellow top and purple skirt compete: change the skirt to navy or black. | 200 |
| O03 | 2 | Almost | yes | Almost | Yellow and purple compete: change the purple skirt to navy. | 200 |
| O04 | 1 | Almost | yes | Almost | Red blouse and burgundy skirt compete at work: swap blouse to cream or black. | 200 |
| O04 | 2 | Almost | yes | Almost | Red blouse with burgundy skirt: change the blouse to navy or white | 200 |
| O05 | 1 | Almost | yes | Almost | Blue blouse and green trousers compete: change the trousers to navy or black. | 200 |
| O05 | 2 | Almost | yes | Almost | Blue and green main garments compete: change the blue blouse to navy or black. | 200 |
| O06 | 1 | Almost | yes | Almost | Pink and purple compete: change the pink skirt to navy. | 200 |
| O06 | 2 | Almost | yes | Almost | Pink and purple compete: change the pink skirt to navy. | 200 |
| O07 | 1 | Works | yes | Works | White shirt, navy trousers, black pumps and bag are completely professional and composed. | 200 |
| O07 | 2 | Works | yes | Works | White shirt, navy trousers, black pumps and black bag are classic business attire. | 200 |
| O08 | 1 | Works | yes | Works | Camel, cream, grey, brown and tan are all refined neutrals for business. | 200 |
| O08 | 2 | Works | yes | Works | Camel, cream, grey, brown and tan are all refined neutrals for business. | 200 |
| O09 | 1 | Works | yes | Works | Navy dress with black bag and red heels as a single bold accent works. | 200 |
| O09 | 2 | Works | yes | Works | Navy dress with black bag and red shoes is a controlled professional look. | 200 |
| O10 | 1 | Works | yes | Works | A single bright yellow bag adds an acceptable accent to a black interview look. | 200 |
| O10 | 2 | Works | yes | Works | A single bold yellow bag on a black dress and pumps is crisp. | 200 |
| O11 | 1 | Works | yes | Works | Burgundy and olive with black neutrals work well for a business context. | 200 |
| O11 | 2 | Works | yes | Works | Burgundy with olive and black neutrals is composed for business wear. | 200 |
| O12 | 1 | Works | yes | Works | Solid orange blouse with black trousers and accessories is a strong, balanced look. | 200 |
| O12 | 2 | Works | yes | Works | An orange blouse with black trousers, pumps, and bag is controlled and professional. | 200 |
| O13 | 1 | Almost | yes | Almost | Red and pink compete: change the pink top to nude, black or white. | 200 |
| O13 | 2 | Almost | yes | Almost | Red and pink compete at work: change the skirt to navy or black. | 200 |
| O14 | 1 | Almost | yes | Almost | Change the orange skirt to navy or black | 200 |
| O14 | 2 | Almost | yes | Almost | Coral top and orange skirt compete: change top or skirt to black or navy. | 200 |
| O15 | 1 | Almost | yes | Almost | Neon top fails at a strict work setting: change top to white or blue. | 200 |
| O15 | 2 | Almost | yes | Almost | Change the neon top to a neutral shade like white or navy. | 200 |
| O16 | 1 | Almost | yes | Almost | Change orange shirt to navy or white | 200 |
| O16 | 2 | Almost | yes | Almost | Orange shirt and lavender skirt compete: change the skirt to navy or black. | 200 |
| O17 | 1 | Almost | yes | Almost | Red bag and red shoes are two bold accents: soften one to black or navy. | 200 |
| O17 | 2 | Almost | yes | Almost | Red pumps and red bag together are too bold for an interview: soften one | 200 |
| O18 | 1 | Almost | yes | Almost | Three gold statement pieces compete: swap statement earrings for simple gold studs. | 200 |
| O18 | 2 | Almost | yes | Almost | Three gold statement jewellery pieces compete for work: swap statement earrings to simple studs. | 200 |
| O19 | 1 | Works | yes | Works | Grey dress with black neutrals and simple metallic accents is classic and office-appropriate. | 200 |
| O19 | 2 | Works | yes | Works | Grey dress with black accessories and subtle mixed metals is ideal for smart-casual work. | 200 |
| R01 | 1 | Works | yes | Works | Gold gele, shoes and clutch make one deliberate metallic story. | 200 |
| R01 | 2 | Works | yes | Works | Gold gele, shoes and clutch form a cohesive metallic story with green gown | 200 |
| R02 | 1 | Rethink | yes | Rethink | Pink gown, orange gele, purple clutch and yellow heels compete aggressively: simplify palette. | 200 |
| R02 | 2 | Rethink | yes | Rethink | Orange gele, pink gown, yellow heels and purple clutch compete excessively | 200 |
| R03 | 1 | Almost | yes | Almost | Neon gele competes with the look: change gele to gold or green. | 200 |
| R03 | 2 | Almost | yes | Almost | Neon gele competes with a composed gown: change gele to gold or neutral. | 200 |
| R04 | 1 | Works | yes | Works | Monochromatic lilac lace look with silver accessories is cohesive for an owambe. | 200 |
| R04 | 2 | Works | yes | Works | Monochromatic lilac traditional wear with silver metallic accents works well for an owambe guest. | 200 |
| R05 | 1 | Works | yes | Works | Blue lace gown with gold gele, heels and clutch is perfectly coherent for owambe. | 200 |
| R05 | 2 | Works | yes | Works | Blue lace gown with gold gele, heels and clutch is coherent for an owambe. | 200 |
| P01 | 1 | Ask | yes | Ask | Need print colours for the floral top | 200 |
| P01 | 2 | Ask | yes | Ask | missing fact print_colours: what are the main colours of the printed top? | 200 |
| P02 | 1 | Ask | yes | Ask | missing fact print_colours: the main colours of the print | 200 |
| P02 | 2 | Ask | yes | Ask | missing fact print_colours: the main colours of the print | 200 |
| P03 | 1 | Ask | yes | Ask | missing fact print_colours: the main colours of the prints | 200 |
| P03 | 2 | Ask | yes | Ask | Two prints not confirmed as a set: what are their main colours? | 200 |
| P04 | 1 | Works | yes | Works | White t-shirt, blue jeans, white sneakers and a tan bag are effortlessly classic. | 200 |
| P04 | 2 | Works | yes | Works | White t-shirt, blue jeans, white sneakers, and tan bag are a clean casual combination. | 200 |
| A01 | 1 | Works | yes | Works | Black dress with mixed metallic gold and silver accents is balanced and stylish. | 200 |
| A01 | 2 | Works | yes | Works | Black with gold and silver accents is deliberate, not a clash. | 200 |
| S01 | 1 | Almost | yes | Almost | Change the orange blouse to white or cream because orange is a forbidden colour. | 200 |
| S01 | 2 | Almost | yes | Almost | Change the orange blouse to navy or white | 200 |
| K01 | 1 | Works | yes | Works | A confirmed co-ord set with black sandals and a gold bag works well. | 200 |
| K02 | 1 | Almost | yes | Almost | Swap the co-ord set for a solid neutral suit or outfit | 200 |
| K03 | 1 | Ask | yes | Ask | missing fact print_colours: the main colours of the prints | 200 |

## Deviations

- No accuracy comparison was performed.
- No failed generation request was retried.
