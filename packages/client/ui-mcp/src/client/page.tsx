/** MCP connection list and staged editor. */
import { useCallback, useState, type ChangeEvent } from 'react'
import { Button, Input, Modal, IconPlusOutlineRegular, type SettingsFormScopeSnapshot } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-mcp/remote'
import { serverSchema, type McpServer, type McpSettings } from '../config.ts'
import css from './page.module.css'

import type { ProbeResult } from '../types.ts'
/** Renderer-injected state and operations owned by the MCP settings plugin. */
export interface McpSettingsFace {
  hooks: {
    configuration: HostObservable<SettingsFormScopeSnapshot<McpSettings>>
    activity: HostObservable<{ saving: boolean; result: 'saved' | 'saveFailed' | null }>
  }
  save(servers: McpServer[], revision: number | undefined): Promise<boolean>
  test(server: McpServer): Promise<ProbeResult>
}
type Props = PropsRuntime<'settings.section'> & PropsLocale<'settings.mcp'> & InjectFace<McpSettingsFace>
type Editor = { original: string | null; server: McpServer; servers: McpServer[]; revision: number | undefined }

function ConnectionEditor({ editor, t, save, test, close, saving }: {
  editor: Editor
  t: Props['t']
  save: Props['save']
  test: Props['test']
  close: () => void
  saving: boolean
}) {
  const [server, setServer] = useState(editor.server)
  const [headers, setHeaders] = useState(JSON.stringify(server.headers, null, 2))
  const [args, setArgs] = useState(JSON.stringify(server.args))
  const [env, setEnv] = useState(JSON.stringify(server.env, null, 2))
  const [testing, setTesting] = useState(false)
  const [result, setResult] = useState<ProbeResult | null>(null)
  const [invalid, setInvalid] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const busy = saving || testing
  const update = useCallback((patch: Partial<McpServer>): void => {
    setServer(value => ({ ...value, ...patch })); setResult(null); setInvalid(false)
  }, [])
  const resolve = useCallback((): McpServer | undefined => {
    try {
      const headerValue: unknown = JSON.parse(headers)
      const argValue: unknown = JSON.parse(args)
      const envValue: unknown = JSON.parse(env)
      const parsed = serverSchema.safeParse({ ...server, headers: headerValue, args: argValue, env: envValue })
      if (!parsed.success || editor.servers.some(item => item.name === parsed.data.name && item.name !== editor.original)) return undefined
      return parsed.data
    } catch (_invalidJson) { return undefined }
  }, [headers, args, env, server, editor.servers, editor.original])
  const check = useCallback(async (): Promise<void> => {
    const value = resolve()
    if (!value) { setInvalid(true); return }
    setTesting(true); setResult(null); setInvalid(false)
    try { setResult(await test(value)) } catch (_testFailure) { setResult({ ok: false, code: 'connection' }) }
    finally { setTesting(false) }
  }, [resolve, test])
  const submit = useCallback(async (): Promise<void> => {
    const value = resolve()
    if (!value) { setInvalid(true); return }
    const servers = editor.original === null ? [...editor.servers, value]
      : editor.servers.map(item => item.name === editor.original ? value : item)
    setSaveFailed(false)
    if (await save(servers, editor.revision)) close()
    else setSaveFailed(true)
  }, [resolve, editor.original, editor.servers, editor.revision, save, close])
  const closeEditor = useCallback(() => { if (!busy) close() }, [busy, close])
  const changeField = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.currentTarget
    if (name === 'timeoutMs') update({ timeoutMs: Number(value) * 1000 })
    else update({ [name]: value })
  }, [update])
  return <Modal open title={t(editor.original === null ? 'add' : 'edit')} closeLabel={t('close')}
    onClose={closeEditor} className={css.dialog ?? ''} contentClassName={css.dialogContent ?? ''}
    footer={<div className={css.actions}>
      <Button disabled={busy} onClick={check}>{t(testing ? 'testing' : 'test')}</Button>
      <Button variant="primary" disabled={busy} onClick={submit}>{t(saving ? 'saving' : 'save')}</Button>
    </div>}>
    <div className={css.form}>
      <label>{t('name')}<Input name="name" value={server.name} disabled={busy} onChange={changeField} /></label>
      <p className={css.hint}>{t('nameHint')}</p>
      <label>{t('transport')}<select value={server.transport} disabled={busy}
        onChange={(event) => { update({ transport: event.target.value === 'stdio' ? 'stdio' : 'streamable-http' }) }}>
        <option value="streamable-http">{t('http')}</option><option value="stdio">{t('stdio')}</option>
      </select></label>
      {server.transport === 'streamable-http'
        ? <label>{t('url')}<Input name="url" value={server.url} placeholder={t('endpointPlaceholder')} disabled={busy}
          onChange={changeField} /></label>
        : <><p className={css.hint}>{t('localHint')}</p>
          <label>{t('command')}<Input name="command" value={server.command} disabled={busy} onChange={changeField} /></label>
          <label>{t('args')}<textarea value={args} disabled={busy} onChange={(event) => { setArgs(event.target.value); setResult(null) }} /></label>
        </>}
      <details><summary>{t('advanced')}</summary><div className={css.form}>
        {server.transport === 'streamable-http'
          ? <label>{t('headers')}<textarea value={headers} autoComplete="off" spellCheck={false} disabled={busy}
            onChange={(event) => { setHeaders(event.target.value); setResult(null) }} /></label>
          : <><label>{t('env')}<textarea value={env} autoComplete="off" spellCheck={false} disabled={busy}
            onChange={(event) => { setEnv(event.target.value); setResult(null) }} /></label>
          <label>{t('cwd')}<Input name="cwd" value={server.cwd} disabled={busy} onChange={changeField} /></label></>}
        <label>{t('timeout')}<Input type="number" min={1} max={300} name="timeoutMs" value={server.timeoutMs / 1000} disabled={busy}
          onChange={changeField} /></label>
        <p className={css.hint}>{t('secrets')}</p>
      </div></details>
      {saveFailed && <p role="alert" className={css.notice}>{t('saveFailed')}</p>}
      {invalid && <p role="alert" className={css.notice}>{t('invalid')}</p>}
      {result && (result.ok ? <div role="status" className={css.notice}><p>{t('success')}</p>
        {result.tools.length ? <ul>{result.tools.map(tool => <li key={tool}>{tool}</li>)}</ul> : <p>{t('noTools')}</p>}
      </div> : <p role="alert" className={css.notice}>{t(result.code === 'timeout' ? 'timeoutError' : result.code)}</p>)}
    </div>
  </Modal>
}

