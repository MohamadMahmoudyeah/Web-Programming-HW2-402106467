import { useState } from 'react'
import type { Settings } from '../../domain/models'

export default function SettingsPage({
  settings,
  onChange,
}: {
  settings: Settings
  onChange: (settings: Settings) => string | undefined
}) {
  const [error, setError] = useState<string>()

  function selectUnit(intervalUnit: Settings['intervalUnit']) {
    setError(onChange({ ...settings, intervalUnit }))
  }

  return (
    <>
      <h1>تنظیمات</h1>
      <fieldset className="panel editor-form">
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
        <small>واحد انتخابی هنگام ثبت پاسخ‌های بعدی اعمال می‌شود.</small>
        {error && <p className="form-error" role="alert">{error}</p>}
      </fieldset>
    </>
  )
}
