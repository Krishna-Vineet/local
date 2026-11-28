import { useCallback, useEffect, useRef, useState } from 'react'
import './App.css'
import type {
  BoothSession,
  BoothSnapshot,
  CheckoutQuote,
  Customization,
  Installation,
  PaymentOrder,
  PrintOutcome,
  ScreenId,
} from './types'
import { boothApi } from './services/api'
import { bridge } from './services/bridge'
import { renderCompositeDataUrl } from './utils/composite'
import { pairingFailure } from './services/pairing'
import { cacheSnapshot, clearCachedSnapshot, readCachedSnapshot } from './services/cache'
import { useIdleTimer } from './hooks/useIdleTimer'
import { IdleWarning } from './components/ScreenShell'
import { BoothProvider } from './context/BoothContext'
import { BootScreen, LoginScreen, StandbyScreen, WaitingScreen } from './screens/ConnectionScreens'
import { OrientationScreen, PrintCountScreen, StartScreen, TemplateScreen } from './screens/ChoiceScreens'
import { PaymentScreen } from './screens/PaymentScreen'
import { CameraScreen } from './screens/CameraScreen'
import { PhotoSelectionScreen } from './screens/PhotoSelectionScreen'
import { CustomizeScreen } from './screens/CustomizeScreen'
import { SuccessScreen } from './screens/SuccessScreen'

const defaultCustomization = (): Customization => ({
  ornament: 'none',
  filter: 'original',
  logo: null,
  title: '',
  subtitle: '',
  stickers: [],
})