/** Render configuration and keep unsaved drafts scoped to an explicit editor instance. */
export function McpSettingsPage(props: Props) {
  const { t, save, test } = props
  const config = props.useConfiguration(value => value)
  const activity = props.useActivity(value => value)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [removing, setRemoving] = useState<McpServer | null>(null)
  const servers = config.value?.servers ?? []
  const locked = !config.writable || activity.saving
  const edit = useCallback((server?: McpServer): void => { setEditor({ original: server?.name ?? null, revision: config.revision, servers,
    server: server ?? { name: '', enabled: true, transport: 'streamable-http', url: '', headers: {}, command: '', args: [], env: {}, cwd: '', timeoutMs: 15000 } }) }, [config.revision, servers])
  const add = useCallback(() => { edit() }, [edit])
  const closeEditor = useCallback(() => { setEditor(null) }, [])
  const closeRemoval = useCallback(() => { if (!activity.saving) setRemoving(null) }, [activity.saving])
  const remove = useCallback(() => {
    if (removing === null) return
    void save(servers.filter(item => item.name !== removing.name), config.revision).then((ok) => { if (ok) setRemoving(null) })
  }, [save, servers, removing, config.revision])
  const toggle = useCallback((server: McpServer) => {
    void save(servers.map(item => item.name === server.name ? { ...item, enabled: !item.enabled } : item), config.revision)
  }, [save, servers, config.revision])
  return <section className={css.page}>
    <p className={css.brand}>{t('brand')}</p>
    <div className={css.heading}><div><h2>{t('title')}</h2><p className={css.hint}>{t('intro')}</p></div>
      <Button variant="primary" disabled={locked || config.status !== 'ready'} icon={<IconPlusOutlineRegular size={16} />}
        onClick={add}>{t('add')}</Button></div>
    {config.status === 'loading' && <p>{t('loading')}</p>}
    {config.status !== 'loading' && config.status !== 'ready' && <p role="alert">{t('unavailable')}</p>}
    {config.status === 'ready' && <>
      {!config.writable && <p>{t('readOnly')}</p>}
      {!servers.length && <div className={css.empty}><h3>{t('empty')}</h3><p>{t('emptyHint')}</p></div>}
      {servers.map(server => <ServerCard key={server.name} server={server} locked={locked}
        edit={edit} toggle={toggle} remove={setRemoving} t={t} />)}
    </>}
    {activity.result && <p role={activity.result === 'saveFailed' ? 'alert' : 'status'} className={css.hint}>{t(activity.result)}</p>}
    {editor && <ConnectionEditor editor={editor} t={t} save={save} test={test}
      saving={activity.saving} close={closeEditor} />}
    {removing && <Modal open title={t('removeTitle')} description={t('removeHint')} closeLabel={t('close')}
      onClose={closeRemoval}
      footer={<Button disabled={activity.saving} onClick={remove}>{t('remove')}</Button>} />}
  </section>
}

function ServerCard({ server, locked, edit, toggle, remove, t }: {
  server: McpServer
  locked: boolean
  edit: (server: McpServer) => void
  toggle: (server: McpServer) => void
  remove: (server: McpServer) => void
  t: Props['t']
}) {
  const editServer = useCallback(() => { edit(server) }, [edit, server])
  const toggleServer = useCallback(() => { toggle(server) }, [toggle, server])
  const removeServer = useCallback(() => { remove(server) }, [remove, server])
  return (<article className={css.card}>
    <div className={css.description}><div className={css.row}><h3>{server.name}</h3>
      <span className={css.badge} data-enabled={server.enabled}>{t(server.enabled ? 'enabled' : 'disabled')}</span></div>
    <p className={css.hint}>{t(server.transport === 'stdio' ? 'stdio' : 'http')}</p>
    <p className={css.endpoint}>{server.transport === 'stdio' ? server.command : server.url.split('?')[0]}</p></div>
    <div className={css.actions}><Button disabled={locked} onClick={editServer}>{t('edit')}</Button>
      <Button disabled={locked} onClick={toggleServer}>{t(server.enabled ? 'disable' : 'enable')}</Button>
      <Button disabled={locked} onClick={removeServer}>{t('remove')}</Button></div>
  </article>
  )
}
