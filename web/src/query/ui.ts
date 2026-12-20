/* The half of the page that reads the search box as a query and shows what one
   produces. --simple leaves it out.

   It is kept apart from the modules in page/ because those are inlined into
   every page whether or not the engine is, and none of this means anything
   without it. page/search.ts calls jqui() once, with the few things it
   cannot look up for itself, and gets back the entry points it needs. */

import { esc } from '../model/escape.ts';
import type { Node as ValueNode } from '../model/node.ts';
import { pathText } from '../model/path.ts';
import { COPY_GLYPH, renderTree } from '../model/render.ts';
import { copy } from '../page/clipboard.ts';
import { find } from '../page/dom.ts';
import type { EntryWrite, QueryHost, QueryUI } from '../page/search.ts';
import { segsOf } from '../page/tree.ts';
import { compile, isJqError } from './engine/index.ts';
import type { Query } from './engine/index.ts';
import { chain, completions, countOf, functionCompletions, splitCall, splitPartial, suggest } from './suggest.ts';
import type { Candidate, Shape } from './suggest.ts';

/* A row of the suggestion list: a reading of the clicked line, with count
   saying how much it returned, or a completion of a half-typed key or
   function name, with a label of its own. count is null for a row nothing
   was counted for. A row shows its query unless it has a text of its own: a
   function hint shows the signature, since the query on every row of that
   list is the same text with a different name on the end. */
interface Row {
  q: string;
  count: number | null;
  label?: string;
  text?: string;
  hint?: boolean;
  shape?: Shape;
  plain?: boolean;
  name?: string;
  caret?: number;
  open?: boolean;
}

