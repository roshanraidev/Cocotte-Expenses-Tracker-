'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChartCell } from '@/lib/allergen-chart/document';

export function CellEditor({ cell, label, x, y, close, apply }: {
  cell: ChartCell; label: string; x: number; y: number;
  close: () => void; apply: (cell: ChartCell) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const options = ['', 'X', 'M', 'C'];
  const [value, setValue] = useState(cell.value);
  const [specific, setSpecific] = useState(!options.includes(cell.value));
  const [removable, setRemovable] = useState(cell.removable);
  const [uncertain, setUncertain] = useState(cell.uncertain);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return <dialog ref={dialog} className="allergen-popover" style={{ left: x, top: y }}
    onCancel={close} onClick={event => { if (event.target === event.currentTarget) close(); }} aria-label={label}>
    <form className="space-y-2" onSubmit={event => {
      event.preventDefault();
      apply({ value: value.trim(), removable, uncertain });
    }}>
      <p className="font-semibold">{label}</p>
      <label>Allergen value<select autoFocus value={specific ? 'specific' : value} onChange={event => {
        const next = event.target.value;
        setSpecific(next === 'specific');
        setValue(next === 'specific' ? '' : next);
      }}>
        <option value="">Blank / not recorded</option>
        <option value="X">X — Contains</option>
        <option value="M">M — May contain</option>
        <option value="C">C — Cross contamination</option>
        <option value="specific">Specific allergen type</option>
      </select></label>
      {specific && <label>Type<input value={value} onChange={event => setValue(event.target.value)} required maxLength={30} /></label>}
      <label className="allergen-check"><input type="checkbox" checked={removable} onChange={event => setRemovable(event.target.checked)} /> Can be removed</label>
      <label className="allergen-check"><input type="checkbox" checked={uncertain} onChange={event => setUncertain(event.target.checked)} /> Needs Head Chef review</label>
      <div className="flex gap-2 justify-end"><button type="button" className="btn btn-secondary" onClick={close}>Cancel</button><button className="btn">Apply</button></div>
    </form>
  </dialog>;
}
