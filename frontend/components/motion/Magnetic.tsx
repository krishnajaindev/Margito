'use client'

import { motion, useReducedMotion, type HTMLMotionProps } from 'framer-motion'
import { useRef, type ReactNode } from 'react'

interface MagneticProps extends Omit<HTMLMotionProps<'button'>, 'ref' | 'children'> {
  children: ReactNode
  strength?: number
}

export default function Magnetic({ children, strength = 0.25, className, ...props }: MagneticProps) {
  const ref = useRef<HTMLButtonElement>(null)
  const reduce = useReducedMotion()

  return (
    <motion.button
      ref={ref}
      className={className}
      whileHover={reduce ? {} : { scale: 1.02 }}
      whileTap={reduce ? {} : { scale: 0.97 }}
      onMouseMove={(e) => {
        if (reduce || !ref.current) return
        const rect = ref.current.getBoundingClientRect()
        const x = (e.clientX - rect.left - rect.width / 2) * strength
        const y = (e.clientY - rect.top - rect.height / 2) * strength
        ref.current.style.transform = `translate(${x}px, ${y}px)`
      }}
      onMouseLeave={() => {
        if (ref.current) ref.current.style.transform = 'translate(0px, 0px)'
      }}
      {...props}
    >
      {children}
    </motion.button>
  )
}
