'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChartCell } from '@/lib/allergen-chart/document';

export function CellEditor({ canVerify, cell, label, x, y, close, apply }: {
  canVerify: boolean; cell: ChartCell; label: string; x: number; y: number;
  close: () => void; apply: (cell: ChartCell) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const options = ['', 'X', 'M', 'C'];
  const [value, setValue] = useState(cell.value);
  const [specific, setSpecific] = useState(!options.includes(cell.value));
  const [removable, setRemovable] = useState(cell.removable);
  const [confirmedAbsent, setConfirmedAbsent] = useState(!!cell.confirmedAbsent);
  const [uncertain, setUncertain] = useState(cell.uncertain);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return <dialog ref={dialog} className="allergen-popover" style={{ left: x, top: y }}
    onCancel={close} onClick={event => { if (event.target === event.currentTarget) close(); }} aria-label={label}>
    <form className="space-y-2" onSubmit={event => {
      event.preventDefault();
      const absent = confirmedAbsent && !value.trim() && !removable;
      apply({ value: value.trim(), removable, uncertain: absent ? false : uncertain, ...(absent && { confirmedAbsent: true as const }) });
    }}>
      <p className="font-semibold">{label}</p>
      <label>Allergen value<select autoFocus value={specific ? 'specific' : value} onChange={event => {
        const next = event.target.value;
        setConfirmedAbsent(false);
        setSpecific(next === 'specific');
        setValue(next === 'specific' ? '' : next);
      }}>
        <option value="">Blank</option>
        <option value="X">X — Contains</option>
        <option value="M">M — May contain</option>
        <option value="C">C — Cross contamination</option>
        <option value="specific">Specific allergen type</option>
      </select></label>
      {specific && <label>Type<input value={value} onChange={event => setValue(event.target.value)} required maxLength={30} /></label>}
      <label className="allergen-check"><input type="checkbox" checked={removable} onChange={event => { setRemovable(event.target.checked); setConfirmedAbsent(false); }} /> Can be removed</label>
      {canVerify && !specific && !value && !removable && <label className="allergen-check">
        <input type="checkbox" checked={confirmedAbsent} onChange={event => setConfirmedAbsent(event.target.checked)} />
        I checked the ingredients, supplier specifications and cross-contact risks and identified no allergen.
      </label>}
      {!!value && <label className="allergen-check"><input type="checkbox" checked={uncertain} onChange={event => setUncertain(event.target.checked)} /> Needs Head Chef review</label>}
      <div className="flex gap-2 justify-end"><button type="button" className="btn btn-secondary" onClick={close}>Cancel</button><button className="btn">Apply</button></div>
    </form>
  </dialog>;
}
