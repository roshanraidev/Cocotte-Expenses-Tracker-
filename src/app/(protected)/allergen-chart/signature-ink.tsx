import type { SVGProps } from 'react';
import { signatureHeight, signatureWidth, type Signature } from '@/lib/allergen-chart/signature';

export function SignatureInk({ strokes, ...props }: SVGProps<SVGSVGElement> & { strokes: Signature }) {
  return <svg viewBox={`0 0 ${signatureWidth} ${signatureHeight}`} {...props}>
    {strokes.map((stroke, index) => stroke.length === 1
      ? <circle key={index} cx={stroke[0][0]} cy={stroke[0][1]} r="1.35" fill="currentColor" />
      : <polyline key={index} points={stroke.map(point => point.join(',')).join(' ')}
        fill="none" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" />)}
  </svg>;
}
