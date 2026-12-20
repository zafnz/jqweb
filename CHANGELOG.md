# Changelog

What each release of jqweb changed, written for someone upgrading. The form is
the one described at https://keepachangelog.com/en/1.1.0/, and the versions
follow https://semver.org/spec/v2.0.0.html.

The release workflow publishes the section for the tag as the release notes,
above the commit list GoReleaser generates.

## [Unreleased]

## [1.1.0] - 2026-12-20

### Changed

- Picking a function name that needs an argument, such as `select`, now fills the
  box with `select()` and puts the cursor between the parentheses. Completion
  keeps working for a name typed inside them.

### Added

- The `IN` builtin, as in `select(.kind | IN("Service", "Deployment"))`.

## [1.0.0] - 2026-10-19

### JSON streams

JSON Lines (JSONL) and other streams of multiple JSON values are automatically
wrapped in an array; there is no need to pipe through `jq -s .` first.

### Changed

- `-O` now serves from the background and returns the prompt, exiting once the
  page's last tab closes, as `-OC` did. `--close=false` keeps it in the
  foreground.

### Added

- Tab in the search box takes the highlighted completion of a key or function
  name, or the first one, as clicking it would.
- The filter button is on the lines of a query's results too, and adds a
  `select` step to that query, so filters can be chained.

## [0.10.1] - 2026-10-04

### Faster query editing

Typing a query is faster, and suggestions no longer flicker as you type. Results
stay on screen while you finish typing, and the address bar updates only when
the results change.

## [0.10.0] - 2026-10-04

### Search stays available on phones

At phone widths, the search box is available in automatic mode; the mode
selector, match count and per-line buttons remain hidden to save room.

### Back and Forward step through searches

The browser's Back and Forward buttons step through the searches and queries
run in the search box, and the address shows the current one as `?q=`. A `?q=`
is read the way typing it would be, so `?q=keys` searches for the word where it
used to run `keys` as a jq query.

### Function names complete as they are typed

A half-typed builtin name drops down the names that start with it, each with
what it takes and does beside it, and a whole name that still needs an
argument, such as `join`, stays on the list instead of failing. Enter runs the
text as written.

**Changed:** `install.sh` checks the downloaded archive against the release's
`checksums.txt` and stops without installing if the checksum does not match or
cannot be checked.

**Fixed:** JSON nested beyond 128 arrays or objects is rejected with a clear
error instead of producing a broken page. Queries that create deeper values
also report an error.

**Fixed:** `first`, `limit`, `any`, `all` and `isempty` stop reading a stream
once they have their answer, so `first(1, error("x"))` is 1 and
`limit(3; recurse(. + 1))` ends, and a trailing `?` keeps the outputs produced
before the error. Builtins given an argument with several outputs (`until`,
`walk`, `sub`, `pow`, `limit` and others) produce results in the order jq
does, and `//` reports an error on its left-hand side as jq 1.7 does.

**Fixed:** Values behave as jq's do in the corners: a fractional index
truncates toward zero and a fractional slice bound rounds outward, `1000 | exp`
prints as the largest double rather than null and still computes as infinity,
`round` takes halves away from zero,
`tonumber` refuses hex and other spellings jq refuses, strings sort and split
by code point, `@uri` encodes an emoji as one character, `implode` replaces an
invalid code point, and `contains`, `join` and `from_entries` fail or pass on
the inputs jq fails or passes on.

**Fixed:** A number with an exponent and no digits after it, such as `1e`, is
a query error. Regex modifiers are jq's letters (`g`, `i`, `x`, `n`, `s`, `m`,
`p`), a non-string modifier is an error, and an empty match no longer loops on
an emoji. `fromdate` reads only `%Y-%m-%dT%H:%M:%SZ`, and `mktime` and
`strftime` take the eight-part broken-out time jq's `gmtime` produces and
refuse a shorter one.

**Fixed:** An unknown filter whose name is also an `Object.prototype` member
now reports that the filter is not supported instead of exposing JavaScript
source.

**Fixed:** `-O` now opens generated files whose paths contain spaces, `#`, `?`
or Unicode characters, including paths on Windows.

**Fixed:** redirected character devices such as `/dev/null` are no longer
mistaken for terminals.

**Fixed:** an update check that has not finished when jqweb exits still counts
as the day's check, so repeated `-o` runs on a slow network no longer ask GitHub
every time.

**Fixed:** input that is not valid UTF-8 is rejected with the line and column
of the first bad byte, instead of rendering with replacement characters.

**Fixed:** arguments after `--` are read as the query and input file, so
`jqweb -- -dash.json` reads a file whose name begins with a dash.

