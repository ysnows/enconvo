import { i18nStaticProps } from '@/i18n/server'
import { useI18n } from '@/i18n/I18nProvider'
import { createClientComponentClient } from '@/lib/supabase'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/router'
import { NativeRouter } from '@/utils/app/native_router'
import RegisterForm from '@/pages/components/RegisterForm'
import RegisterSuccess from '@/pages/components/RegisterSuccess'
import LoginSuccess from '@/pages/components/LoginSuccess'
import type { AuthChangeEvent, User } from '@supabase/supabase-js'
import {
  nativeCodeChallenge,
  purchaseReturn,
  safeReturnPath,
} from '@/lib/auth-flow'
import { ResumeCheckout, useResumeCheckout } from '@/components/ResumeCheckout'

export default function Register() {
  const { locale } = useI18n()
  // 获取url参数

  const router = useRouter()

  // 'register' (the form), 'sent' (the confirmation email went out) or 'signed_in' (a session exists).
  const [registerState, setRegisterState] = useState('register')
  const [email, setEmail] = useState('')
  const [user, setUser] = useState<User | null>(null)
  const sessionChecked = useRef(false)
  // Why Enconvo didn't open, said under Open Enconvo on the signed-in view.
  const [openError, setOpenError] = useState('')
  // The page opens the app by itself once: when the session check finds a session, or when a
  // sign-in lands here, whichever comes first. After that the button does.
  const openedByItself = useRef(false)
  // Sent here by Pricing to buy a plan: signed in, the buyer goes on to its checkout.
  const purchase =
    router.query.from === 'app' ? null : purchaseReturn(router.query)
  const checkout = useResumeCheckout(
    purchase,
    registerState === 'signed_in',
    locale
  )

  const supabase = createClientComponentClient()

  const handleOpenApp = async () => {
    setOpenError('')
    const handoff = Array.isArray(router.query.handoff)
      ? router.query.handoff[0]
      : router.query.handoff
    const source = Array.isArray(router.query.source) ? router.query.source[0] : router.query.source
    const result = await NativeRouter.openApp(source, handoff, nativeCodeChallenge(router.query))
    if (result === 'signed_out') {
      // The browser's session ended elsewhere: show the form again, and open the app once the
      // sign-up there signs in.
      openedByItself.current = false
      setRegisterState('register')
    } else if (result !== 'opened') setOpenError(result.error)
  }
  const openAppByItself = () => {
    if (openedByItself.current) return
    openedByItself.current = true
    void handleOpenApp()
  }

  useEffect(() => {
    const { data: authListener } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (
          event === ('SIGNED_UP' as AuthChangeEvent) ||
          event === ('SIGNED_IN' as AuthChangeEvent)
        ) {
          const fromApp = router.query.from === 'app'
          if (fromApp && router.query.source === 'companion') {
            setUser(session?.user ?? null)
            setRegisterState('signed_in')
            // Once this callback has returned: the sign-in client holds its lock while it runs,
            // and opening the app asks that client for the session, which would wait on the
            // lock for good and leave Open Enconvo doing nothing.
            setTimeout(openAppByItself, 0)
            return
          }
          // Only a path on this site; anything else goes home.
          const returnUrl = safeReturnPath(
            Array.isArray(router.query.returnUrl)
              ? router.query.returnUrl[0]
              : router.query.returnUrl
          )
          if (purchaseReturn(router.query)) {
            // Goes on to checkout from the signed-in state (useResumeCheckout).
            setUser(session?.user ?? null)
            setRegisterState('signed_in')
          } else if (fromApp) {
            // Opened by the app: stay on the signed-in view. The session check opens the app,
            // and the view says why when it can't be opened.
            setUser(session?.user ?? null)
            setRegisterState('signed_in')
          } else {
            router.push(returnUrl)
          }
        }
      }
    )

    return () => {
      authListener.subscription.unsubscribe()
    }
  }, [router])

  useEffect(() => {
    // Static page: `from` and `handoff` are only in the query once the router is ready.
    if (!router.isReady || sessionChecked.current) return
    sessionChecked.current = true
    supabase.auth.getSession().then(async ({ data, error }) => {
      if (data.session) {
        setUser(data.session.user)
        setRegisterState('signed_in')
        if (router.query['from'] === 'app') {
          // Only a session the auth service still has goes to the app.
          const {
            data: { user },
          } = await supabase.auth.getUser()
          if (user) openAppByItself()
          else setRegisterState('register')
        }
      }
    })
  }, [router.isReady])

  return (
    <>
      {registerState === 'sent' ? (
        <RegisterSuccess
          email={email}
          onUseDifferentEmail={() => setRegisterState('register')}
        />
      ) : registerState === 'signed_in' && purchase ? (
        <ResumeCheckout state={checkout.state} onContinue={checkout.retry} />
      ) : registerState === 'signed_in' ? (
        <LoginSuccess
          handleOpenApp={handleOpenApp}
          user={user}
          fromApp={router.query.from === 'app'}
          openError={openError}
        />
      ) : (
        <RegisterForm
          setLoginState={setRegisterState}
          loginState={registerState}
          email={email}
          setEmail={setEmail}
        />
      )}
    </>
  )
}

export const getStaticProps = i18nStaticProps('/register')
