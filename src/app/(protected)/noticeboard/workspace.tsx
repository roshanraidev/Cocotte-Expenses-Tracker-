'use client';

import { useRef, useState, type FormEvent } from 'react';
import { Bell, FileText, Pin } from 'lucide-react';
import { noticeCategories, noticeChanged, noticeDate, noticeFileLimit } from '@/lib/noticeboard-shared';
import { announcementHistory, archiveAnnouncement, readAnnouncement, saveAnnouncement } from './actions';
import { NoticeMessage } from './message';

type Attachment = { id: string; mime: string; name: string };
type Notice = {
  id: string; title: string; message: string; authorName: string; revision: number; editVersion: number;
  category: keyof typeof noticeCategories; pinned: boolean; urgent: boolean; read: boolean; acknowledged: boolean;
  publishedAt: string | null; archivedAt: string | null; attachments: Attachment[];
};
type Filter = 'All updates' | 'Important' | 'Unread' | 'Drafts' | 'Archived';
type Preview = { title: string; message: string; category: string; pinned: boolean; urgent: boolean; files: string[] };
const important = (notice: Notice) => notice.urgent || notice.category === 'IMPORTANT';

function NoticeEditor({ notice, close }: { notice: Notice | null; close: () => void }) {
  const form = useRef<HTMLFormElement>(null);
  const message = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState('');

  function format(prefix: string, suffix = '') {
    const field = message.current!;
    const { selectionStart: start, selectionEnd: end } = field;
    const selection = field.value.slice(start, end);
    const content = prefix === '- ' && selection ? selection.split('\n').map(line => prefix + line).join('\n') : prefix + selection + suffix;
    field.setRangeText(content, start, end, 'end');
    field.focus();
    if (!selection) field.setSelectionRange(start + prefix.length, start + prefix.length);
  }

  function showPreview() {
    if (!form.current?.reportValidity()) return;
    const input = new FormData(form.current);
    const uploads = ['image', 'pdf'].flatMap(key => {
      const file = input.get(key);
      return file instanceof File && file.size ? [file.name] : [];
    });
    const kept = notice?.attachments.filter(file => !input.has('remove-' + file.id) &&
      !(input.get(file.mime === 'application/pdf' ? 'pdf' : 'image') as File)?.size).map(file => file.name) ?? [];
    setPreview({
      title: String(input.get('title')), message: String(input.get('message')),
      category: noticeCategories[input.get('category') as keyof typeof noticeCategories],
      pinned: input.has('pinned'), urgent: input.has('urgent'), files: [...kept, ...uploads],
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    const button = (event.nativeEvent as SubmitEvent).submitter;
    const input = new FormData(event.currentTarget);
    input.set('intent', button instanceof HTMLButtonElement ? button.value : notice?.publishedAt ? 'update' : 'draft');
    if (['image', 'pdf'].some(key => {
      const file = input.get(key);
      return file instanceof File && file.size > noticeFileLimit;
    })) { setError('Each attachment must be 4 MB or smaller.'); return; }
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await saveAnnouncement(input);
      if (result.error) setError(result.error);
      else {
        window.dispatchEvent(new Event(noticeChanged));
        close();
      }
    } catch {
      setError('The announcement could not be saved. Try again.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return <section className="notice-card" aria-label={notice ? 'Edit announcement' : 'New announcement'}>
    <h2>{notice ? 'Edit announcement' : 'New announcement'}</h2>
    <form ref={form} className="notice-editor" onSubmit={submit}>
      {notice && <><input type="hidden" name="id" value={notice.id} /><input type="hidden" name="editVersion" value={notice.editVersion} /></>}
      <fieldset disabled={busy} hidden={!!preview} className="notice-fields">
        <label>Title<input name="title" required maxLength={140} defaultValue={notice?.title} /></label>
        <label>Category<select name="category" defaultValue={notice?.category ?? 'GENERAL_NEWS'}>
          {Object.entries(noticeCategories).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select></label>
        <div>
          <label htmlFor="notice-message">Message</label>
          <div className="notice-format" role="group" aria-label="Message formatting">
            <button type="button" onClick={() => format('**', '**')}><strong>Bold</strong></button>
            <button type="button" onClick={() => format('*', '*')}><em>Italic</em></button>
            <button type="button" onClick={() => format('- ')}>List</button>
          </div>
          <textarea id="notice-message" ref={message} name="message" rows={7} maxLength={8000} required defaultValue={notice?.message} />
        </div>
        <div className="notice-options">
          <label><input type="checkbox" name="pinned" defaultChecked={notice?.pinned} /> Pin announcement</label>
          <label><input type="checkbox" name="urgent" defaultChecked={notice?.urgent} /> Mark as urgent</label>
        </div>
        <div className="notice-files">
          <label>Image (optional)<input name="image" type="file" accept="image/jpeg,image/png,image/webp" /></label>
          <label>PDF (optional)<input name="pdf" type="file" accept="application/pdf" /></label>
          <small>One image and one PDF, up to 4 MB each</small>
          {notice?.attachments.map(file => <label className="notice-remove" key={file.id}>
            <input type="checkbox" name={'remove-' + file.id} /> Remove {file.name}
          </label>)}
        </div>
      </fieldset>
      {preview && <article className="notice-preview" aria-label="Announcement preview">
        <p className="notice-meta">{preview.category}{preview.pinned && ' · Pinned'}{preview.urgent && ' · Urgent'}</p>
        <h3>{preview.title}</h3>
        <NoticeMessage message={preview.message} />
        {!!preview.files.length && <p>Attachments · {preview.files.join(', ')}</p>}
      </article>}
      {error && <p role="alert">{error}</p>}
      <div className="notice-actions">
        <button className="btn btn-secondary" type="button" disabled={busy} onClick={close}>Cancel</button>
        <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => preview ? setPreview(null) : showPreview()}>{preview ? 'Back to editor' : 'Preview'}</button>
        {!notice?.publishedAt && <button className="btn btn-secondary" type="submit" value="draft" disabled={busy}>Save as draft</button>}
        <button className="btn" type="submit" value={notice?.publishedAt ? 'update' : 'publish'} disabled={busy}>
          {busy ? 'Saving…' : notice?.publishedAt ? 'Save changes' : 'Publish immediately'}
        </button>
      </div>
    </form>
  </section>;
}

function NoticeCard({ notice, editor, edit }: { notice: Notice; editor: boolean; edit: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<Awaited<ReturnType<typeof announcementHistory>>>();
  const [showHistory, setShowHistory] = useState(false);
  const active = !!notice.publishedAt && !notice.archivedAt;

  async function task(action: () => Promise<{ error: string }>) {
    setBusy(true);
    setError('');
    try {
      const result = await action();
      if (result.error) setError(result.error);
      else window.dispatchEvent(new Event(noticeChanged));
    } catch {
      setError('The update could not be saved. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function toggleHistory() {
    setShowHistory(!showHistory);
    if (showHistory) return;
    setHistory(undefined);
    setError('');
    try { setHistory(await announcementHistory(notice.id)); }
    catch { setError('Read history could not be loaded.'); setShowHistory(false); }
  }

  return <article className="notice-card">
    <div className="notice-meta">
      <span>{noticeCategories[notice.category]}</span>
      {notice.pinned && <span><Pin size={14} />Pinned</span>}
      {notice.urgent && <span className="notice-urgent"><Bell size={14} />Urgent</span>}
      {active && !notice.read && <span>Unread</span>}
      {notice.archivedAt ? <span>Archived</span> : !notice.publishedAt && <span>Draft</span>}
    </div>
    <h2>{notice.title}</h2>
    <p className="notice-byline">{notice.authorName}{notice.publishedAt && <> · <time dateTime={notice.publishedAt}>{noticeDate.format(new Date(notice.publishedAt))}</time></>}</p>
    <NoticeMessage message={notice.message} />
    {!!notice.attachments.length && <ul className="notice-attachments" aria-label="Attachments">
      {notice.attachments.map(file => <li key={file.id}><a href={'/api/noticeboard/attachments/' + file.id}
        target="_blank" rel="noopener noreferrer"><FileText size={16} />{file.name}</a></li>)}
    </ul>}
    <div className="notice-actions">
      {active && !notice.read && <button type="button" className="btn btn-secondary" disabled={busy}
        onClick={() => void task(() => readAnnouncement(notice.id, notice.revision, false))}>Mark as read</button>}
      {active && important(notice) && (notice.acknowledged ? <span>Acknowledged</span> : <button type="button" className="btn" disabled={busy}
        onClick={() => void task(() => readAnnouncement(notice.id, notice.revision, true))}>Acknowledge</button>)}
      {editor && <>
        {!notice.archivedAt && <button type="button" className="notice-link" onClick={edit}>Edit</button>}
        <button type="button" className="notice-link" disabled={busy} onClick={() => void task(() => archiveAnnouncement(notice.id, !notice.archivedAt))}>
          {notice.archivedAt ? 'Restore' : 'Archive'}
        </button>
        {notice.publishedAt && <button type="button" className="notice-link" aria-expanded={showHistory} onClick={() => void toggleHistory()}>
          Read and acknowledgement history
        </button>}
      </>}
    </div>
    {showHistory && <section className="notice-history" aria-label="Read and acknowledgement history">
      {!history ? <p>Loading history…</p> : history.length === 0 ? <p>No read receipts yet.</p> :
        <ul>{history.map(row => <li key={row.userId + ':' + row.revision}>
          <strong>{row.name}</strong> · Version {row.revision} · Read {noticeDate.format(new Date(row.readAt))}
          {row.acknowledgedAt && <> · Acknowledged {noticeDate.format(new Date(row.acknowledgedAt))}</>}
        </li>)}</ul>}
    </section>}
    {error && <p role="alert">{error}</p>}
  </article>;
}

export function Noticeboard({ editor, notices }: { editor: boolean; notices: Notice[] }) {
  const [filter, setFilter] = useState<Filter>('All updates');
  const [editing, setEditing] = useState<Notice | null | undefined>();
  const filters: Filter[] = ['All updates', 'Important', 'Unread', ...(editor ? ['Drafts', 'Archived'] as const : [])];
  const visible = notices.filter(notice => {
    if (filter === 'Archived') return !!notice.archivedAt;
    if (notice.archivedAt) return false;
    if (filter === 'Drafts') return !notice.publishedAt;
    return !!notice.publishedAt && (filter !== 'Important' || important(notice)) && (filter !== 'Unread' || !notice.read);
  });

  return <section className="noticeboard">
    <header className="notice-heading">
      <div><h1 className="page-title">Kitchen Noticeboard</h1><p>Everything your team needs to know.</p></div>
      {editor && editing === undefined && <button className="btn" type="button" onClick={() => setEditing(null)}>New announcement</button>}
    </header>
    {editing !== undefined && <NoticeEditor key={editing?.id ?? 'new'} notice={editing} close={() => setEditing(undefined)} />}
    <div className="notice-filters" aria-label="Filter announcements" role="group">
      {filters.map(option => <button type="button" key={option} aria-pressed={option === filter} onClick={() => setFilter(option)}>{option}</button>)}
    </div>
    <div className="notice-list">
      {visible.map(notice => <NoticeCard key={notice.id} notice={notice} editor={editor} edit={() => setEditing(notice)} />)}
      {visible.length === 0 && <p className="notice-empty">No announcements in this view.</p>}
    </div>
  </section>;
}