**Fixed:** `-C`, `--close-delay` and `--host` with `-o` but no `-p`, and `-O`
with `-o -`, are usage errors. Each flag used to be ignored.

## [0.9.0] - 2026-09-13

### Dev container feature

`ghcr.io/zafnz/devcontainer-features/jqweb:1` installs jqweb in a dev
container; the README shows the `devcontainer.json` line.

### apt and dnf packages

jqweb installs from an apt or dnf repository on Debian, Ubuntu, Fedora and
RHEL; the commands are under Install in the README. A packaged jqweb names the
apt or dnf command in its update notice.

### `-C` serves from the background until the last tab closes

`-C` and `-OC` return the prompt straight away and keep serving while any tab
has the page open, so reloading it works. The server exits once the last tab
is closed, or after 5 minutes if the page is never opened.

### Windows installs with winget or Scoop

`winget install zafnz.jqweb`, or `scoop install jqweb` after adding the
`zafnz` bucket, installs jqweb and keeps it upgradeable. The update notice
names the matching upgrade command on Windows.

### Almost all of the code is rewritten

The Go code and the page scripts have been rewritten to be more readable, with
no intended change to what the command or the page does. Anything that behaves
differently from 0.8.0 is a bug; please report it.

**Fixed:** pressing Escape to dismiss query suggestions no longer clears the
search box.

## [0.8.0] - 2026-09-12

### A query on the command line

`jqweb '.items[] | .metadata.name' file.json` opens the page with that query
already run. With only one argument supplied it auto-detects if it's a file
or query.

## [0.7.1] - 2026-09-12

### Update checker

jqweb now tells you when a newer release is available. It checks at most once a
day, and does not mention a release until a day after first seeing it.

## [0.7.0] - 2026-09-12

### Phone-width pages keep the tree in view

At 600px wide and below, the page hides the search box, mode selector, match
count and per-line copy and filter buttons. The tree, its toggles, Collapse all
and the theme button stay visible, so a phone in portrait gets the document
rather than a toolbar wrapped over it.

### Opening a page follows `$BROWSER`

`-O` and `-OC` now use `$BROWSER` when it is set, before falling back to the
platform opener. Remote development environments such as Codespaces and VS
Code containers set that to a helper which opens the page on the local machine,
so `jqweb -O file.json` works there without needing `xdg-open` inside the
container.

### A half-typed key completes instead of running as nulls

jq reads a missing key as null, so `.items[].ki` on the way to `.items[].kind`
replaced the results with one null per item. The page holds that run back: it
runs the query up to the trailing name, and while that name is a prefix of keys
the output really has, the suggestion list offers those keys and the view stays
where it was.

An exact key runs as it always did, a name no key starts with runs as written,
Enter runs the half-typed text, and a bare trailing dot offers every key
instead of a syntax error. `.items[] | .na` completes against what flows into
the pipe. Only the default build carries this; `--simple` is unchanged.

## [0.6.0] - 2026-09-11

### Stop serving once the page has been fetched

`-C` (or `--close`) serves the page and exits once a browser has fetched it,
instead of holding the terminal until Ctrl-C. `-OC` does that and opens the
browser:

```
jqweb -OC deploy.json
```

The wait is `--close-delay`, 1 second by default.

**Fixed:** the one-dash spellings of the long flags -- `-theme`, `-host`,
`-port` and `-output` -- could take the wrong value once the arguments were
reordered, and now behave as their two-dash forms do.

## [0.5.0] - 2026-09-10

### More of jq

The search box understands about 105 filters, up from 62. The ones worth
knowing about:

**Regular expressions** -- `match`, `capture`, `scan`, `splits`, `sub` and
`gsub`, alongside the `test` that was already there. A replacement is a filter
run against the match's named captures, so jq's own example works:
`gsub("(?<c>l)"; "[" + .c + "]")`.

**Format strings**, written with an `@` as jq writes them: `@text`, `@json`,
`@csv`, `@tsv`, `@uri`, `@html`, `@sh`, `@base64` and `@base64d`. `@base64d` is
the one that makes a Kubernetes secret readable.

**`any(gen; cond)` and `all(gen; cond)`**, which take a stream rather than the
input's own members, so a test can reach anywhere in a subtree:
`.items[] | select(any(.. | objects; .containerPort? == 80))`.

**`paths`, `paths(f)` and `getpath`** for looking at the shape of a document,
and `walk`, `while`, `until`, `isempty`, `error` and `recurse(f; cond)`.

**Dates** -- `now`, `todate`, `fromdate`, `gmtime`, `mktime` and `strftime`,
which is what a Kubernetes timestamp wants.

