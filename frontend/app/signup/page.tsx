import type { Metadata } from 'next'
import SignupForm from '../../components/auth/SignupForm'

export const metadata: Metadata = {
  title: 'Sign Up',
  description: 'Create your free Margito account and start your journey.'
}

export default function SignupPage() {
  return <SignupForm />
}
