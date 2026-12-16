import { useEffect, useState } from 'react'
import type { ActiveStudySession } from '../../domain/study'
import { observeStudyTimer } from './studyTimer'
import type { TimedTurn } from './studyTimer'

const count = new Intl.NumberFormat('fa-IR').format

export default function StudyClock({
  session,
  onClaim,
  onExpire,
  onError,
}: {
  session: ActiveStudySession
  onClaim: (session: ActiveStudySession) => TimedTurn | undefined
  onExpire: (turn: TimedTurn, retry?: boolean) => string | undefined
  onError: (error: string | undefined) => void
}) {
  const [initialTurn] = useState(session)
  const [clock, setClock] = useState({ seconds: 15, warning: false })
  const [failedTurn, setFailedTurn] = useState<TimedTurn>()

  useEffect(() => observeStudyTimer({
    visibility: document,
    claimTurn: () => onClaim(initialTurn),
    onTick: setClock,
    onExpire: (turn) => {
      const error = onExpire(turn)
      if (error) {
        setFailedTurn(turn)
        onError(error)
      }
    },
  }), [initialTurn, onClaim, onExpire, onError])

  function retry() {
    if (!failedTurn) return
    const error = onExpire(failedTurn, true)
    if (!error) setFailedTurn(undefined)
    onError(error)
  }

  return (
    <div className="study-clock" data-warning={clock.warning}>
      <span role="timer">زمان باقی‌مانده: {count(clock.seconds)} ثانیه</span>
      {failedTurn && <button type="button" onClick={retry}>تلاش دوباره برای ثبت انقضا</button>}
    </div>
  )
}
