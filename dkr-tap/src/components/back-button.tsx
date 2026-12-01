'use client'

import { useRouter } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'

type Props = {
  label?: string
  className?: string
}

/**
 * BackButton — bouton "Retour" qui utilise l'historique du navigateur
 * (router.back()). Cela restaure la position de scroll exacte de la page
 * précédente, sans déclencher le scroll-behavior: smooth sur les ancres.
 *
 * Fallback : si l'utilisateur a atterri directement sur la page (pas
 * d'historique), on redirige vers la page d'accueil.
 */
export function BackButton({ label = 'Retour', className = '' }: Props) {
  const router = useRouter()

  const handleBack = () => {
    // history.length > 1 → il y a une page précédente dans cette session
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back()
    } else {
      // Accès direct (lien partagé, SEO) → retour à l'accueil
      router.push('/')
    }
  }

  return (
    <button
      onClick={handleBack}
      className={`inline-flex items-center gap-2 text-zinc-400 hover:text-emerald-400 transition-colors text-sm font-medium ${className}`}
    >
      <ArrowLeft size={16} />
      {label}
    </button>
  )
}
