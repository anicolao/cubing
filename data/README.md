# Fridrich algorithm sources

Jessica Fridrich’s [system overview](https://ws2.binghamton.edu/fridrich/system.html) credits Mike Pugh for the HTML tables and Mirek Goljan for contributions to the method. These files store the move sequences and their grouping. Cubing renders the positions and supplies its own coaching text.

| Source | Local data | Contents |
| --- | --- | --- |
| [First two layers](https://ws2.binghamton.edu/fridrich/Mike/middle.html) | [fridrich.json](../src/lib/fridrich.json) | 22 numbered positions, including two solutions each for 5 and 14, plus a three-turn extraction |
| [F2L examples](https://ws2.binghamton.edu/fridrich/examples.html) | [fridrich.json](../src/lib/fridrich.json) | One scramble, three crosses and seven routes in the original move blocks |
| [Orientation](https://ws2.binghamton.edu/fridrich/Mike/orient.html) | [fridrich-last-layer.json](fridrich-last-layer.json) | 81 sequences across 40 rows |
| [Permutation](https://ws2.binghamton.edu/fridrich/Mike/permute.html) | [fridrich-last-layer.json](fridrich-last-layer.json) | 30 verified solutions across 13 rows and one unverified line |

The tables group related cases by symmetry. The counts above refer to printed rows and sequences. OLL keys follow row order to handle inconsistent O/0 labels and the second entry in row 24. PLL keys follow the printed letters. The [algorithm library](../src/lib/catalog/algorithms.json) includes all 111 verified last-layer sequences. Its OLL entries labelled Fridrich O1 through O40 follow the published rows. The current two-look course has its own algorithms.

The [importer](../scripts/import-fridrich.mjs) retains setup and final turns, expands opposite-face pairs using the [notation guide](https://ws2.binghamton.edu/fridrich/Mike/notation.html) and writes space-separated face turns. For example, `Ls` becomes `L R'`. The second and third N solutions need a final U2 when starting in the first solution’s position. The extra third line under Z has no printed move count and disturbs F2L when expanded. It is stored under `unverified.Z` and excluded from the verified solutions.

[Lesson generation](../src/lib/fridrich.ts) turns the numbered cases cross-down, builds their reflections and appends clearly marked finishes to the three partial Cross II routes. The [learning guide](../CFOP.md#2-solve-the-first-two-layers-in-pairs) describes how to practise these. Keep existing lesson and spaced set indices stable because saved attempts reference them.

## Refresh the tables

Run from the repository root. Only the importer uses the network. The app and tests read the checked-in data.

```sh
nix develop -c node scripts/import-fridrich.mjs
nix develop -c node --test tests/fridrich.test.ts tests/puzzle.test.ts
```

For an offline import, pass a directory containing `middle.html`, `examples.html`, `orient.html` and `permute.html` as the last argument to the importer. Review the diff before accepting source changes.
