'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { LiveRefresh } from '@/components/live-refresh';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import {
  changedCells, columns, emptyCell, uncertainCount, type ChartCell, type ChartDocument,
} from '@/lib/allergen-chart/document';
import { changeAllergenChart } from './actions';
import { CellEditor } from './cell-editor';
import { ChartTable } from './chart-table';

type Version = { revision: number; document: ChartDocument; verifierName: string | null; publishedAt: string | null };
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

export function ChartWorkspace({ published, working, editable }: { published: Version | null; working: Version | null; editable: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('view');
  const [draft, setDraft] = useState<ChartDocument | null>(null);
  const [revision, setRevision] = useState(working?.revision ?? 0);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [verified, setVerified] = useState(false);
  const [selected, setSelected] = useState<{ dishId: string; column: number; x: number; y: number } | null>(null);
  const drag = useRef<Drag | null>(null);
  const cellButton = useRef<HTMLButtonElement | null>(null);
  const editing = mode === 'edit';
  const active = mode === 'view' ? published?.document : draft;
  const flagged = draft ? uncertainCount(draft) : 0;
  const changes = confirming && draft ? changedCells(published?.document ?? null, draft, true) : [];
  const shown = active && (editing ? active : { ...active, categories: active.categories
    .filter(category => !categoryFilter || category.id === categoryFilter)
    .map(category => ({ ...category, dishes: category.dishes.filter(dish => !dish.archived && dish.name.toLowerCase().includes(search.trim().toLowerCase())) }))
    .filter(category => category.dishes.length) });

  function mutate(update: (document: ChartDocument) => ChartDocument) {
    setDraft(current => current ? update(current) : current);
    setDirty(true);
    setNotice('');
    setConfirming(false);
  }

  function changeCategory(categoryId: string, update: (category: ChartDocument['categories'][number]) => ChartDocument['categories'][number]) {
    mutate(document => ({ ...document, categories: document.categories.map(category => category.id === categoryId ? update(category) : category) }));
  }

  function changeDish(dishId: string, update: (dish: ChartDocument['categories'][number]['dishes'][number]) => ChartDocument['categories'][number]['dishes'][number]) {
    mutate(document => ({ ...document, categories: document.categories.map(category => ({
      ...category, dishes: category.dishes.map(dish => dish.id === dishId ? update(dish) : dish),
    })) }));
  }

  async function perform(operation: 'import' | 'save' | 'publish') {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await changeAllergenChart(operation, revision, operation === 'save' ? draft : undefined, verified);
      if (result.error) { setError(result.error); return; }
      if (result.revision !== undefined) setRevision(result.revision);
      setDirty(false);
      setConfirming(false);
      setVerified(false);
      if (operation === 'publish') setMode('view');
      setNotice(operation === 'import' ? 'November reference imported as an unpublished draft.' : operation === 'save' ? 'Draft saved.' : 'Verified chart published.');
      router.refresh();
    } catch {
      setError('The action could not be completed. Check the latest chart before retrying.');
    } finally {
      setBusy(false);
    }
  }

  function start() {
    if (!working) return;
    setRevision(working.revision);
    setDraft(working.document);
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

  const editor = editing && draft ? {
    category: (category: ChartDocument['categories'][number], index: number) => {
      const order = (from: number, to: number) => mutate(document => ({ ...document, categories: moved(document.categories, from, to) }));
      return <div className="allergen-edit-controls" onDragOver={event => { if (drag.current && !drag.current.category) event.preventDefault(); }}
        onDrop={event => {
          event.preventDefault();
          if (drag.current && !drag.current.category) order(draft.categories.findIndex(item => item.id === drag.current?.id), index);
          drag.current = null;
        }}>
        <Reorder label={category.name} index={index} count={draft.categories.length} move={to => order(index, to)} start={() => { drag.current = { id: category.id }; }} />
        <input aria-label={'Category name ' + (index + 1)} value={category.name} maxLength={120} disabled={busy}
          onChange={event => changeCategory(category.id, entry => ({ ...entry, name: event.target.value }))} />
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => changeCategory(category.id, entry => ({
          ...entry, dishes: [...entry.dishes, { id: crypto.randomUUID(), name: 'New dish', archived: false, underlined: false,
            cells: columns.map(() => ({ ...emptyCell, uncertain: true })) }],
        }))}>Add dish</button>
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
        <input aria-label={'Dish name · ' + category.name + ' · ' + (index + 1)} value={dish.name} maxLength={120} disabled={busy}
          onChange={event => changeDish(dish.id, entry => ({ ...entry, name: event.target.value }))} />
        <button type="button" className="underline" disabled={busy} onClick={() => changeDish(dish.id, entry => ({ ...entry, archived: !entry.archived }))}>{dish.archived ? 'Restore' : 'Archive'}</button>
        {!dish.archived && dish.cells.some(cell => cell.uncertain) && <button type="button" className="underline" disabled={busy}
          onClick={() => {
            if (window.confirm('Mark this dish’s flagged cells as reviewed while keeping their current values, including blanks?')) {
              changeDish(dish.id, entry => ({ ...entry, cells: entry.cells.map(cell => ({ ...cell, uncertain: false })) }));
            }
          }}>Confirm flagged cells</button>}
      </div>;
    },
    cell: (dish: ChartDocument['categories'][number]['dishes'][number], column: number) => {
      const cell = dish.cells[column];
      return <button type="button" className="allergen-cell-button" disabled={busy || dish.archived}
        aria-label={`${dish.name} · ${columns[column]} · ${cell.value || 'Not recorded'}${cell.removable ? ' · Can be removed' : ''}${cell.uncertain ? ' · Needs Head Chef review' : ''}`}
        onClick={event => {
          const rect = event.currentTarget.getBoundingClientRect();
          cellButton.current = event.currentTarget;
          setSelected({ dishId: dish.id, column, x: Math.max(8, Math.min(rect.left, innerWidth - 320)),
            y: Math.max(8, Math.min(rect.bottom, innerHeight - 350)) });
        }}>{cell.value}{cell.uncertain && <sup aria-hidden="true">?</sup>}</button>;
    },
  } : undefined;
  const selectedDish = selected && draft?.categories.flatMap(category => category.dishes).find(dish => dish.id === selected.dishId);
  const signature = published?.verifierName && published.publishedAt ? { name: published.verifierName, publishedAt: published.publishedAt } : undefined;

  return <section className="allergen-page">
    {mode === 'view' && <LiveRefresh />}
    <h1 className="page-title allergen-toolbar">Allergen Chart</h1>
    <div className="allergen-toolbar flex flex-wrap items-end gap-2">
      {!editing && <>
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
      {mode === 'view' && editable && (working
        ? <button className="btn" onClick={start}>Edit chart</button>
        : <button className="btn" disabled={busy} onClick={() => void perform('import')}>Import November chart as draft</button>)}
      {mode === 'view' && editable && <Link href="/allergen-chart?history=1" className="btn btn-secondary">Version history</Link>}
      {mode !== 'view' && <>
        <button className="btn btn-secondary" disabled={busy} onClick={() => setMode(editing ? 'preview' : 'edit')}>{editing ? 'Preview chart' : 'Back to editor'}</button>
        <button className="btn" disabled={busy || !dirty} onClick={() => void perform('save')}>Save draft</button>
        <button className="btn btn-secondary" disabled={busy || dirty || (!!working?.publishedAt && revision === working.revision)}
          onClick={() => { setConfirming(true); setVerified(false); }}>Publish changes</button>
        <button className="btn btn-secondary" disabled={busy} onClick={() => {
          if (dirty && !window.confirm('Discard unsaved changes? The last saved draft will remain available.')) return;
          setMode('view');
          setConfirming(false);
          setError('');
          setSearch('');
          setCategoryFilter('');
        }}>Cancel editing</button>
      </>}
    </div>
    <div className="allergen-toolbar allergen-notice">
      {mode === 'view' && published && <p>Published version {published.revision} · Verified by {published.verifierName} on {new Date(published.publishedAt!).toLocaleDateString('en-GB', { timeZone: 'Europe/London' })}.</p>}
      {mode === 'view' && !published && <p>No verified allergen chart has been published.</p>}
      {mode !== 'view' && <p>Unpublished draft · {flagged} cells need Head Chef review.</p>}
      <p>Blank cells mean allergen information is unrecorded.</p>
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
          {change.dishName} · {columns[change.column]} · {change.previousValue || 'Blank'} → {change.newValue || 'Blank'}
          {' · Removable '}{change.previousRemovable ? 'yes' : 'no'} → {change.newRemovable ? 'yes' : 'no'}
        </li>)}</ul>
      </details>}
      {(!!flagged || !draft.chartDate) && <p>Set the chart date and review all flagged cells before publishing.</p>}
      <label className="allergen-check"><input type="checkbox" checked={verified} onChange={event => setVerified(event.target.checked)} /> I have verified the chart and approve publication under my name.</label>
      <div className="flex gap-2">
        <button className="btn btn-secondary" onClick={() => setConfirming(false)}>Cancel</button>
        <button className="btn" disabled={!verified || busy || dirty || !!flagged || !draft.chartDate} onClick={() => void perform('publish')}>Confirm and publish</button>
      </div>
    </section>}
    {shown && <div className="allergen-scroll allergen-screen" role="region" aria-label="Scrollable allergen chart" tabIndex={0}>
      {shown.categories.length ? <ChartTable chart={shown} verified={mode === 'view' ? signature : undefined} editor={editor} /> : <p>No dishes match.</p>}
    </div>}
    {mode === 'view' && published && <div className="allergen-print"><ChartTable chart={published.document} verified={signature} /></div>}
    {selected && selectedDish && <CellEditor key={selected.dishId + ':' + selected.column}
      cell={selectedDish.cells[selected.column]} label={selectedDish.name + ' · ' + columns[selected.column]}
      x={selected.x} y={selected.y} close={closeCell} apply={(cell: ChartCell) => {
        changeDish(selected.dishId, dish => ({ ...dish, cells: dish.cells.map((old, index) => index === selected.column ? cell : old) }));
        closeCell();
      }} />}
  </section>;
}
