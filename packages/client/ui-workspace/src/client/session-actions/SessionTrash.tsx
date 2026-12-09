/** Recoverable Session deletion and restoration surfaces. */
import { useCallback, useState } from 'react'
import { Button, IconTrashOutlineRegular, MenuItemButton, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionMenuItemProps } from '../contract/slots.ts'
import css from './SessionTrash.module.css'

/** Shared request state and authenticated mutations. */
export interface SessionTrashInjected {
  readonly hooks: { readonly trashRequest: HostObservable<SessionId | null> }
  readonly requestTrash: (sessionId: SessionId | null) => void
  readonly trashSession: (sessionId: SessionId) => Promise<void>
  readonly purgeSession: (sessionId: SessionId) => Promise<void>
  readonly restoreSession: (sessionId: SessionId) => Promise<void>
}

/** Open the deletion confirmation outside the ephemeral row menu. */
export function SessionTrashMenuItem({
  sessionId, useMenuOpenState, useSessionAccess, requestTrash, t,
}: SessionMenuItemProps<SessionTrashInjected>) {
  const [, setOpen] = useMenuOpenState()
  const allowed = useSessionAccess(sessionId, 'workspace/trashSession')
  const select = useCallback(() => { setOpen(false); requestTrash(sessionId) }, [setOpen, requestTrash, sessionId])
  if (!allowed) return null
  return <MenuItemButton icon={<IconTrashOutlineRegular size={14} />} onSelect={select}>{t('trash.delete')}</MenuItemButton>
}

/** Confirmation remains mounted if the owning row or menu disappears. */
export function SessionTrashConfirm({
  useTrashRequest, requestTrash, trashSession, t,
}: PropsRuntime<'shell.overlay'> & InjectFace<SessionTrashInjected> & PropsLocale<'workspace'>) {
  const sessionId = useTrashRequest(value => value)
  const close = useCallback(() => { requestTrash(null) }, [requestTrash])
  return sessionId === null ? null : <TrashConfirmation
    key={sessionId} sessionId={sessionId} onClose={close} onTrash={trashSession} t={t}
  />
}

function TrashConfirmation({ sessionId, onClose, onTrash, t }: PropsLocale<'workspace'> & {
  sessionId: SessionId
  onClose: () => void
  onTrash: (sessionId: SessionId) => Promise<void>
}) {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const close = useCallback(() => { if (!pending) onClose() }, [pending, onClose])
  const remove = useCallback(() => {
    if (pending) return
    setPending(true)
    void onTrash(sessionId).then(onClose, () => { setFailed(true) }).finally(() => { setPending(false) })
  }, [pending, onTrash, sessionId, onClose])
  return <Modal open title={t('trash.delete')} description={t('trash.confirm')} closeLabel={t('trash.cancel')} onClose={close}>
    {failed && <p role="alert">{t('trash.failed')}</p>}
    <Button variant="primary" disabled={pending} onClick={remove}>{t(pending ? 'trash.pending' : 'trash.delete')}</Button>
  </Modal>
}

/** Sidebar icon; the shell supplies its label and hit area. */
export function SessionTrashIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return <IconTrashOutlineRegular size={size} />
}

/** Browse recoverable deletions without opening or activating their Sessions. */
export function SessionTrashPage({ useWorkspaces, useSessions, restoreSession, purgeSession, t }: PropsRuntime<'main'> & InjectFace<SessionTrashInjected> & PropsLocale<'workspace'>) {
  const ids = useWorkspaces(state => state.trashedSessionIds) ?? []
  const sessions = useSessions(state => state.byId)
  const [pending, setPending] = useState<SessionId | null>(null)
  const [confirm, setConfirm] = useState<SessionId | null>(null)
  const [failed, setFailed] = useState<'restore' | 'purge' | null>(null)
  const restore = useCallback((id: SessionId) => {
    setPending(id); setFailed(null)
    void restoreSession(id).catch(() => { setFailed('restore') }).finally(() => { setPending(null) })
  }, [restoreSession])
  const closePurge = useCallback(() => { if (pending === null) setConfirm(null) }, [pending])
  const purge = useCallback(() => {
    if (confirm === null) return
    setPending(confirm); setFailed(null)
    void purgeSession(confirm).then(() => { setConfirm(null) }, () => { setFailed('purge'); setConfirm(null) }).finally(() => { setPending(null) })
  }, [confirm, purgeSession])
  return <section className={css.page}>
    <h1>{t('trash.title')}</h1><p>{t('trash.intro')}</p>
    {failed && <p role="alert">{t(failed === 'purge' ? 'trash.purgeFailed' : 'trash.restoreFailed')}</p>}
    {ids.length === 0 && <p>{t('trash.empty')}</p>}
    <ul>{ids.map(id => <TrashRow key={id} id={id} title={sessions[id]?.title || t('trash.untitled')}
      cwd={sessions[id]?.cwd ?? id} disabled={pending !== null} restore={restore} requestPurge={setConfirm} t={t} />)}</ul>
    {confirm !== null && <Modal open title={t('trash.purge')} description={t('trash.purgeConfirm')} closeLabel={t('trash.cancel')} onClose={closePurge}>
      <Button disabled={pending !== null} onClick={purge}>{t('trash.purge')}</Button>
    </Modal>}
  </section>
}

function TrashRow({ id, title, cwd, disabled, restore, requestPurge, t }: PropsLocale<'workspace'> & {
  id: SessionId
  title: string
  cwd: string
  disabled: boolean
  restore: (id: SessionId) => void
  requestPurge: (id: SessionId) => void
}) {
  const onRestore = useCallback(() => { restore(id) }, [restore, id])
  const onPurge = useCallback(() => { requestPurge(id) }, [requestPurge, id])
  return <li><div><strong>{title}</strong><small>{cwd}</small></div>
    <Button disabled={disabled} onClick={onRestore}>{t('trash.restore')}</Button>
    <Button disabled={disabled} onClick={onPurge}>{t('trash.purge')}</Button>
  </li>
}
