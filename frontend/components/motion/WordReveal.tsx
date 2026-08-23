'use client'

import { motion, useInView } from 'framer-motion'
import { useRef } from 'react'

interface WordRevealProps {
  text: string
  className?: string
  delay?: number
  staggerDelay?: number
  tag?: 'h1' | 'h2' | 'h3' | 'p' | 'span'
}

export default function WordReveal({
  text,
  className = '',
  delay = 0,
  staggerDelay = 0.04,
  tag = 'h2'
}: WordRevealProps) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: '-50px' })
  const words = text.split(' ')
  const Tag = tag

  return (
    <Tag ref={ref} className={className}>
      {words.map((word, i) => (
        <span key={i} className="inline-block overflow-hidden mr-[0.3em]">
          <motion.span
            className="inline-block"
            initial={{ y: '110%', opacity: 0 }}
            animate={inView ? { y: '0%', opacity: 1 } : undefined}
            transition={{
              duration: 0.6,
              delay: delay + i * staggerDelay,
              ease: [0.16, 1, 0.3, 1]
            }}
          >
            {word}
          </motion.span>
        </span>
      ))}
    </Tag>
  )
}