Also `explode`, `implode`, and `pow`, `log`, `log2`, `log10`, `exp`, `exp2`,
`exp10` and `trunc`.

Nothing here edits a document. `del`, `setpath` and the assignment operators
need path expressions, and the page is for reading a document rather than
changing one. Variables, `def`, `reduce`, `foreach`, `try`/`catch` and string
interpolation are still out, and a query using one says so by name.

### Page size

The engine is about 70KB in a page, up from about 53KB in 0.4.1. `--simple` is
unchanged, since none of this ships in one.

## [0.4.1] - 2026-09-10

A bug fix and a small addition, on top of 0.4.0.

### Typing "." no longer jumps into the middle of the document

"." is jq's identity, so it resolved to the whole document, and revealing that
scrolled the middle of it to the middle of the window -- half way down the
file, whatever the file. Anything taller than the window did the same, so a
match on a large subtree opened at its midpoint rather than at its top.

A match that does not fit on screen now opens at its top, under the toolbar.
One already on screen is left where it is, so typing a path one character at a
time no longer drags the page about.

### The name in the toolbar links to the project

jqweb carries the GitHub mark and the full text colour, next to the file name,
which stays muted. It opens in a new tab, because a page holds a filter, a
collapsed tree and whatever query has been built up in it.

## [0.4.0] - 2026-09-10

### jq queries

The search box answers jq queries as well as finding text: paths, iteration,
slices, pipes, `//`, `?`, comparisons, arithmetic, if/then/elif/else/end, array
and object construction, and about 60 builtins including `select`, `map`,
`keys`, `to_entries`, `sort_by`, `group_by`, `unique_by`, `flatten`, `range`,
`join`, `test` and `index`. Variables, `def`, `reduce`, assignment, string
interpolation and format strings are not there, and a query using one says so
by name rather than guessing at what it meant.

A query whose output is not part of the document replaces the tree with its
results. One that only walks down, such as `.a.b[3]`, highlights that node, the
way a pasted path always has.

### Filtering on a value

Every line has a second button. It fills the search box with a query built from
that line and offers the other queries the line could have meant, each labelled
with what it returns -- 14 results against 1 says which reading was meant
without anyone having to work out the jq.

### Light and dark

The page follows the reader's system. The button at the right of the toolbar
cycles auto, light and dark and remembers the choice; `--theme light` or
`--theme dark` sets what a page starts in.

### Toolbar

Expand all and Collapse all are one button, moved to the right, and the search
box fills the room they left.

### Page size

The query engine is inlined into every page, which makes one about 57KB larger
than 0.3.0 whatever the document. `--simple` leaves it out, for a page that
browses, filters and looks up paths and nothing else; that one is about 5KB
larger than 0.3.0, which is the second colour palette.

Against that, the comments in the page scripts are no longer served to every
reader of a page. They were written for someone reading `web/*.js` and were
being inlined along with the code; stripping them takes about 10KB off a page
before any of the above is added.

### Truncated input

JSON that ends inside an unclosed container reports that it was truncated,
rather than an end-of-input error, whichever version of Go built the binary. Go
1.27 changed what the decoder returns there, which had made the message worse
in a binary built with it.

## [0.3.0] - 2026-09-09

The page carries the document as JSON and builds the tree in the browser,
rather than being served a tree already rendered.

## [0.2.1] - 2026-09-04

The version flag reports the module version when the linker sets none, so a
binary from `go install` names itself.

## [0.2.0] - 2026-09-04

The search box looks up a path in the document. `install.sh` and the live
example page arrive with it.

## [0.1.0] - 2026-09-01

The first release: a JSON document rendered as one self-contained HTML page,
served or written to a file, with a flag to open a browser on it and a flag to
report the version.

[Unreleased]: https://github.com/zafnz/jqweb/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/zafnz/jqweb/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/zafnz/jqweb/compare/v0.10.1...v1.0.0
[0.10.1]: https://github.com/zafnz/jqweb/compare/v0.10.0...v0.10.1
[0.10.0]: https://github.com/zafnz/jqweb/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/zafnz/jqweb/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/zafnz/jqweb/compare/v0.7.1...v0.8.0
[0.7.1]: https://github.com/zafnz/jqweb/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/zafnz/jqweb/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/zafnz/jqweb/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/zafnz/jqweb/compare/v0.4.1...v0.5.0
[0.4.1]: https://github.com/zafnz/jqweb/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/zafnz/jqweb/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/zafnz/jqweb/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/zafnz/jqweb/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/zafnz/jqweb/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/zafnz/jqweb/releases/tag/v0.1.0
