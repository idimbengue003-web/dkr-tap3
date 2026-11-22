'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'

type Variant = 'up' | 'scale' | 'fade'

type Props = {
  children: ReactNode
  className?: string
  /** Type d'animation : 'up' (montée), 'scale' (zoom), 'fade' (fondu) */
  variant?: Variant
  /** Délai en ms avant l'animation (pour échelonner les éléments) */
  delay?: number
  /** Tag HTML à rendre */
  as?: 'div' | 'section' | 'article' | 'li' | 'h2' | 'p' | 'span'
}

/**
 * ScrollReveal — enveloppe un contenu et le révèle en douceur quand il
 * entre dans le viewport (Intersection Observer). L'animation ne se joue
 * qu'une seule fois. Respecte prefers-reduced-motion via le CSS.
 */
export function ScrollReveal({
  children,
  className = '',
  variant = 'up',
  delay = 0,
  as = 'div',
}: Props) {
  const ref = useRef<HTMLElement>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    // Si l'élément est déjà visible au chargement (haut de page),
    // on le révèle immédiatement.
    const rect = el.getBoundingClientRect()
    if (rect.top < window.innerHeight * 0.9) {
      setVisible(true)
      return
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true)
          observer.unobserve(entry.target)
        }
      },
      {
        threshold: 0.12,
        rootMargin: '0px 0px -60px 0px',
      }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const baseClass =
    variant === 'scale'
      ? 'reveal reveal-scale'
      : variant === 'fade'
        ? 'reveal reveal-fade'
        : 'reveal'

  const style = delay ? { animationDelay: `${delay}ms` } : undefined

  // Cast dynamique du tag — on reste typé côté props
  const Tag = as as keyof JSX.IntrinsicElements

  return (
    <Tag
      // @ts-expect-error — ref dynamique selon le tag
      ref={ref}
      className={`${baseClass} ${visible ? 'revealed' : ''} ${className}`}
      style={style}
    >
      {children}
    </Tag>
  )
}
