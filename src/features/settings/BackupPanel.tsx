import { useId, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { downloadBackup, readBackup } from '../../data/backup'
import type { BackupIssue } from '../../data/backup'
import type { Library } from '../../domain/library'

type ImportState =
  | { status: 'idle' | 'cancelled' | 'saved' }
  | { status: 'reading'; name: string }
  | { status: 'failed'; message: string }
  | { status: 'preview'; request: number; name: string; library: Library; saveError?: string }

const errorMessages: Record<BackupIssue, string> = {
  'invalid-json': 'فایل JSON ناقص یا خراب است.',
  'unknown-version': 'نسخهٔ این فایل پشتیبانی نمی‌شود.',
  shape: 'ساختار فایل با قالب پشتیبان لایتنر سازگار نیست.',
  deck: 'یکی از مجموعه‌های فایل فیلد نامعتبر دارد.',
  card: 'یکی از کارت‌های فایل فیلد نامعتبر دارد. متن، جعبه و موعد مرور را بررسی کنید.',
  'duplicate-deck-id': 'فایل شناسهٔ مجموعهٔ تکراری دارد.',
  'duplicate-deck-name': 'فایل نام مجموعهٔ تکراری دارد.',
  'duplicate-card-id': 'فایل شناسهٔ کارت تکراری دارد.',
  'orphan-card': 'یکی از کارت‌های فایل به مجموعه‌ای ناموجود ارجاع می‌دهد.',
  cloze: 'متن یا ارتباط منبع Cloze با کارت‌های آن نامعتبر است.',
  unreadable: 'خواندن فایل ممکن نشد. دوباره فایل را انتخاب کنید.',
}
const count = new Intl.NumberFormat('fa-IR').format

export default function BackupPanel({
  library,
  hasActiveSession,
  onReplace,
}: {
  library: Library
  hasActiveSession: boolean
  onReplace: (library: Library) => string | undefined
}) {
  const [state, setState] = useState<ImportState>({ status: 'idle' })
  const [exportError, setExportError] = useState<string>()
  const latestRead = useRef(0)
  const fileInputId = useId()
  const fileMessageId = useId()

  async function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return

    const request = ++latestRead.current
    setState({ status: 'reading', name: file.name })
    const result = await readBackup(file)
    if (request !== latestRead.current) return

    setState(result.library
      ? { status: 'preview', request, name: file.name, library: result.library }
      : { status: 'failed', message: errorMessages[result.issue] })
  }

  function confirmReplacement() {
    if (state.status !== 'preview' || state.request !== latestRead.current) return

    const error = onReplace(state.library)
    setState(error ? { ...state, saveError: error } : { status: 'saved' })
  }

  function cancelReplacement() {
    if (state.status === 'preview' && state.request === latestRead.current) {
      setState({ status: 'cancelled' })
    }
  }

  function exportFile() {
    try {
      downloadBackup(library)
      setExportError(undefined)
    } catch {
      setExportError('آماده‌سازی فایل پشتیبان برای دانلود ممکن نشد.')
    }
  }

  return (
    <section className="panel editor-form" aria-labelledby="transfer-title">
      <h2 id="transfer-title" className="form-title">انتقال داده‌ها</h2>
      <div>
        <button type="button" onClick={exportFile}>دانلود پشتیبان JSON</button>
        {exportError && <p className="form-error" role="alert">{exportError}</p>}
      </div>
      <div className="file-picker">
        <input
          id={fileInputId}
          className="file-input"
          type="file"
          accept=".json,application/json"
          aria-describedby={state.status === 'idle' ? undefined : fileMessageId}
          onChange={selectFile}
        />
        <label className="file-trigger" htmlFor={fileInputId}>انتخاب فایل پشتیبان JSON</label>
      </div>
      {state.status === 'reading' && <p id={fileMessageId} className="file-status" data-reading="true" role="status">در حال خواندن <bdi>{state.name}</bdi>…</p>}
      {state.status === 'failed' && <p id={fileMessageId} className="form-error" role="alert">{state.message} ورود فایل انجام نشد.</p>}
      {state.status === 'preview' && (
        <div className="stack">
          <p id={fileMessageId} className="file-status" role="status"><bdi>{state.name}</bdi> · {count(state.library.decks.length)} مجموعه و {count(state.library.cards.length)} کارت</p>
          <p>مجموعه‌ها و کارت‌های فعلی با محتوای این فایل جایگزین می‌شوند. تنظیمات فعلی حفظ می‌شوند.</p>
          {hasActiveSession && <p>در صورت جایگزینی موفق، جلسهٔ مطالعهٔ فعال پاک می‌شود.</p>}
          {state.saveError && <p className="form-error" role="alert">{state.saveError}</p>}
          <div className="page-links">
            <button type="button" className="action-link" onClick={confirmReplacement}>تأیید جایگزینی</button>
            <button type="button" onClick={cancelReplacement}>لغو جایگزینی</button>
          </div>
        </div>
      )}
      {state.status === 'saved' && <p id={fileMessageId} className="file-status" role="status">مجموعه‌ها و کارت‌های فایل جایگزین شدند.</p>}
      {state.status === 'cancelled' && <p id={fileMessageId} className="file-status" role="status">جایگزینی لغو شد.</p>}
    </section>
  )
}
