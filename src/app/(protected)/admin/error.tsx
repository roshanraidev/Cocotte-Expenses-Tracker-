'use client';

export default function AdminError({ reset }: { reset: () => void }) {
  return <section className="card">
    <h1 className="page-title">Unable to load this page</h1>
    <button className="btn mt-4" onClick={reset}>Try again</button>
  </section>;
}
