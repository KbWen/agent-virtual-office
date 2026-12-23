import { useEffect, useRef } from 'react'
import { useOfficeStore } from '../systems/store'
import { shouldFoldHelp } from './firstRunModel.js'

// Closes the Help that opened by itself on the first verified activity (the same signal that
// removes the first-run message). Returns the call that marks a Help as opened by the user.
export function useFoldAutoHelp({ open, close, dialogRef }) {
  const auto = useRef(open)
  const hasStatus = useOfficeStore((s) => s.hasEverReceivedStatus)
  useEffect(() => {
    const focusInside = !!dialogRef.current?.contains(document.activeElement)
    if (shouldFoldHelp({ hasStatus, open, auto: auto.current, focusInside })) close()
  }, [hasStatus])
  return () => { auto.current = false }
}