export function jqui(page: QueryHost): QueryUI {
  const tree = find('#tree', HTMLElement);
  const results = find('#results', HTMLElement);
  const input = find('#q', HTMLInputElement);
  const mode = find('#mode', HTMLSelectElement);
  const stats = find('#stats', HTMLElement);
  const suggestions = find('#suggest', HTMLElement);
  const faultBox = find('#fault', HTMLElement);

  /* The select and the placeholder are meaningless without the engine, so the
     shell ships them hidden and unexplained and they are turned on here. */
  mode.hidden = false;
  input.placeholder = 'Text to find, a path, or a jq query such as .items[] | select(.n > 3)';
  mode.addEventListener('change', function () { input.focus(); page.rerun(); });

  /* The rows on the suggestion list, whichever of the two things below filled
     it, and whether the last run was held back to offer completions. */
  let rows: Row[] = [];
  let completing = false;
  let completionLead: string | null = null;
  let drawn = new Map<string, { node: HTMLElement; html: string }>();

  /* Building the markup for a query's whole output is what would stall the
     page, so only this many are rendered; the count still reports them all. */
  const RESULT_CAP = 500;

  /* Only the values on screen are retained, for comparing the next output.
     This does not save evaluation: a new query still runs in full. */
  let displayed: ValueNode[] | null = null;
  /* The query those values came from, which filtering a line among them
     carries on from. */
  let source: string | null = null;

  /* Running every candidate against a large document could take longer than
     anyone will wait for a menu, so counting stops after this and the rest of
     the rows are offered without one. */
  const COUNT_BUDGET_MS = 300;

  /* The characters a path or a jq expression can start with. In auto mode they
     are what tells a query from plain text, so that typing a word still
     searches the document rather than being run.

     The select offers Auto, Text and jq, all three naming how the box is read
     rather than what happens next; the option value is still "filter", which
     is what the text half of the page has always been called. */
  const QUERY_START = '.[($|';

  /* A name with an argument list after it -- with_entries(...), select(...) --
     which no one types meaning to search for that text. A bare name is left
     alone: "keys" is far more likely to be a search for the word than a call,
     which is what the mode select is for. */
  const CALL = /^[a-z_][a-z0-9_]*\s*\(/;

  /* Whether the box should be read as a query rather than as text to find. */
  function wants(raw: string): boolean {
    if (mode.value === 'jq') return true;
    if (mode.value !== 'auto') return false;
    return QUERY_START.indexOf(raw.charAt(0)) >= 0 || CALL.test(raw);
  }

  /* The box has something in it here only when a query was given on the
     command line, which is a jq query. One that auto reads as text, such as
     keys, starts the select on jq so that it runs as one. page/search.ts puts
     a ?q= or a history entry in the box afterwards, with the select each of
     those calls for. */
  const start = input.value.trim();
  if (start && !wants(start)) mode.value = 'jq';

  /* Compiles and runs the box as a query. One that only walks down the
     document is shown in place, as a pasted path always has been; anything
     else produces values that are not in the document, so its output replaces
     the view.

     A query still being typed is not run at all: while its trailing name is
     a prefix of keys that are really there, or of builtin names, complete()
     offers those instead and the view stays as it was, and run returns
     false. Errors and unchanged results also return false; only a change to
     the displayed values belongs in history. force is Enter saying run it anyway. */
  function run(raw: string, force?: boolean): boolean {
    clearFault();
    completing = !force && complete(raw);
    if (completing) return false;
    if (completionLead !== null) forget();
    let query: Query;
    try {
      query = compile(raw);
    } catch (e) {
      if (!(e instanceof Error)) throw e;
      fault(e.message, isJqError(e) ? e.pos : undefined);
      return false;
    }
    if (query.path) {
      const restored = showDocument();
      const changed = page.showFound(page.resolve(query.path), query.path.length);
      return restored || changed;
    }
    try {
      const out = query.run(page.value);
      source = raw;
      return showResults(out);
    } catch (e) {
      if (!(e instanceof Error)) throw e;
      fault(e.message);
      return false;
    }
  }

  /* Reports a query that would not compile or would not run. The message goes
     under the box: in the toolbar it was a flex item competing with the box for
     room, so a long message made the box narrow while you were still typing in
     it. */
  function fault(message: string, pos?: number): void {
    input.classList.add('bad');
    stats.textContent = '';
    faultBox.textContent = pos === undefined ? message : message + ' (at ' + (pos + 1) + ')';
    faultBox.hidden = false;
    hide();
  }

  /* Takes the message away again, which every path that reaches a result does
     before it says anything. */
  function clearFault(): void {
    input.classList.remove('bad');
    faultBox.hidden = true;
    faultBox.textContent = '';
  }

  /* Shows a query's outputs in place of the document. Each carries its
     position, which the stylesheet puts in the gutter, because a query
     produces a list of values rather than one document; a single value is left
     unnumbered. The document tree is hidden rather than thrown away, so it
     comes back with its collapsed state intact and without being rendered
     again. */
  function showResults(out: ValueNode[]): boolean {
    const shown = Math.min(out.length, RESULT_CAP);
    const unchanged = displayed !== null && displayed.length === shown &&
      displayed.every(function (n, i) { return sameView(n, out[i]); });
    if (!unchanged) {
      const parts: string[] = [];
      for (let i = 0; i < shown; i++) {
        parts.push('<div class="result" data-n="' + i + '">' + renderTree(out[i], true) + '</div>');
      }
      results.innerHTML = parts.join('');
      displayed = out.slice(0, shown);
      results.classList.toggle('one', out.length === 1);
    }
    if (results.hidden) results.hidden = false;
    if (!tree.hidden) tree.hidden = true;
    stats.textContent = shown < out.length
      ? 'first ' + shown + ' of ' + plural(out.length, 'result')
      : describe(out);
    return !unchanged;
  }

  /* Compare what renderTree shows, including key order and number spelling.
     jq's value equality ignores both. Shared document nodes need no walk. */
  function sameView(a: ValueNode, b: ValueNode): boolean {
    if (a === b) return true;
    if (a.t === 'l') return b.t === 'l' && a.h === b.h;
    if (b.t === 'l' || a.t !== b.t || a.v.length !== b.v.length) return false;
    for (let i = 0; i < a.v.length; i++) {
      if (a.t === 'o' && b.t === 'o' && a.k[i] !== b.k[i]) return false;
      if (!sameView(a.v[i], b.v[i])) return false;
    }
    return true;
  }

  /* What a query returned. A single object or array is one result, but how
     much is inside it is the interesting number -- and it is the one the
     suggestion list counted, so saying only "1 result" would contradict the
     row that was just picked. */
  function describe(out: ValueNode[]): string {
    if (out.length !== 1) return plural(out.length, 'result');
    const only = out[0];
    if (only.t === 'o') return '1 result, ' + plural(only.k.length, 'key');
    if (only.t === 'a') return '1 result, ' + plural(only.v.length, 'item');
    return '1 result';
  }

  function plural(n: number, noun: string): string { return n + ' ' + noun + (n === 1 ? '' : 's'); }

  /* Puts the document back. Without the engine nothing ever replaces it, so
     the page only has this to call when there is a jqui at all. */
  function showDocument(): boolean {
    if (results.hidden) return false;
    results.hidden = true;
    results.innerHTML = '';
    displayed = null;
    source = null;
    tree.hidden = false;
    return true;
  }

  /* ---- the suggestion list ----

     Two things fill it. The filter button on a line does not know which query
     you meant, so it offers the ones it can build from that line, runs each,
     and labels it with what came back. Picking by outcome is the point: 14
     results against 1 says which reading you were after without anyone having
     to think about pivots. On a line among a query's results, the readings
     carry on from that query, so filtering again adds a step to it. And
     typing a name one letter at a time fills it with the keys that could
     finish the name, through complete() below.

     The list belongs to the search box rather than to whatever filled it, so
     it comes back when the box is focused again and goes away when attention
     moves elsewhere. */

  /* Builds the list for one line of the document or of the results, puts the
     widest reading in the box, and runs it. */
  function filter(node: HTMLElement): void {
    completionLead = null;
    completing = false;
    const segs = segsOf(node);
    const result = node.closest<HTMLElement>('.result');
    const readings = result && displayed && source !== null
      ? chain(source, displayed, Number(result.dataset.n), segs)
      : suggest(page.value, segs);
    const deadline = Date.now() + COUNT_BUDGET_MS;
    const counted = readings.map(function (c) {
      return Object.assign(c, { count: Date.now() > deadline ? null : count(c) });
    }).filter(function (c) {
      return c.count !== 0;
    });
    /* Most results first, which is what "the others like this one" means, and
       between readings that return the same number the one that reads best.
       A row left uncounted keeps its place at the end. */
    counted.sort(function (a, b) {
      const an = a.count === null ? -1 : a.count;
      const bn = b.count === null ? -1 : b.count;
      return an === bn ? a.rank - b.rank : bn - an;
    });
    rows = counted;
    /* Nothing on the list narrowing anything means every reading found the one
       line that was clicked, and then the line itself is what was meant --
       where it otherwise sorts last, being the least general reading. */
    let narrows = false;
    for (let i = 0; i < rows.length; i++) {
      const n = rows[i].count;
      if (n !== null && n > 1) narrows = true;
    }
    if (!narrows) {
      for (let i = 1; i < rows.length; i++) {
        if (rows[i].plain) {
          rows.unshift(rows.splice(i, 1)[0]);
          break;
        }
      }
    }
    draw();
    if (rows.length) pick(0, 'push');
    show();
  }

  /* How much one candidate returns, counted the way its shape says, or 0 if
     it will not run at all. */
  function count(c: Candidate): number {
    let out: ValueNode[];
    try {
      out = compile(c.q).run(page.value);
    } catch (e) {
      if (isJqError(e)) return 0;
      throw e;
    }
    return countOf(c.shape, out);
  }

  function label(c: Row): string {
    if (c.label !== undefined) return c.label;
    return c.count === null ? '' : plural(c.count, c.shape === 'keys' ? 'key' : 'result');
  }

  /* ---- completing a half-typed name ----

     jq reads a missing key as null, so ".items[].ki" run as written is one
     null per item while the "nd" of "kind" is still to come. Instead, the
     query up to the trailing name is run, and while that name is a prefix of
     keys its output really has, those go on the list and nothing else moves:
     the view keeps showing whatever last ran. A name that matches a whole key
     runs -- ".items[].kind" behaves as it always did -- and one that no key
     starts with runs too, nulls and all.

     A function name is completed the same way: ".[] | joi" would be an error
     until the "n" arrives, so while the name is a prefix of builtin names
     those go on the list instead, each with what it takes and does beside
     it. A whole name that needs an argument, such as join, stays on the list
     too, since run as written it could only fail; one that runs without an
     argument runs. Enter runs the text as written either way. */

  /* Offers completions for raw instead of running it, when there are any.
     True means it did and the caller has nothing to run. */
  function complete(raw: string): boolean {
    const box = boxParts(raw);
    return completeKey(box) || completeCall(box);
  }

  /* What completion reads. Picking a function leaves the caret inside its
     parentheses, "map(|)", so the name being typed is the text before the
     caret and the closing parentheses after it are carried along. Anything
     else after the caret makes the whole box the text, as it is when the
     caret is elsewhere or the box is not being typed in. */
  function boxParts(raw: string): { head: string; tail: string } {
    const whole = { head: raw, tail: '' };
    const at = input.selectionStart;
    if (document.activeElement !== input || at === null || at !== input.selectionEnd) return whole;
    if (input.value.trim() !== raw) return whole;
    const head = input.value.slice(0, at);
    const tail = input.value.slice(at);
    if (!tail || !/^\s*\)[\s)]*$/.test(tail)) return whole;
    return { head: head.trim(), tail: tail.trimEnd() };
  }

  /* The keys that could finish a trailing field name. */
  function completeKey(box: { head: string; tail: string }): boolean {
    const split = splitPartial(box.head);
    if (!split) return false;
    let out: ValueNode[];
    try {
      out = compile(split.ctx).run(page.value);
    } catch {
      return false;
    }
    const comp = completions(out, split.partial);
    if (comp.exact || !comp.keys.length) return false;
    rows = comp.keys.map(function (k): Row {
      /* pathText writes the segment as jq would -- .name, or ["a b"] for a
         key that needs quoting, whose leading dot goes when it is a suffix. */
      const seg = pathText([{ key: k.key }]);
      const at = split.lead ? split.lead + seg.replace(/^\.\[/, '[') : seg;
      return {
        q: at + box.tail,
        caret: at.length,
        name: k.key,
        label: k.n === comp.objects ? '' : 'on ' + k.n + ' of ' + comp.objects,
        count: null
      };
    });
    completionLead = split.lead;
    draw();
    show();
    return true;
  }

  /* The builtins that could finish a trailing function name. */
  function completeCall(box: { head: string; tail: string }): boolean {
    const call = splitCall(box.head);
    if (!call) return false;
    const found = functionCompletions(call.partial);
    if (found.exact || !found.hints.length) return false;
    rows = found.hints.map(function (h): Row {
      const open = h.q.slice(-2) === '()';
      const at = call.lead + h.q;
      return {
        q: at + box.tail,
        caret: open ? at.length - 1 : at.length,
        open: open,
        name: h.q.replace(/\(\)$/, ''),
        text: h.sig,
        label: h.doc,
        hint: true,
        count: null
      };
    });
    completionLead = call.lead;
    draw();
    show();
    return true;
  }

  function draw(): void {
    const next = new Map<string, { node: HTMLElement; html: string }>();
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const html = '<button class="sgq" type="button">' +
        '<span class="sgt">' + esc(row.text === undefined ? row.q : row.text) + '</span>' +
        '<span class="sgn">' + esc(label(row)) + '</span></button>' +
        '<button class="sgc" type="button" title="Copy this query">' + COPY_GLYPH + '</button>';
      let entry = drawn.get(row.q);
      if (!entry) {
        entry = { node: document.createElement('div'), html: '' };
        entry.node.className = 'sg';
      }
      if (entry.html !== html) {
        entry.node.innerHTML = html;
        entry.html = html;
      }
      entry.node.classList.toggle('hint', !!row.hint);
      if (suggestions.children[i] !== entry.node) {
        suggestions.insertBefore(entry.node, suggestions.children[i] || null);
      }
      next.set(row.q, entry);
    }
    for (const [q, entry] of drawn) {
      if (!next.has(q)) entry.node.remove();
    }
    drawn = next;
  }

  /* Highlights the row the box is holding. Nothing else can put text there
     that matches a row -- typing drops the list -- so it is the row that was
     picked rather than whatever happens to match. */
  function mark(at: number): void {
    const kids = suggestions.children;
    for (let i = 0; i < kids.length; i++) kids[i].classList.toggle('on', i === at);
  }

  function show(): void {
    if (rows.length && faultBox.hidden && suggestions.hidden) suggestions.hidden = false;
  }
  function hide(): void { if (!suggestions.hidden) suggestions.hidden = true; }

  /* Put the list away and drop what was in it. */
  function forget(): void {
    rows = [];
    completionLead = null;
    completing = false;
    drawn.clear();
    if (suggestions.childElementCount) suggestions.replaceChildren();
    hide();
  }

  /* Picking a row leaves the list open: trying the next one is the whole
     reason there is a list.

     It runs the query itself rather than going back through the box, because
     every row is a query by construction and nothing about it should depend on
     what the mode select would have guessed. The filter button asks for a new
     history entry; stepping through the list goes by the usual timing. */
  function pick(i: number, how?: EntryWrite): void {
    input.value = rows[i].q;
    const caret = rows[i].caret;
    if (caret !== undefined) input.setSelectionRange(caret, caret);
    mark(i);
    /* A function still waiting for its argument is left in the box with the
       caret between its parentheses: run as written it could only fail, and
       the next keystroke runs the box as usual. */
    if (rows[i].open) return;
    if (run(rows[i].q)) page.record(how);
  }

  suggestions.addEventListener('click', function (e) {
    if (!(e.target instanceof Element)) return;
    const row = e.target.closest('.sg');
    if (!row) return;
    const i = Array.from(suggestions.children).indexOf(row);
    const cp = e.target.closest('.sgc');
    if (cp) { copy(rows[i].q, cp); return; }
    pick(i);
    input.focus();
  });

  input.addEventListener('focus', show);

  /* Matching completions stay visible during the debounce, with only the
     names that still fit. A different context or a list of filter readings
     is discarded immediately, so stale rows cannot be picked. */
  input.addEventListener('input', function () {
    const raw = input.value.trim();
    if (completing && completionLead !== null && wants(raw)) {
      const head = boxParts(raw).head;
      const split = rows[0]?.hint ? splitCall(head) : splitPartial(head);
      if (split && split.lead === completionLead) {
        rows = rows.filter(function (row) { return row.name?.startsWith(split.partial); });
        if (rows.length) {
          mark(-1);
          draw();
          return;
        }
      }
    }
    forget();
  });

  /* Up and down step through the readings, running each, which is the quick
     way to find out which one you meant. Escape puts the list away without
     clearing the box, which is what Escape does when there is no list.
     Enter runs a half-typed name as written, which nothing does for you
     while complete() is holding the run back. Tab takes a completion -- the
     highlighted one, else the first -- as clicking it would; with no
     completion on offer it moves focus as usual. */
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !suggestions.hidden) {
      hide();
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.key === 'Enter' && completing) {
      hide();
      if (run(input.value.trim(), true)) page.record();
      return;
    }
    if (suggestions.hidden || !rows.length) return;
    if (e.key === 'Tab' && completing && !e.shiftKey) {
      e.preventDefault();
      const on = Array.from(suggestions.children).findIndex(function (row) { return row.classList.contains('on'); });
      pick(on < 0 ? 0 : on);
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    let at = -1;
    for (let i = 0; i < rows.length; i++) if (rows[i].q === input.value.trim()) at = i;
    at = e.key === 'ArrowDown' ? Math.min(at + 1, rows.length - 1) : Math.max(at - 1, 0);
    pick(at);
  });

  /* Anywhere else in the page puts it away. mousedown rather than click, so it
     is gone before whatever was clicked responds. */
  document.addEventListener('mousedown', function (e) {
    const target = e.target instanceof Node ? e.target : null;
    if (!suggestions.contains(target) && target !== input) hide();
  });

  return {
    wants: wants,
    run: run,
    filter: filter,
    clearFault: clearFault,
    showDocument: showDocument,
    forget: forget
  };
}
