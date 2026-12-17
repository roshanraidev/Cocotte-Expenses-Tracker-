'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Minus, Plus } from 'lucide-react';

const maximumScale = 3;
const zoomStep = 1.25;

type Point = { x: number; y: number };
type Pinch = { distance: number; scale: number; anchor: Point };

export function ChartViewport({ editing, children }: { editing: boolean; children: ReactNode }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const fitRef = useRef(1);
  const scaleRef = useRef(1);
  const fittedRef = useRef(true);
  const suppressClickUntil = useRef(0);
  const [zoom, setZoom] = useState({ scale: 1, fit: 1 });

  function applyScale(requested: number, anchor?: Point, midpoint?: Point) {
    const viewport = viewportRef.current;
    const canvas = canvasRef.current;
    if (!viewport || !canvas) return;
    const scale = Math.min(maximumScale, Math.max(fitRef.current / 2, requested));
    const center = midpoint ?? { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 };
    const content = anchor ?? {
      x: (viewport.scrollLeft + center.x) / scaleRef.current,
      y: (viewport.scrollTop + center.y) / scaleRef.current,
    };
    scaleRef.current = scale;
    canvas.style.zoom = String(scale);
    viewport.scrollLeft = content.x * scale - center.x;
    viewport.scrollTop = content.y * scale - center.y;
    setZoom({ scale, fit: fitRef.current });
  }

  useEffect(() => {
    const viewport = viewportRef.current!;
    const canvas = canvasRef.current!;
    let measuredWidth = 0;
    function fitWidth() {
      const available = viewport.clientWidth;
      if (!available || available === measuredWidth) return;
      measuredWidth = available;
      const chartWidth = Math.max(editing ? 1430 : 1080, available);
      const oldFit = fitRef.current;
      fitRef.current = available / chartWidth;
      canvas.style.width = chartWidth + 'px';
      if (fittedRef.current) {
        applyScale(fitRef.current, { x: 0, y: viewport.scrollTop / scaleRef.current }, { x: 0, y: 0 });
      } else {
        applyScale(scaleRef.current * fitRef.current / oldFit);
      }
    }

    const observer = new ResizeObserver(fitWidth);
    observer.observe(viewport);
    fitWidth();

    let pinch: Pinch | null = null;
    function contacts(event: TouchEvent) {
      const [first, second] = Array.from(event.touches);
      const bounds = viewport.getBoundingClientRect();
      return {
        distance: Math.max(1, Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY)),
        midpoint: {
          x: (first.clientX + second.clientX) / 2 - bounds.left,
          y: (first.clientY + second.clientY) / 2 - bounds.top,
        },
      };
    }
    function begin(event: TouchEvent) {
      if (event.touches.length !== 2 || !Array.from(event.touches).every(touch => touch.target instanceof Node && viewport.contains(touch.target))) return;
      if ((window.visualViewport?.scale ?? 1) > 1.01) return;
      const { distance, midpoint } = contacts(event);
      pinch = {
        distance, scale: scaleRef.current, anchor: {
          x: (viewport.scrollLeft + midpoint.x) / scaleRef.current,
          y: (viewport.scrollTop + midpoint.y) / scaleRef.current,
        },
      };
      if (event.cancelable) event.preventDefault();
      suppressClickUntil.current = performance.now() + 350;
    }
    function move(event: TouchEvent) {
      if (!pinch || event.touches.length !== 2) return;
      if (event.cancelable) event.preventDefault();
      const { distance, midpoint } = contacts(event);
      fittedRef.current = false;
      applyScale(pinch.scale * distance / pinch.distance, pinch.anchor, midpoint);
    }
    function end() {
      if (pinch) suppressClickUntil.current = performance.now() + 350;
      pinch = null;
    }
    viewport.addEventListener('touchstart', begin, { passive: false });
    viewport.addEventListener('touchmove', move, { passive: false });
    viewport.addEventListener('touchend', end);
    viewport.addEventListener('touchcancel', end);
    return () => {
      observer.disconnect();
      viewport.removeEventListener('touchstart', begin);
      viewport.removeEventListener('touchmove', move);
      viewport.removeEventListener('touchend', end);
      viewport.removeEventListener('touchcancel', end);
    };
  }, [editing]);

  function zoomBy(multiplier: number) {
    fittedRef.current = false;
    applyScale(scaleRef.current * multiplier);
  }

  return <div className="allergen-screen">
    <div className="allergen-zoom-toolbar" role="group" aria-label="Allergen chart zoom">
      <button type="button" aria-label="Zoom out" disabled={zoom.scale <= zoom.fit / 2} onClick={() => zoomBy(1 / zoomStep)}>
        <Minus size={17} aria-hidden="true" />
      </button>
      <output aria-label="Chart zoom level">{Math.round(zoom.scale * 100)}%</output>
      <button type="button" aria-label="Zoom in" disabled={zoom.scale >= maximumScale} onClick={() => zoomBy(zoomStep)}>
        <Plus size={17} aria-hidden="true" />
      </button>
      <button type="button" onClick={() => {
        fittedRef.current = true;
        applyScale(fitRef.current, { x: 0, y: viewportRef.current!.scrollTop / scaleRef.current }, { x: 0, y: 0 });
      }}>Fit to screen</button>
    </div>
    <div ref={viewportRef} className="allergen-scroll" role="region" aria-label="Scrollable allergen chart" tabIndex={0}
      onClickCapture={event => {
        if (event.detail && performance.now() < suppressClickUntil.current) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}>
      <div ref={canvasRef} className="allergen-canvas">{children}</div>
    </div>
  </div>;
}
