/** State Grid capability workspace; all network and credential work remains on the Host. */
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Button, Input, type SettingsFormScopeSnapshot } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { AccountStatus, AiArtifact, AiInput, AiResult, AiCatalogSettings, AiTask, Capability } from '../types.ts'
import { messageKey } from './locales.ts'
import css from './page.module.css'

/** UI operations injected by the Host-bound client plugin. */
export interface AiFace {
  hooks: { configuration: HostObservable<SettingsFormScopeSnapshot<AiCatalogSettings>> }
  save(value: AiCatalogSettings, revision: number | undefined): Promise<boolean>
  account(): Promise<AccountStatus>
  list(): Promise<AiTask[]>
  run(method: 'login' | 'logout' | 'resume' | 'cancel', first?: string, second?: string): Promise<AiResult>
  submit(input: AiInput): Promise<AiResult>
  artifact(id: string, name: string): Promise<AiArtifact>
}
type Props = PropsRuntime<'settings.section'> & PropsLocale<'settings.intranetAi'> & InjectFace<AiFace>
/**
 * Render connection setup, account authorization and capability tasks.
 * @param props - localized injected operations.
 * @returns settings workspace.
 */
export function AiPage(props: Props) {
  const { t } = props
  const config = props.useConfiguration(value => value)
  const [models, setModels] = useState('')
  const [voices, setVoices] = useState('')
  const [account, setAccount] = useState('')
  const [password, setPassword] = useState('')
  const [auth, setAuth] = useState<AccountStatus>({ connected: false, account: '' })
  const [kind, setKind] = useState<Capability>('image')
  const [text, setText] = useState('')
  const [model, setModel] = useState('')
  const [voice, setVoice] = useState('')
  const [size, setSize] = useState('1024x1024')
  const [count, setCount] = useState(1)
  const [speed, setSpeed] = useState(1)
  const [instructions, setInstructions] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const accountKey = useRef('')
  const [tasks, setTasks] = useState<AiTask[]>([])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [media, setMedia] = useState<Record<string, AiArtifact>>({})
  useEffect(() => {
    if (config.value) {
      setModels(config.value.imageModels.join('\n'))
      setVoices(config.value.voices.join('\n'))
    }
  }, [config.value])
  useEffect(() => {
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const refresh = async (): Promise<void> => {
      try {
        const a = await props.account()
        const items = await props.list()
        if (live) {
          const key = a.account
          if (accountKey.current !== key) {
            accountKey.current = key
            setMedia({})
          }
          setAuth(a)
          setTasks(items)
        }
      } catch (_readFailure) {
        if (live) setNotice('connectionFailed')
      } finally {
        if (live)
          timer = setTimeout(() => {
            void refresh()
          }, 2000)
      }
    }
    setMedia({})
    setTasks([])
    setAuth({ connected: false, account: '' })
    accountKey.current = ''
    void refresh()
    return () => {
      live = false
      if (timer) clearTimeout(timer)
    }
  }, [props.account, props.list])
  const perform = useCallback(async (action: () => Promise<AiResult>): Promise<void> => {
    setBusy(true)
    setNotice('')
    try {
      const result = await action()
      setNotice(result.code)
    } catch (_operationFailure) {
      setNotice('localFailure')
    } finally {
      setBusy(false)
    }
  }, [])
  const saveCapabilitySettings = useCallback(async (): Promise<AiResult> => {
    try {
      const imageModels = models
        .split('\n')
        .map(x => x.trim())
        .filter(Boolean)
      const voiceIds = voices
        .split('\n')
        .map(x => x.trim())
        .filter(Boolean)
      if (!imageModels.length || !voiceIds.length) return { ok: false, code: 'invalidInput' }
      const ok = await props.save({ imageModels, voices: voiceIds }, config.revision)
      setMedia({})
      return { ok, code: ok ? 'saved' : 'localFailure' }
    } catch (_saveFailure) {
      return { ok: false, code: 'localFailure' }
    }
  }, [models, voices, props.save, config.revision])
  const submit = useCallback(async (): Promise<AiResult> => {
    let fileBase64: string | undefined
    if (kind === 'ocr') {
      if (!file || file.size > 20971520) return { ok: false, code: 'invalidInput' }
      fileBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
          if (typeof reader.result !== 'string') reject(new Error('invalidInput'))
          else resolve(reader.result.slice(reader.result.indexOf(',') + 1))
        }
        reader.onerror = () => {
          reject(new Error('invalidInput'))
        }
        reader.readAsDataURL(file)
      })
    }
    return props.submit({
      capability: kind,
      text,
      ...(model ? { model } : {}),
      ...(voice ? { voice } : {}),
      size,
      n: count,
      speed,
      instructions,
      ...(file ? { filename: file.name } : {}),
      ...(fileBase64 ? { fileBase64 } : {}),
    })
  }, [kind, file, props.submit, text, model, voice, size, count, speed, instructions])
  const saveSettings = useCallback(() => { void perform(saveCapabilitySettings) }, [perform, saveCapabilitySettings])
  const submitTask = useCallback(() => { void perform(submit) }, [perform, submit])
  const logout = useCallback(() => {
    void perform(async () => {
      const result = await props.run('logout')
      setAuth({ connected: false, account: '' }); setMedia({}); setTasks([])
      return result
    })
  }, [perform, props.run])
  const login = useCallback(() => {
    void perform(async () => {
      try { return await props.run('login', account, password) }
      finally { setPassword('') }
    })
  }, [perform, props.run, account, password])
  const changeInput = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.currentTarget
    switch (name) {
      case 'account': setAccount(value); break
      case 'password': setPassword(value); break
      case 'size': setSize(value); break
      case 'count': setCount(Number(value)); break
      case 'speed': setSpeed(Number(value)); break
      case 'instructions': setInstructions(value); break
    }
  }, [])
  const chooseImage = useCallback(() => { setKind('image') }, [])
  const chooseTts = useCallback(() => { setKind('tts') }, [])
  const chooseOcr = useCallback(() => { setKind('ocr') }, [])
  const choose = { image: chooseImage, tts: chooseTts, ocr: chooseOcr }
  const taskActions = useMemo(() => Object.fromEntries(tasks.map(task => [task.id, {
    resume: () => { void perform(() => props.run('resume', task.id)) },
    cancel: () => { void perform(() => props.run('cancel', task.id)) },
    preview: Object.fromEntries(task.files.map(name => [name, () => {
      void perform(async () => {
        const key = accountKey.current
        const result = await props.artifact(task.id, name)
        if (key !== accountKey.current) return { ok: false, code: 'accountChanged' }
        setMedia(value => ({ ...value, [`${task.id}/${name}`]: result }))
        return { ok: true, code: '' }
      })
    }])),
  }])), [tasks, perform, props.run, props.artifact])
  return (
    <section className={css.page}>
      <header className={css.heading}>
        <p className={css.brand}>{t('brand')}</p>
        <h2>{t('title')}</h2>
        <p>{t('intro')}</p>
      </header>
      <div className={css.connections}>
        <details className={css.card}>
          <summary>{t('connection')}</summary>
          <div className={css.form}>
            <div className={css.columns}>
              <label>
                {t('models')}
                <textarea
                  value={models}
                  disabled={busy}
                  onChange={(e) => {
                    setModels(e.target.value)
                  }}
                />
              </label>
              <label>
                {t('voices')}
                <textarea
                  value={voices}
                  disabled={busy}
                  onChange={(e) => {
                    setVoices(e.target.value)
                  }}
                />
              </label>
            </div>
            <div className={css.actions}>
              <Button
                disabled={busy || !config.writable}
                variant="primary"
                onClick={saveSettings}
              >
                {t('save')}
              </Button>
            </div>
          </div>
        </details>
        <div className={css.card}>
          <h3>{t('account')}</h3>
          {auth.connected ? (
            <>
              <p className={css.connected}>
                {t('authorized')} · {auth.account}
              </p>
              <Button
                disabled={busy}
                onClick={logout}
              >
                {t('logout')}
              </Button>
            </>
          ) : (
            <div className={css.form}>
              <label>
                {t('account')}
                <Input
                  aria-label={t('account')}
                  name="account" value={account}
                  autoComplete="username"
                  disabled={busy}
                  onChange={changeInput}
                />
              </label>
              <label>
                {t('password')}
                <Input
                  aria-label={t('password')}
                  type="password"
                  autoComplete="off"
                  name="password" value={password}
                  disabled={busy}
                  onChange={changeInput}
                />
              </label>
              <Button
                variant="primary"
                disabled={busy || !account.trim() || !password}
                onClick={login}
              >
                {t('login')}
              </Button>
            </div>
          )}
          <p className={css.hint}>{t('accountHint')}</p>
        </div>
      </div>
      {notice && (
        <p className={css.notice} role="status">
          {t(messageKey(notice))}
        </p>
      )}
      <div className={css.card}>
        <div className={css.tabs}>
          {(['image', 'tts', 'ocr'] as const).map(value => (
            <Button
              key={value}
              variant={kind === value ? 'primary' : 'outline'}
              disabled={busy}
              onClick={choose[value]}
            >
              {t(value)}
            </Button>
          ))}
        </div>
        <div className={css.form}>
          {kind !== 'ocr' ? (
            <label>
              {t('text')}
              <textarea
                maxLength={2000}
                value={text}
                disabled={busy}
                onChange={(e) => {
                  setText(e.target.value)
                }}
              />
            </label>
          ) : (
            <label>
              {t('file')}
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff"
                disabled={busy}
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null)
                }}
              />
            </label>
          )}
          <div className={css.columns}>
            {kind === 'image' && (
              <>
                <label>
                  {t('model')}
                  <select
                    value={model}
                    onChange={(e) => {
                      setModel(e.target.value)
                    }}
                  >
                    {(config.value?.imageModels ?? []).map(id => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t('size')}
                  <Input
                    name="size" value={size}
                    onChange={changeInput}
                  />
                </label>
                <label>
                  {t('count')}
                  <Input
                    type="number"
                    min={1}
                    max={3}
                    name="count" value={count}
                    onChange={changeInput}
                  />
                </label>
              </>
            )}
            {kind === 'tts' && (
              <>
                <label>
                  {t('voice')}
                  <select
                    value={voice}
                    onChange={(e) => {
                      setVoice(e.target.value)
                    }}
                  >
                    {(config.value?.voices ?? []).map(id => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t('speed')}
                  <Input
                    type="number"
                    min={0.25}
                    max={4}
                    step={0.1}
                    name="speed" value={speed}
                    onChange={changeInput}
                  />
                </label>
                <label>
                  {t('instructions')}
                  <Input
                    name="instructions" value={instructions}
                    onChange={changeInput}
                  />
                </label>
              </>
            )}
          </div>
          <div>
            <Button
              variant="primary"
              disabled={busy || !auth.connected}
              onClick={submitTask}
            >
              {t(busy ? 'busy' : 'submit')}
            </Button>
          </div>
        </div>
      </div>
      <h3>{t('tasks')}</h3>
      {!tasks.length && (
        <div className={css.empty}>
          <h3>{t('empty')}</h3>
          <p>{t('emptyHint')}</p>
        </div>
      )}
      {tasks.map(task => (
        <article className={css.card} key={task.id}>
          <div className={css.taskHeading}>
            <strong>{t(task.capability)}</strong>
            <span className={css.badge}>{t(messageKey(task.status))}</span>
          </div>
          {task.notice && <p className={css.notice}>{t(messageKey(task.notice))}</p>}
          {task.truncated && (
            <p className={css.notice}>
              {t('truncated')} {task.pages} / {task.totalPages}
            </p>
          )}
          {task.markdown && <pre className={css.markdown}>{task.markdown}</pre>}
          {task.previewTruncated && <p className={css.hint}>{t('previewHint')}</p>}
          <div className={css.actions}>
            {task.remoteId > 0 && !['failed', 'canceled'].includes(task.status) && (
              <Button
                disabled={busy}
                onClick={taskActions[task.id]?.resume}
              >
                {t('resume')}
              </Button>
            )}
            {['queued', 'running'].includes(task.status) && (
              <Button
                disabled={busy}
                onClick={taskActions[task.id]?.cancel}
              >
                {t('cancel')}
              </Button>
            )}
          </div>
          {task.files.map((name) => {
            const asset = media[`${task.id}/${name}`]
            const url = asset ? `data:${asset.mime};base64,${asset.base64}` : ''
            return (
              <div className={css.artifact} key={name}>
                {asset ? (
                  <>
                    {asset.mime.startsWith('image/') && <img src={url} alt={name} />}
                    {asset.mime.startsWith('audio/') && <audio controls src={url} />}
                    <a download={name} href={url}>
                      {t('download')} · {name}
                    </a>
                  </>
                ) : (
                  <Button
                    disabled={busy}
                    onClick={taskActions[task.id]?.preview[name]}
                  >
                    {t('preview')} · {name}
                  </Button>
                )}
              </div>
            )
          })}
        </article>
      ))}
    </section>
  )
}