const freshSession = (): BoothSession => ({
  id: `session-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  startedAt: new Date().toISOString(),
  orientation: null,
  template: null,
  prints: 1,
  digitalCopy: true,
  quote: null,
  payment: null,
  photos: [],
  selectedPhotos: [],
  customization: defaultCustomization(),
})

function targetForSnapshot(snapshot: BoothSnapshot): ScreenId {
  return snapshot.event?.status === 'live' ? 'start' : 'waiting'
}

/**
 * Where the guest's download page lives.
 *
 * The booth's settings carry the display website's base URL; if a kiosk was
 * paired before that field existed we fall back to the production site, because
 * an empty base produced a QR code with nothing behind it.
 */
const resolveDownloadWebsiteBase = (snapshotUrl?: string): string => {
  if (snapshotUrl && typeof snapshotUrl === 'string' && snapshotUrl.trim().length > 0) {
    return snapshotUrl.trim().replace(/\/+$/, '')
  }
  const fromEnv = (import.meta as any).env?.VITE_WEBSITE_URL
  if (fromEnv && typeof fromEnv === 'string' && fromEnv.trim().length > 0) {
    return fromEnv.trim().replace(/\/+$/, '')
  }
  return 'https://happypix.vercel.app'
}

function App() {
  const [screen, setScreen] = useState<ScreenId>('boot')
  const [bootMessage, setBootMessage] = useState('Checking this installation…')
  const [installation, setInstallation] = useState<Installation | null>(null)
  const [snapshot, setSnapshot] = useState<BoothSnapshot | null>(() => readCachedSnapshot())
  const [session, setSession] = useState<BoothSession>(() => freshSession())
  const [online, setOnline] = useState(true)
  const [loginBusy, setLoginBusy] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshError, setRefreshError] = useState<string | null>(null)
  const [lastEventCheckAt, setLastEventCheckAt] = useState<number | null>(null)
  const [printing, setPrinting] = useState(false)
  const [outcome, setOutcome] = useState<PrintOutcome | null>(null)
  const [lastCompositeUrl, setLastCompositeUrl] = useState<string | null>(null)
  const [isTransitioning, setIsTransitioning] = useState(false)
  const installationRef = useRef<Installation | null>(null)
  const snapshotRef = useRef<BoothSnapshot | null>(snapshot)

  const pairingEpoch = useRef(0)

  const returnToLogin = useCallback(async (reason?: unknown) => {
    const failure = pairingFailure(reason)
    pairingEpoch.current++ // Ignore requests belonging to the removed pairing.
    installationRef.current = null
    snapshotRef.current = null
    setInstallation(null)
    setSnapshot(null)
    setSession(freshSession())
    setOutcome(null)
    setLastCompositeUrl(null)
    setPrinting(false)
    setIsTransitioning(false)
    setRefreshError(null)
    setLastEventCheckAt(null)
    setRefreshing(false)
    setLoginError(failure === 'deleted'
      ? 'This booth was removed from HappyPix. Sign in to pair it again.'
      : failure ? 'This booth pairing is no longer valid. Please sign in again.' : null)
    setScreen('login')
    try { clearCachedSnapshot() } catch { /* Storage failure must not block login. */ }
    const cleanup = [Promise.resolve().then(() => bridge.clearInstallation())]
    if (failure === 'deleted') cleanup.push(Promise.resolve().then(() => bridge.clearDeviceIdentity()))
    const results = await Promise.allSettled(cleanup)
    if (results.some((result) => result.status === 'rejected')) console.warn('[booth] Could not fully clear saved pairing')
  }, [])

  const applySnapshot = useCallback((value: BoothSnapshot) => {
    snapshotRef.current = value
    setSnapshot(value)
    cacheSnapshot(value)
    setScreen(targetForSnapshot(value))
  }, [])

  useEffect(() => {
    let active = true
    async function boot() {
      const epoch = pairingEpoch.current
      let saved: Installation | null = null
      try {
        setBootMessage('Looking for a saved booth pairing…')
        saved = await bridge.getInstallation()
        if (!active || epoch !== pairingEpoch.current) return
        if (!saved) {
          await returnToLogin()
          return
        }
        setBootMessage('Securely reconnecting to HappyPix…')
        const value = await boothApi.bootstrap(saved)
        if (!active || epoch !== pairingEpoch.current) return
        installationRef.current = saved
        setInstallation(saved)
        setOnline(true)
        applySnapshot(value)
      } catch (reason) {
        if (!active || epoch !== pairingEpoch.current) return
        if (pairingFailure(reason)) { await returnToLogin(reason); return }
        installationRef.current = saved
        setInstallation(saved)
        setOnline(false)
        if (snapshotRef.current) {
          applySnapshot(snapshotRef.current)
        } else {
          setScreen('standby')
        }
      }
    }
    void boot()
    return () => {
      active = false
    }
  }, [applySnapshot, returnToLogin])

  useEffect(() => {
    const handleOnline = () => {
      setOnline(true)
      void (window as any).booth?.triggerQueueProcess?.()
    }
    const handleOffline = () => {
      setOnline(false)
    }
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  const reconnect = useCallback(async () => {
    const epoch = pairingEpoch.current
    setRefreshing(true)
    try {
      const saved = installationRef.current || (await bridge.getInstallation())
      if (!saved) { await returnToLogin(); return }
      const value = await boothApi.bootstrap(saved)
      if (epoch !== pairingEpoch.current) return
      installationRef.current = saved
      setInstallation(saved)
      setOnline(true)
      setRefreshError(null)
      setLastEventCheckAt(Date.now())
      applySnapshot(value)
      void (window as any).booth?.triggerQueueProcess?.()
    } catch (reason) {
      if (epoch !== pairingEpoch.current) return
      if (pairingFailure(reason)) { await returnToLogin(reason); return }
      setOnline(false)
    } finally {
      setRefreshing(false)
    }
  }, [applySnapshot, returnToLogin])

  useEffect(() => {
    if (!installation) return
    const heartbeat = async () => {
      const epoch = pairingEpoch.current
      try {
        const current = snapshotRef.current
        const hardware = await bridge.hardware()
        const response = await boothApi.heartbeat(installation, {
          deviceUuid: installation.deviceUuid,
          eventId: current?.event?.id ?? null,
          knownRevision: current?.revision ?? null,
          clientDateTime: new Date().toISOString(),
          hardware,
          printsTotal: hardware.printer?.printsTotal,
          shutterCount: hardware.camera?.shutterCount,
          batteryPct: hardware.camera?.batteryPct,
          printerConnected: hardware.printer?.connected,
          cameraConnected: hardware.camera?.connected,
          kioskScreenConnected: hardware.kioskScreen?.connected,
        } as any)
        if (epoch !== pairingEpoch.current) return
        setOnline(true)
        void (window as any).booth?.triggerQueueProcess?.()
        if (response.changed && response.snapshot) applySnapshot(response.snapshot)
      } catch (reason) {
        if (epoch !== pairingEpoch.current) return
        if (pairingFailure(reason)) await returnToLogin(reason)
        else setOnline(false)
      }
    }
    const first = window.setTimeout(() => void heartbeat(), 3000)
    const timer = window.setInterval(() => void heartbeat(), 2 * 60 * 1000)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
    }
  }, [installation, applySnapshot, returnToLogin])

  const resetGuestSession = useCallback(() => {
    setSession(freshSession())
    setOutcome(null)
    setLastCompositeUrl(null)
    setPrinting(false)
    setIsTransitioning(false)
    const current = snapshotRef.current
    setScreen(current ? targetForSnapshot(current) : 'login')
  }, [])

  // Transition helper: pause timer, navigate, restart timer on next screen
  const goToScreen = useCallback((next: ScreenId) => {
    const epoch = pairingEpoch.current
    setIsTransitioning(true)
    window.setTimeout(() => {
      if (epoch !== pairingEpoch.current) return
      setScreen(next)
      setIsTransitioning(false)
    }, 280)
  }, [])

  const timerScreens: ScreenId[] = ['orientation', 'templates', 'prints', 'photos', 'customize']
  const idleEnabled = timerScreens.includes(screen) && !isTransitioning && !printing
  const timeoutSeconds = snapshot?.settings.boothTimeoutSec ?? 90
  const { secondsLeft, reset: resetTimer } = useIdleTimer(idleEnabled, timeoutSeconds, resetGuestSession)

  // Reset timer whenever we arrive at a new timed screen (restart on next page)
  useEffect(() => {
    if (timerScreens.includes(screen)) {
      resetTimer()
    }
  }, [screen]) // eslint-disable-line react-hooks/exhaustive-deps

  const login = async (values: { email: string; password: string; locationLabel: string; coordinates?: GeolocationCoordinates }) => {
    setLoginBusy(true)
    setLoginError(null)
    try {
      const hardware = await bridge.hardware()
      const deviceUuid = await bridge.getDeviceUuid()
      const result = await boothApi.login({
        email: values.email,
        password: values.password,
        deviceUuid,
        deviceName: 'HappyPix Booth',
        clientDateTime: new Date().toISOString(),
        location: {
          label: values.locationLabel,
          latitude: values.coordinates?.latitude,
          longitude: values.coordinates?.longitude,
          accuracyM: values.coordinates?.accuracy,
        },
        platform: hardware.platform,
        appVersion: '0.1.0',
        display: {
          width: hardware.kioskScreen.width,
          height: hardware.kioskScreen.height,
          scaleFactor: hardware.kioskScreen.scaleFactor,
          external: hardware.kioskScreen.external,
        },
      })
      await bridge.saveInstallation(result.installation)
      installationRef.current = result.installation
      setInstallation(result.installation)
      setOnline(true)
      setRefreshError(null)
      setLastEventCheckAt(Date.now())
      applySnapshot(result.snapshot)
    } catch (reason) {
      setLoginError(reason instanceof Error ? reason.message : 'Could not pair this booth.')
    } finally {
      setLoginBusy(false)
    }
  }

  const refreshEvent = async () => {
    const epoch = pairingEpoch.current
    // The button must never be a silent no-op. Fall back to the ref (set during
    // boot even when the initial request failed) and show the outcome on screen.
    const activeInstallation = installationRef.current ?? installation
    if (!activeInstallation) {
      await returnToLogin()
      return
    }
    setRefreshing(true)
    setRefreshError(null)
    console.info('[booth] Check for event: GET /api/booth/bootstrap')
    try {
      const value = await boothApi.bootstrap(activeInstallation)
      if (epoch !== pairingEpoch.current) return
      setOnline(true)
      setLastEventCheckAt(Date.now())
      applySnapshot(value)
      console.info(`[booth] Check for event complete: ${value.event?.status ?? 'no event'}`)
    } catch (reason) {
      if (epoch !== pairingEpoch.current) return
      if (pairingFailure(reason)) { await returnToLogin(reason); return }
      const message = reason instanceof Error ? reason.message : 'Event check failed.'
      setRefreshError(message)
      setLastEventCheckAt(Date.now())
      setOnline(false)
      console.warn('[booth] Check for event failed:', message)
    } finally {
      setRefreshing(false)
    }
  }

  const requestQuote = useCallback(async (coupon?: string): Promise<CheckoutQuote> => {
    if (!installation || !snapshot?.event || !session.template) throw new Error('The event or template is no longer available.')
    return boothApi.quote(installation, {
      eventId: snapshot.event.id,
      templateId: session.template.id,
      layoutId: session.template.layout.id,
      prints: session.prints,
      digitalCopy: session.digitalCopy,
      couponCode: coupon,
    })
  }, [installation, snapshot, session.template, session.prints, session.digitalCopy])

  const createPayment = useCallback(async (quote: CheckoutQuote) => {
    if (!installation) throw new Error('This booth is not paired.')
    return boothApi.createPayment(installation, quote)
  }, [installation])

  const paymentStatus = useCallback(async (paymentId: string) => {
    if (!installation) return 'failed' as const
    return boothApi.paymentStatus(installation, paymentId)
  }, [installation])

  const completeFree = useCallback(async (quote: CheckoutQuote) => {
    if (!installation) throw new Error('This booth is not paired.')
    await boothApi.completeFree(installation, quote)
  }, [installation])

  const paymentComplete = (quote: CheckoutQuote, payment: PaymentOrder | null) => {
    setSession((current) => ({ ...current, quote, payment }))
    goToScreen('camera')
  }

  const finishAndPrint = async () => {
    if (!installation || !session.template) return
    setPrinting(true)
    let printResult: { success: boolean; jobId?: string | null; error?: string } = { success: false }
    let printError: string | null = null

    let compositeUrl: string | undefined
    try {
      compositeUrl = await renderCompositeDataUrl({
        template: session.template,
        photos: session.selectedPhotos,
        customization: session.customization,
        eventName: snapshot?.event?.name,
      })
    } catch (reason) {
      printError = reason instanceof Error ? reason.message : 'The final print could not be prepared.'
    }

    if (compositeUrl) {
      setLastCompositeUrl(compositeUrl)
    }

    let shareUrl: string | null = null
    let enqueueSucceeded = false
    let enqueueError: string | null = null
    const template = session.template
    if (!template) return

    // 1. Dispatch printer job in parallel with safe 5-second timeout
    const printTask = (async () => {
      if (!compositeUrl) {
        if (!printError) printError = 'The final print could not be prepared.'
        return
      }
      try {
        const printPromise = bridge.print({
          copies: session.prints,
          layoutId: template.layout.id,
          templateName: template.name,
          bitmapDataUrl: compositeUrl,
        })
        const timeout = new Promise<{ success: boolean; error: string }>((resolve) =>
          window.setTimeout(() => resolve({ success: false, error: 'The printer did not respond in time. Your digital copy is available via QR.' }), 5000)
        )
        const raced: any = await Promise.race([printPromise, timeout])
        printResult = raced
        if (!printResult.success && !printError) printError = printResult.error || 'The printer did not accept this job. Your digital copy is available via QR.'
      } catch (reason) {
        printError = reason instanceof Error ? reason.message : 'The printer did not accept this job. Your digital copy is available via QR.'
        printResult = { success: false, error: printError }
      }
    })()

    // 2. Online-first storage: upload directly to server/Cloudinary when online.
    // Only fall back to local disk queue if offline or direct upload fails.
    const storageTask = (async () => {
      let onlineSuccess = false

      // Try direct online upload if internet/installation is available
      if (installation && online) {
        try {
          const completed = await boothApi.completeSession(installation, {
            sessionId: session.id,
            digitalCopy: session.digitalCopy,
            guestConsent: session.customization.guestConsent ?? true,
            compositeUrl,
            photos: session.selectedPhotos.map((photo: any) => photo.dataUrl).filter(Boolean),
            eventId: snapshot?.event?.id,
          })
          shareUrl = (completed as any).shareUrl ?? (completed as any).downloadUrl ?? null
          onlineSuccess = Boolean(shareUrl || !session.digitalCopy)
          if (onlineSuccess) {
            // Clean up any staged local queue files for this session if they ever existed
            void (window as any).booth?.markSessionUploaded?.(session.id, {
              downloadUrl: shareUrl,
              downloadId: (completed as any).downloadId,
              downloadExpiresAt: (completed as any).downloadExpiresAt,
            })
          }
        } catch (reason) {
          console.warn('[finishAndPrint] Direct online upload failed/offline; will stage locally on disk:', reason)
          onlineSuccess = false
        }
      }

      // If offline or direct online upload failed, persist locally to disk queue so no photos are lost
      if (!onlineSuccess && compositeUrl) {
        try {
          const enqueueRes = await (window as any).booth?.enqueueSession?.({
            sessionId: session.id,
            eventId: snapshot?.event?.id,
            digitalCopy: session.digitalCopy,
            guestConsent: session.customization.guestConsent ?? true,
            composite: compositeUrl,
            photos: session.selectedPhotos.map((photo: any) => photo.dataUrl).filter(Boolean),
          })
          if (enqueueRes && enqueueRes.success) {
            enqueueSucceeded = true
            void (window as any).booth?.triggerQueueProcess?.()
          } else {
            enqueueError = enqueueRes?.error || 'Failed to save photos to offline disk queue'
            console.warn('[finishAndPrint] Offline enqueue rejected:', enqueueError)
          }
        } catch (enqueueErr) {
          enqueueError = enqueueErr instanceof Error ? enqueueErr.message : 'Durable disk enqueue failed'
          console.warn('[finishAndPrint] Durable disk enqueue warning:', enqueueErr)
        }
      }
    })()

    await Promise.all([printTask, storageTask])

    // The guest's QR must never be empty: when the upload is delayed, point it at
    // the deterministic download page for this session. The disk queue uploads in
    // the background and the page resolves as soon as the record lands.
    if (!shareUrl && session.digitalCopy) {
      const websiteBase = resolveDownloadWebsiteBase(snapshot?.settings?.websiteUrl)
      shareUrl = `${websiteBase}/download/${encodeURIComponent(session.id)}`
    }

    const isSavedDurable = enqueueSucceeded || Boolean(shareUrl)

    // Surface printer failure: never stay on loading — always show outcome
    setOutcome({
      success: printResult.success,
      jobId: printResult.jobId ?? null,
      error: printResult.success ? null : printError,
      shareUrl,
      enqueueFailed: !isSavedDurable,
      enqueueError,
      isSavedDurable,
    })
    setPrinting(false)
    setScreen('success')
  }

  const retrySaveSession = async () => {
    if (!session || !installation) return
    const composite = lastCompositeUrl || (session.template ? await renderCompositeDataUrl({
      template: session.template,
      photos: session.selectedPhotos,
      customization: session.customization,
      eventName: snapshot?.event?.name,
    }).catch(() => null) : null)

    if (!composite) return

    // 1. Try online direct upload first
    try {
      const completed = await boothApi.completeSession(installation, {
        sessionId: session.id,
        digitalCopy: session.digitalCopy,
        guestConsent: session.customization.guestConsent ?? true,
        compositeUrl: composite,
        photos: session.selectedPhotos.map((photo: any) => photo.dataUrl).filter(Boolean),
        eventId: snapshot?.event?.id,
      })
      const url = (completed as any).shareUrl ?? (completed as any).downloadUrl ?? null
      if (url || !session.digitalCopy) {
        void (window as any).booth?.markSessionUploaded?.(session.id, {
          downloadUrl: url,
          downloadId: (completed as any).downloadId,
          downloadExpiresAt: (completed as any).downloadExpiresAt,
        })
        setOutcome((prev) => prev ? { ...prev, enqueueFailed: false, isSavedDurable: true, shareUrl: url || prev.shareUrl, enqueueError: null } : null)
        return
      }
    } catch (onlineErr) {
      console.warn('[retrySaveSession] Online retry failed, falling back to disk queue:', onlineErr)
    }

    // 2. If online retry failed, enqueue locally
    try {
      const enqueueRes = await (window as any).booth?.enqueueSession?.({
        sessionId: session.id,
        eventId: snapshot?.event?.id,
        digitalCopy: session.digitalCopy,
        guestConsent: session.customization.guestConsent ?? true,
        composite,
        photos: session.selectedPhotos.map((photo: any) => photo.dataUrl).filter(Boolean),
      })
      if (enqueueRes && enqueueRes.success) {
        void (window as any).booth?.triggerQueueProcess?.()
        setOutcome((prev) => prev ? { ...prev, enqueueFailed: false, isSavedDurable: true, enqueueError: null } : null)
        return
      }
    } catch (err) {
      console.warn('[retrySaveSession] Enqueue retry failed:', err)
    }

    setOutcome((prev) => prev ? { ...prev, enqueueError: 'Retry failed: could not save to disk queue or server. Please call attendant.' } : null)
  }

  if (screen === 'boot') return <BootScreen message={bootMessage}/>
  if (screen === 'login') return <LoginScreen busy={loginBusy} error={loginError} onLogin={login}/>
  if (screen === 'standby' || !snapshot) return <StandbyScreen busy={refreshing} onRetry={() => void reconnect()} onPairNew={() => setScreen('login')}/>
  if (screen === 'waiting' || !snapshot.event) return <WaitingScreen snapshot={snapshot} refreshing={refreshing} error={refreshError} lastCheckedAt={lastEventCheckAt} onRefresh={() => void refreshEvent()}/>

  const event = snapshot.event
  let content
  // Helper to wrap screen transitions with pause
  const withPause = (next: ScreenId) => goToScreen(next)
  switch (screen) {
    case 'start':
      content = <StartScreen event={event} onStart={() => { setSession(freshSession()); resetTimer(); setScreen('orientation') }}/>
      break
    case 'orientation':
      content = <OrientationScreen value={session.orientation} secondsLeft={isTransitioning ? timeoutSeconds : secondsLeft} onChange={(orientation) => setSession((current) => ({ ...current, orientation, template: null }))} onNext={() => withPause('templates')} onBack={() => withPause('start')}/>
      break
    case 'templates':
      content = <TemplateScreen event={event} session={session} secondsLeft={isTransitioning ? timeoutSeconds : secondsLeft} onSelect={(template) => setSession((current) => ({ ...current, template }))} onNext={() => withPause('prints')} onBack={() => withPause('orientation')}/>
      break
    case 'prints':
      content = <PrintCountScreen event={event} session={session} maximumPrints={snapshot.settings.maximumPrints} secondsLeft={isTransitioning ? timeoutSeconds : secondsLeft} onUpdate={(value) => setSession((current) => ({ ...current, ...value }))} onNext={() => withPause('payment')} onBack={() => withPause('templates')}/>
      break
    case 'payment':
      content = <PaymentScreen secondsLeft={timeoutSeconds} onBack={() => withPause('prints')} requestQuote={requestQuote} createPayment={createPayment} paymentStatus={paymentStatus} completeFree={completeFree} onComplete={paymentComplete}/>
      break
    case 'camera':
      content = session.template ? <CameraScreen template={session.template} onComplete={(photos) => { setSession((current) => ({ ...current, photos, selectedPhotos: [] })); withPause('photos') }}/> : null
      break
    case 'photos':
      content = session.template ? <PhotoSelectionScreen template={session.template} photos={session.photos} initial={session.selectedPhotos} secondsLeft={isTransitioning ? timeoutSeconds : secondsLeft} onBack={() => withPause('camera')} onComplete={(selectedPhotos) => { setSession((current) => ({ ...current, selectedPhotos })); withPause('customize') }}/> : null
      break
    case 'customize':
      content = session.template ? <CustomizeScreen event={event} template={session.template} photos={session.selectedPhotos} value={session.customization} secondsLeft={isTransitioning || printing ? timeoutSeconds : secondsLeft} printing={printing} onChange={(customization) => setSession((current) => ({ ...current, customization }))} onBack={() => { if (!printing) withPause('photos') }} onFinish={() => void finishAndPrint()}/> : null
      break
    case 'success':
      content = outcome ? <SuccessScreen outcome={outcome} session={session} installation={installation} snapshot={snapshot} onDone={resetGuestSession} onRetryPrint={() => void finishAndPrint()} onRetrySave={() => void retrySaveSession()} /> : null
      break
    default:
      content = <StartScreen event={event} onStart={() => setScreen('orientation')}/>
  }

  const orgName = snapshot.settings.organizationName || snapshot.organization.name || 'HappyPix'
  const orgLogoUrl = snapshot.settings.branding?.logoUrl || snapshot.organization.branding?.logoUrl || null

  return (
    <BoothProvider orgName={orgName} orgLogoUrl={orgLogoUrl}>
      {content}
      {timerScreens.includes(screen) && <IdleWarning secondsLeft={isTransitioning || printing ? timeoutSeconds : secondsLeft} onContinue={resetTimer}/>}
      {!online && <div className="offline-banner">Working from the saved event. Payment needs a connection.</div>}
    </BoothProvider>
  )
}

export default App
