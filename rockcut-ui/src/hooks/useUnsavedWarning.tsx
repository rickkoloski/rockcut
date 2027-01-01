import { useEffect, useState } from 'react'
import { useBlocker, useLocation, type Location } from 'react-router-dom'
import ConfirmDialog from '../components/ConfirmDialog'

// D66 Stop 1 (task 6503): while a recipe editor (a version's, or a batch's own
// recipe) still has saves waiting or failed, leaving the page warns first:
// reload and close by the browser's own question (`beforeunload`), a link or
// Back inside the app by a "Not saved" dialog (`useBlocker`). Staying keeps
// the page; Leave anyway goes, and what didn't save is lost.

/** D73 Stop 7b: `refused` true: the save ended refused, not saved, so the page stays (it says why) instead of going. */
export default function useUnsavedWarning(unsaved: boolean, refused?: () => boolean) {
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
    if (blocker.state !== 'blocked' || unsaved) return
    if (refused?.()) blocker.reset()
    else blocker.proceed()
  }, [blocker, unsaved, refused])

  // D72 Stop 6a gap 6: a blocked Back is undone by the router with an async
  // `history.go`. On a phone the dialog pushes its own Back entry
  // (useBackCloses); pushed before that undo lands, it took the page's place
  // and Stay left the previous page's URL in the address bar. So the dialog
  // opens once the address is the page's own again.
  const location = useLocation()
  const [backAt, setBackAt] = useState<Location | null>(null)
  const blocked = blocker.state === 'blocked' ? blocker.location : null
  useEffect(() => {
    if (!blocked) return
    const onPop = () => {
      if (window.location.pathname === location.pathname) setBackAt(blocked)
    }
    window.addEventListener('popstate', onPop)
    // The undo may have landed before this listener: look once more.
    const t = setTimeout(onPop)
    return () => {
      clearTimeout(t)
      window.removeEventListener('popstate', onPop)
    }
  }, [blocked, location.pathname])
  const home = blocked != null && (backAt === blocked || window.location.pathname === location.pathname)

  return (
    <ConfirmDialog
      open={blocker.state === 'blocked' && home}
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
