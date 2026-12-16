import { useState } from 'react'
import type { Library } from '../../domain/library'
import type { Settings } from '../../domain/models'
import BackupPanel from './BackupPanel'

export default function SettingsPage({
  settings,
  onChange,
  library,
  hasActiveSession,
  onReplace,
}: {
  settings: Settings
  onChange: (settings: Settings) => string | undefined
  library: Library
  hasActiveSession: boolean
  onReplace: (library: Library) => string | undefined
}) {
  const [error, setError] = useState<string>()

  function selectUnit(intervalUnit: Settings['intervalUnit']) {
    setError(onChange({ ...settings, intervalUnit }))
  }

  return (
    <>
      <h1>تنظیمات</h1>
      <div className="settings-layout">
        <section className="panel">
          <fieldset className="editor-form" aria-describedby="interval-help">
            <legend>واحد فاصلهٔ مرور</legend>
            <div className="page-links">
              <label className="unit-option">
                <input
                  type="radio"
                  name="interval-unit"
                  value="days"
                  checked={settings.intervalUnit === 'days'}
                  onChange={() => selectUnit('days')}
                />
                روز
              </label>
              <label className="unit-option">
                <input
                  type="radio"
                  name="interval-unit"
                  value="minutes"
                  checked={settings.intervalUnit === 'minutes'}
                  onChange={() => selectUnit('minutes')}
                />
                دقیقه (حالت آزمایشی)
              </label>
            </div>
            <small id="interval-help">واحد انتخابی هنگام ثبت پاسخ‌های بعدی اعمال می‌شود.</small>
            {error && <p className="form-error" role="alert">{error}</p>}
          </fieldset>
        </section>
        <BackupPanel library={library} hasActiveSession={hasActiveSession} onReplace={onReplace} />
      </div>
    </>
  )
}
