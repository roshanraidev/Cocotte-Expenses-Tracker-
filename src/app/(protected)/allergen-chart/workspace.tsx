'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { PublicationRefresh } from './publication-refresh';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import {
  cellDescription, changedCells, columns, emptyCell, makeDraftPatch, needsReview, uncertainCount, verifyCell, type ChartCell, type ChartDish, type ChartDocument,
} from '@/lib/allergen-chart/document';
import { formatSigningDate, signatureSchema, type Signature } from '@/lib/allergen-chart/signature';
import { changeAllergenChart, updateChefSignature } from './actions';
import { SignaturePad } from './signature-pad';
import { CellEditor } from './cell-editor';
import { ChartTable } from './chart-table';

type Version = { revision: number; document: ChartDocument; verifierName: string | null; publishedAt: string | null; signature: Signature | null };
type Mode = 'view' | 'edit' | 'preview';
type Drag = { id: string; category?: string };

function moved<T>(items: T[], from: number, to: number) {
  if (from < 0 || to < 0 || from === to || to >= items.length) return items;
  const next = [...items];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

function Reorder({ label, index, count, move, start }: {
  label: string; index: number; count: number;
  move: (index: number) => void; start: () => void;
}) {
  return <span className="allergen-reorder">
    <span className="allergen-grip" title={'Drag ' + label} draggable onDragStart={event => {
      event.dataTransfer.setData('text/plain', label);
      event.dataTransfer.effectAllowed = 'move';
      start();
    }}><GripVertical size={15} aria-hidden="true" /></span>
    <button type="button" aria-label={'Move ' + label + ' up'} disabled={!index} onClick={() => move(index - 1)}><ArrowUp size={14} /></button>
    <button type="button" aria-label={'Move ' + label + ' down'} disabled={index >= count - 1} onClick={() => move(index + 1)}><ArrowDown size={14} /></button>
  </span>;
}

export function ChartWorkspace({ published: serverPublication, working, editable, signer }: {
  published: Version | null; working: Version | null; editable: boolean;
  signer: { name: string; saved: Signature | null } | null;
}) {
  const router = useRouter();
  const [justPublished, setJustPublished] = useState<Version | null>(null);
  const published = justPublished && justPublished.revision > (serverPublication?.revision ?? 0) ? justPublished : serverPublication;
  const [mode, setMode] = useState<Mode>('view');
  const [draft, setDraft] = useState<ChartDocument | null>(null);
  const [savedDraft, setSavedDraft] = useState<Version | null>(null);
  const saved = savedDraft && savedDraft.revision >= (working?.revision ?? 0) ? savedDraft : working;
  const [revision, setRevision] = useState(working?.revision ?? 0);
  const baseline = useRef<ChartDocument | null>(null);
  const inFlight = useRef(false);
  const draftSaveInFlight = useRef(false);
  const editSequence = useRef(0);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [initialFlagged, setInitialFlagged] = useState(0);
  const [stale, setStale] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [verified, setVerified] = useState(false);
  const [savedSignature, setSavedSignature] = useState(signer?.saved ?? null);
  const [signingInk, setSigningInk] = useState<Signature>([]);
  const hasSigningInk = useMemo(() => signatureSchema.safeParse(signingInk).success, [signingInk]);
  const [selected, setSelected] = useState<{ dishId: string; column: number; x: number; y: number } | null>(null);
  const drag = useRef<Drag | null>(null);
  const cellButton = useRef<HTMLButtonElement | null>(null);
  const editing = mode === 'edit';
  const active = mode === 'view' ? published?.document : draft;
  const flagged = draft ? uncertainCount(draft) : 0;
  const changes = confirming && draft ? changedCells(published?.document ?? null, draft, true) : [];
  const shown = useMemo(() => active && (editing ? active : { ...active, categories: active.categories
    .filter(category => !categoryFilter || category.id === categoryFilter)
    .map(category => ({ ...category, dishes: category.dishes.filter(dish => !dish.archived && dish.name.toLowerCase().includes(search.trim().toLowerCase())) }))
    .filter(category => category.dishes.length) }), [active, editing, categoryFilter, search]);

  const mutate = useCallback((update: (document: ChartDocument) => ChartDocument) => {
    if (inFlight.current && !draftSaveInFlight.current) return;
    editSequence.current += 1;
    setSaveFailed(false);
    setError('');
    setDraft(current => current ? update(current) : current);
    setDirty(true);
    setNotice('');
    setConfirming(false);
  }, []);

  const changeCategory = useCallback(function (categoryId: string, update: (category: ChartDocument['categories'][number]) => ChartDocument['categories'][number]) {
    mutate(document => ({ ...document, categories: document.categories.map(category => category.id === categoryId ? update(category) : category) }));
  }, [mutate]);

  const changeDish = useCallback(function (dishId: string, update: (dish: ChartDocument['categories'][number]['dishes'][number]) => ChartDocument['categories'][number]['dishes'][number]) {
    mutate(document => ({ ...document, categories: document.categories.map(category => category.dishes.some(dish => dish.id === dishId) ? {
      ...category, dishes: category.dishes.map(dish => dish.id === dishId ? update(dish) : dish),
    } : category) }));
  }, [mutate]);

  async function perform(operation: 'import' | 'save' | 'publish') {
    if (inFlight.current || stale) return;
    const patch = operation === 'save' && baseline.current && draft ? makeDraftPatch(baseline.current, draft) : undefined;
    if (operation === 'save' && !patch) return;
    const save = operation === 'save';
    const savedSequence = editSequence.current;
    inFlight.current = true;
    draftSaveInFlight.current = save;
    if (save) setSaving(true);
    else setBusy(true);
    setSaveFailed(false);
    setError('');
    setNotice('');
    try {
      const result = await changeAllergenChart(operation, revision, operation === 'publish' ? signingInk : patch, verified);
      if (result.error) {
        setNotice('');
        setStale('conflict' in result && result.conflict === true);
        setSaveFailed(save);
        setError(result.error);
        return;
      }
      if (result.revision !== undefined) {
        setRevision(result.revision);
        if (save && draft) {
          baseline.current = draft;
          if (result.revision !== revision) {
            setSavedDraft({ revision: result.revision, document: draft, publishedAt: null, verifierName: null, signature: null });
          }
        }
      }
      setDirty(save && editSequence.current !== savedSequence);
      setConfirming(false);
      setVerified(false);
      if ('publication' in result && result.publication) {
        setJustPublished(result.publication);
        setSavedDraft(result.publication);
        setSearch('');
        setCategoryFilter('');
        setMode('view');
      }
      if (!save) setNotice(operation === 'import' ? 'November reference imported as an unpublished draft.' : 'Verified chart published.');
      if (operation === 'import') router.refresh();
    } catch {
      setNotice('');
      setSaveFailed(save);
      setError(save ? 'Try saving again.' : 'The action could not be completed. Check the latest chart before retrying.');
    } finally {
      inFlight.current = false;
      draftSaveInFlight.current = false;
      if (save) setSaving(false);
      else setBusy(false);
    }
  }

  const autosave = useEffectEvent(() => { void perform('save'); });
  useEffect(() => {
    if (mode === 'view' || !draft || !dirty || busy || saving || stale || saveFailed) return;
    const timer = window.setTimeout(() => autosave(), 850);
    return () => window.clearTimeout(timer);
  }, [mode, draft, dirty, busy, saving, stale, saveFailed]);

  useEffect(() => {
    if (mode === 'view' || (!dirty && !saving)) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [mode, dirty, saving]);

  async function storeSignature(strokes: Signature | null) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await updateChefSignature(strokes);
      if (result.error) setError(result.error);
      else {
        setSavedSignature(strokes);
        setNotice(strokes ? 'Signature saved for future use.' : 'Saved signature cleared.');
      }
    } catch {
      setError('The saved signature could not be updated. Try again.');
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  function selectInk(strokes: Signature) {
    setSigningInk(strokes);
    setVerified(false);
  }

  function start() {
    if (!saved) return;
    setRevision(saved.revision);
    setDraft(saved.document);
    setSaveFailed(false);
    setInitialFlagged(uncertainCount(saved.document));
    baseline.current = saved.document;
    setStale(false);
    setDirty(false);
    setSearch('');
    setCategoryFilter('');
    setMode('edit');
    setError('');
    setNotice('');
  }

  function closeCell() {
    setSelected(null);
    cellButton.current?.focus();
  }

  const verifyDishes = useCallback((label: string, dishes: ChartDish[]) => {
    const targets = dishes.filter(dish => !dish.archived);
    const remaining = targets.flatMap(dish => dish.cells).filter(cell => verifyCell(cell) !== cell);
    if (!remaining.length || !window.confirm(
      `Verify ${remaining.length} cells for ${label}? I checked the ingredients, supplier specifications and cross-contact risks. ` +
      'I confirm the existing markings and that no allergen was identified for the blank cells being verified. ' +
      'Leave any unconfirmed information for individual review.'
    )) return;
    const ids = new Set(targets.map(dish => dish.id));
    mutate(document => ({ ...document, categories: document.categories.map(category => ({
      ...category, dishes: category.dishes.map(dish => ids.has(dish.id) ? { ...dish, cells: dish.cells.map(verifyCell) } : dish),
    })) }));
  }, [mutate]);

  const editor = useMemo(() => editing && draft ? {
    category: (category: ChartDocument['categories'][number], index: number) => {
      const order = (from: number, to: number) => mutate(document => ({ ...document, categories: moved(document.categories, from, to) }));
      return <div className="allergen-edit-controls" onDragOver={event => { if (drag.current && !drag.current.category) event.preventDefault(); }}
        onDrop={event => {
          event.preventDefault();
          if (drag.current && !drag.current.category) order(draft.categories.findIndex(item => item.id === drag.current?.id), index);
          drag.current = null;
        }}>
        <Reorder label={category.name} index={index} count={draft.categories.length} move={to => order(index, to)} start={() => { drag.current = { id: category.id }; }} />
        <input aria-label={'Category name ' + (index + 1)} value={category.name} maxLength={120}
          onChange={event => changeCategory(category.id, entry => ({ ...entry, name: event.target.value }))} />
        <button type="button" className="btn btn-secondary" onClick={() => changeCategory(category.id, entry => ({
          ...entry, dishes: [...entry.dishes, { id: crypto.randomUUID(), name: 'New dish', archived: false, underlined: false,
            cells: columns.map(() => ({ ...emptyCell, uncertain: true })) }],
        }))}>Add dish</button>
        {signer && category.dishes.some(dish => !dish.archived && dish.cells.some(cell => verifyCell(cell) !== cell)) &&
          <button type="button" className="btn btn-secondary" aria-label={`Verify category ${category.name}`}
            onClick={() => verifyDishes(category.name, category.dishes)}>Verify category</button>}
      </div>;
    },
    dish: (category: ChartDocument['categories'][number], dish: ChartDocument['categories'][number]['dishes'][number], index: number) => {
      const order = (from: number, to: number) => changeCategory(category.id, entry => ({ ...entry, dishes: moved(entry.dishes, from, to) }));
      return <div className="allergen-edit-dish" onDragOver={event => { if (drag.current?.category === category.id) event.preventDefault(); }}
        onDrop={event => {
          event.preventDefault();
          if (drag.current?.category === category.id) order(category.dishes.findIndex(item => item.id === drag.current?.id), index);
          drag.current = null;
        }}>
        <Reorder label={dish.name} index={index} count={category.dishes.length} move={to => order(index, to)} start={() => { drag.current = { id: dish.id, category: category.id }; }} />
        <input aria-label={'Dish name · ' + category.name + ' · ' + (index + 1)} value={dish.name} maxLength={120}
          onChange={event => changeDish(dish.id, entry => ({ ...entry, name: event.target.value }))} />
        {signer && !dish.archived && dish.cells.some(cell => verifyCell(cell) !== cell) &&
          <button type="button" className="underline" aria-label={`Verify dish ${dish.name}`} onClick={() => verifyDishes(dish.name, [dish])}>Verify dish</button>}
        <button type="button" className="underline allergen-archive" onClick={() => changeDish(dish.id, entry => ({ ...entry, archived: !entry.archived }))}>{dish.archived ? 'Restore' : 'Archive'}</button>
      </div>;
    },
    cell: (dish: ChartDocument['categories'][number]['dishes'][number], column: number) => {
      const cell = dish.cells[column];
      return <button type="button" className="allergen-cell-button" disabled={dish.archived}
        aria-label={`${dish.name} · ${columns[column]} · ${cellDescription(cell)}${cell.removable ? ' · Can be removed' : ''}${needsReview(cell) ? ' · Needs Head Chef review' : ''}`}
        onClick={event => {
          const rect = event.currentTarget.getBoundingClientRect();
          cellButton.current = event.currentTarget;
          setSelected({ dishId: dish.id, column, x: Math.max(8, Math.min(rect.left, innerWidth - 320)),
            y: Math.max(8, Math.min(rect.bottom, innerHeight - 350)) });
        }}>{cell.value}{needsReview(cell) && <sup aria-hidden="true">?</sup>}</button>;
    },
  } : undefined, [editing, draft, mutate, changeCategory, changeDish, signer, verifyDishes]);
  const selectedDish = selected && draft?.categories.flatMap(category => category.dishes).find(dish => dish.id === selected.dishId);
  const signature = published?.verifierName && published.publishedAt ? { name: published.verifierName, publishedAt: published.publishedAt, signature: published.signature } : undefined;

  const publicationReasons = [
    !signer && 'A Super User must sign and publish this chart.',
    (busy || saving) && 'Wait for the current action to finish.',
    stale && 'Reopen the latest draft before publishing.',
    dirty && 'Save the draft before publishing.',
    saved?.publishedAt && revision === saved.revision && 'This revision is already published.',
    !draft?.chartDate && 'Set the chart date.',
    flagged > 0 && `${flagged} cells need Head Chef review.`,
    !draft?.categories.some(category => category.dishes.some(dish => !dish.archived)) && 'Add at least one active dish.',
  ].filter(Boolean);
  return <section className="allergen-page">
    {mode === 'view' && <PublicationRefresh revision={published?.revision ?? null} />}
    <h1 className="page-title allergen-toolbar">Allergen Chart</h1>
    <div className="allergen-toolbar flex flex-wrap items-end gap-2">
      {!editing && active && <>
        <label>Search dish<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
        <label>Filter category<select value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}>
          <option value="">All categories</option>
          {active?.categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select></label>
      </>}
      {mode === 'view' && published && <>
        <a className="btn btn-secondary" href="/api/allergen-chart/pdf">Download PDF</a>
        <button className="btn btn-secondary" onClick={() => window.print()}>Print chart</button>
      </>}
      {mode === 'view' && editable && (saved
        ? <button className="btn" onClick={start}>{saved.publishedAt ? 'Edit chart' : 'Continue editing draft'}</button>
        : <button className="btn" disabled={busy} onClick={() => void perform('import')}>Import November chart as draft</button>)}
      {mode === 'view' && editable && <Link href="/allergen-chart?history=1" className="btn btn-secondary">Version history</Link>}
      {mode !== 'view' && <>
        <button className="btn btn-secondary" disabled={busy} onClick={() => setMode(editing ? 'preview' : 'edit')}>{editing ? 'Preview chart' : 'Back to editor'}</button>
        <button className="btn" disabled={busy || saving || !dirty || stale} aria-describedby="draft-save-status" onClick={() => void perform('save')}>Save draft</button>
        <button className="btn btn-secondary" disabled={!!publicationReasons.length} aria-describedby={publicationReasons.length ? "publication-reasons" : undefined}
          onClick={() => { setConfirming(true); selectInk(savedSignature ?? []); }}>Review and sign</button>
        <button className="btn btn-secondary" disabled={busy || saving} onClick={() => {
          if (dirty && !window.confirm('Discard unsaved changes? The last saved draft will remain available.')) return;
          setMode('view');
          if (stale) router.refresh();
          setConfirming(false);
          setError('');
          setSearch('');
          setCategoryFilter('');
        }}>Cancel editing</button>
      </>}
    </div>
    <div className="allergen-toolbar allergen-notice">
      {mode !== 'view' && <>
        <p id="draft-save-status" role="status">{saving ? 'Saving' : saveFailed ? 'Save failed' : dirty ? 'Unsaved changes' : 'All changes saved'}</p>
        <label className="allergen-review-progress">
          {flagged} cells remain unverified
          <progress max={Math.max(initialFlagged, flagged, 1)} value={flagged ? Math.max(initialFlagged - flagged, 0) : Math.max(initialFlagged, 1)} />
        </label>
      </>}
      {mode === 'view' && published && <p>Published version {published.revision} · Verified by {published.verifierName} on {formatSigningDate(published.publishedAt!)}.</p>}
      {mode === 'view' && !published && <p>No verified allergen chart has been published.</p>}
      {mode === 'view' && editable && saved && !saved.publishedAt && <>
        <p>Draft saved · Version {saved.revision}. {published ? 'Readers see the last published version.' : 'The draft is visible to chart editors only.'}</p>
        <p>{uncertainCount(saved.document) > 0 && `${uncertainCount(saved.document)} cells need Head Chef review. `}
          {!saved.document.chartDate && 'Set the chart date. '}
          Review and save any changes, then have a Super User sign and publish.</p>
      </>}
      {mode !== 'view' && !!publicationReasons.length && <ul id="publication-reasons" aria-label="Reasons publication is unavailable">
        {publicationReasons.map(reason => <li key={String(reason)}>{reason}</li>)}
      </ul>}
      {editing && <p>Use Verify dish or Verify category after checking every cell. A verified blank means no allergen was identified.</p>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
    {editing && draft && <div className="allergen-toolbar flex flex-wrap items-end gap-2 mb-3">
      <label>Chart date<input type="date" value={draft.chartDate} disabled={busy} onChange={event => mutate(document => ({ ...document, chartDate: event.target.value }))} /></label>
      <button className="btn btn-secondary" disabled={busy} onClick={() => mutate(document => ({
        ...document, categories: [...document.categories, { id: crypto.randomUUID(), name: 'New category', dishes: [] }],
      }))}>Add category</button>
    </div>}
    {confirming && draft && <section className="allergen-toolbar card space-y-3 mb-3" aria-label="Confirm publication">
      <h2 className="section-title">Review publication changes</h2>
      <p>{changes.length} changed allergen cells compared with the published chart.</p>
      {!!changes.length && <details><summary>View changed cells</summary>
        <ul className="allergen-change-list">{changes.map(change => <li key={change.dishId + ':' + change.column}>
          {change.dishName} · {columns[change.column]} · {change.previousValue || (change.previousConfirmedAbsent ? 'No identified allergen' : 'Unknown')} → {change.newValue || (change.newConfirmedAbsent ? 'No identified allergen' : 'Unknown')}
          {' · Removable '}{change.previousRemovable ? 'yes' : 'no'} → {change.newRemovable ? 'yes' : 'no'}
        </li>)}</ul>
      </details>}
      {signer && <fieldset disabled={busy} className="allergen-signing-controls">
        <legend>Head Chef to Sign &amp; Date:</legend>
        <p>{signer.name} · The date and time are recorded in Europe/London when you publish.</p>
        <SignaturePad strokes={signingInk} onChange={selectInk} disabled={busy} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary" disabled={!signingInk.length} onClick={() => selectInk([])}>Clear signature</button>
          {savedSignature && <button type="button" className="btn btn-secondary" onClick={() => selectInk(savedSignature)}>Use saved signature</button>}
          <button type="button" className="btn btn-secondary" disabled={!hasSigningInk}
            onClick={() => void storeSignature(signingInk)}>{savedSignature ? 'Update signature' : 'Save signature for future use'}</button>
          {savedSignature && <button type="button" className="btn btn-secondary" onClick={() => {
            if (window.confirm('Clear your saved signature from future use? Published signatures will be kept.')) {
              selectInk([]);
              void storeSignature(null);
            }
          }}>Remove saved signature</button>}
        </div>
      </fieldset>}
      {(!hasSigningInk || !verified) && <ul id="verification-required">
        {!hasSigningInk && <li>Draw or select your saved signature.</li>}
        {!verified && <li>Confirm verification and signing under your name.</li>}
      </ul>}
      <label className="allergen-check"><input type="checkbox" disabled={!hasSigningInk || busy} checked={verified}
        onChange={event => setVerified(event.target.checked)} /> I have verified the chart and agree to sign and publish this version under my name.</label>
      <div className="flex gap-2">
        <button className="btn btn-secondary" disabled={busy} onClick={() => setConfirming(false)}>Cancel</button>
        <button className="btn" disabled={!hasSigningInk || !verified || !!publicationReasons.length}
          aria-describedby={!hasSigningInk || !verified ? "verification-required" : undefined} onClick={() => void perform('publish')}>Confirm and publish</button>
      </div>
    </section>}
    {shown && <fieldset disabled={busy} className="allergen-chart-frame"><div className="allergen-scroll allergen-screen" role="region" aria-label="Scrollable allergen chart" tabIndex={0}>
      {shown.categories.length ? <ChartTable chart={shown} verified={mode === 'view' ? signature : undefined} editor={editor} /> : <p>No dishes match.</p>}
    </div></fieldset>}
    {mode === 'view' && published && <div className="allergen-print"><ChartTable chart={published.document} verified={signature} /></div>}
    {selected && selectedDish && <CellEditor key={selected.dishId + ':' + selected.column}
      canVerify={!!signer} cell={selectedDish.cells[selected.column]} label={selectedDish.name + ' · ' + columns[selected.column]}
      x={selected.x} y={selected.y} close={closeCell} apply={(cell: ChartCell) => {
        changeDish(selected.dishId, dish => ({ ...dish, cells: dish.cells.map((old, index) => index === selected.column ? cell : old) }));
        closeCell();
      }} />}
  </section>;
}
