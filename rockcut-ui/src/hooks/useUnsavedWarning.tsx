import { useEffect } from 'react'
import { useBlocker } from 'react-router-dom'
import ConfirmDialog from '../components/ConfirmDialog'

// D66 Stop 1 (task 6503): while a recipe editor (a version's, or a batch's own
// recipe) still has saves waiting or failed, leaving the page warns first:
// reload and close by the browser's own question (`beforeunload`), a link or
// Back inside the app by a "Not saved" dialog (`useBlocker`). Staying keeps
// the page; Leave anyway goes, and what didn't save is lost.

export default function useUnsavedWarning(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      // Older browsers ask only when returnValue is set.
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  // Only a move to another page: a dialog's own history entry (useBackCloses) keeps the path.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => unsaved && currentLocation.pathname !== nextLocation.pathname)

  // Saved while the question was open: nothing is lost, so go.
  useEffect(() => {
    if (blocker.state === 'blocked' && !unsaved) blocker.proceed()
  }, [blocker, unsaved])

  return (
    <ConfirmDialog
      open={blocker.state === 'blocked'}
      onClose={() => blocker.reset?.()}
      onConfirm={() => blocker.proceed?.()}
      title="Not saved"
      message="Some changes haven't saved yet. If you leave now, they're lost."
      confirmLabel="Leave anyway"
      confirmColor="error"
      cancelLabel="Stay"
      testId="unsaved-warning"
    />
  )
}
