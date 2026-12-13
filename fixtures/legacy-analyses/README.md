# Analyses saved by older engines

What older engine releases made of one corpus page (`fixtures/pages/shop-books-toscrape`), kept so
the tests can check that a scan a user saved with an older build still opens, takes overrides and
exports (`packages/storage/src/idb/indexeddb-store.test.ts`,
`packages/inventory/src/legacy-analyses.test.ts`).

| File                                    | Engine | Built from                                                |
| --------------------------------------- | ------ | --------------------------------------------------------- |
| `engine-0.3.0.shop-books-toscrape.json` | 0.3.0  | `e77bbf2`, the first build with a scan history (task 8)   |
| `engine-0.9.0.shop-books-toscrape.json` | 0.9.0  | `8b7b6d7`, the engine before High needed a name (task 22) |

Each is `analyzeSnapshot(snapshot)` of that commit's `packages/engine`, run on the page's frozen
snapshot, unchanged. They are records, not expectations: never regenerate them with a newer
engine. When a release changes `PageAnalysis`, add its predecessor's output here.
