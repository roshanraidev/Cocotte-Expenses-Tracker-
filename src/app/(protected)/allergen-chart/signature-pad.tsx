'use client';

import { useRef, type PointerEvent } from 'react';
import { signatureHeight, signaturePointLimit, signatureStrokeLimit, signatureWidth, type Signature } from '@/lib/allergen-chart/signature';
import { SignatureInk } from './signature-ink';

export function SignaturePad({ strokes, onChange, disabled }: {
  strokes: Signature;
  onChange: (signature: Signature) => void;
  disabled: boolean;
}) {
  const pointer = useRef<number | null>(null);
  const ink = useRef(strokes);
  function collect(event: PointerEvent<SVGSVGElement>, start: boolean) {
    if (disabled || (start ? pointer.current !== null || event.button !== 0 : pointer.current !== event.pointerId)) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = Math.round(Math.max(0, Math.min(signatureWidth, (event.clientX - bounds.left) / bounds.width * signatureWidth)));
    const y = Math.round(Math.max(0, Math.min(signatureHeight, (event.clientY - bounds.top) / bounds.height * signatureHeight)));
    const point: Signature[number][number] = [x, y];
    const current = start ? strokes : ink.current;
    if (current.reduce((count, stroke) => count + stroke.length, 0) >= signaturePointLimit || (start && current.length >= signatureStrokeLimit)) return;
    if (start) {
      event.currentTarget.setPointerCapture(event.pointerId);
      pointer.current = event.pointerId;
      ink.current = [...current, [point]];
    } else {
      const stroke = current.at(-1);
      if (!stroke || stroke.at(-1)?.every((coordinate, index) => coordinate === point[index])) return;
      ink.current = [...current.slice(0, -1), [...stroke, point]];
    }
    onChange(ink.current);
  }
  return <SignatureInk className="allergen-signature-pad" preserveAspectRatio="none" strokes={strokes}
    role="img" aria-label="Draw handwritten signature" onPointerDown={event => collect(event, true)}
    onPointerMove={event => collect(event, false)} onPointerUp={event => {
      collect(event, false);
      if (pointer.current === event.pointerId) pointer.current = null;
    }} onLostPointerCapture={() => { pointer.current = null; }} onPointerCancel={() => { pointer.current = null; }} />;
}
