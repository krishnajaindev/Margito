import { Suspense } from 'react'
import type { Metadata } from 'next'
import LoginForm from '../../components/auth/LoginForm'

export const metadata: Metadata = {
  title: 'Log In',
  description: 'Log in to Margito and continue your career journey.'
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  )
}
