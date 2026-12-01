'use client'

import { useEffect, useState, useMemo, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
// NB: ScrollArea n'est plus utilisé — on emploie un div simple avec
// overflow-y-auto, plus fiable que le ScrollArea de Radix qui ne
// contraignait pas bien max-h et laissait les cartes déborder sur la
// section suivante.
import { Toaster } from '@/components/ui/toaster'
import { useToast } from '@/hooks/use-toast'
import {
  Plus,
  Minus,
  Search,
  Pencil,
  Trash2,
  QrCode,
  ScanLine,
  Copy,
  CopyPlus,
  ExternalLink,
  Loader2,
  Eye,
  EyeOff,
  MousePointerClick,
  Globe,
  StickyNote,
  LogOut,
  Layers,
  Save,
  Check,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { BrandedQR, NETWORK_LOGO_PATHS } from '@/components/branded-qr'
import { ScannerModal } from '@/components/scanner/scanner-modal'
import { AIAssistantModal } from '@/components/admin/ai-assistant-modal'
import { OrdersSection } from '@/components/admin/orders-section'
import {
  renderStickerSvg,
  detectNetwork,
  getEffectiveNetwork,
  NETWORKS,
  type Network,
} from '@/lib/sticker-template'

type Sticker = {
  id: string
  slug: string
  label: string | null
  targetUrl: string | null
  scanCount: number
  active: boolean
  createdAt: string
  updatedAt: string
  customActionText?: string | null
  customNetwork?: 'google' | 'tiktok' | 'instagram' | 'whatsapp' | 'youtube' | 'facebook' | 'snapchat' | 'none' | null
  /** Position du QR code sur l'image (centrage en % de 0 à 1).
   *  Default: { x: 0.85, y: 0.85 } (bas-droite). */
  qrPosition?: { x: number; y: number }
  /** Taille du QR code en % du min(w, h) de l'image (0.1 à 0.5, default 0.25). */
  qrSize?: number
  /** Texte optionnel superposé à l'image. */
  textOverlay?: {
    content: string
    x: number
    y: number
    size: number
  } | null
  /** Mode template (impression en masse). */
  isTemplate?: boolean
  /** Slug du template dont ce sticker est issu (si auto-créé depuis un template). */
  createdFromTemplate?: string | null
}

type StickerForm = {
  label: string
  targetUrl: string
  slug: string
  active: boolean
  customActionText: string
  customNetwork: 'auto' | 'google' | 'tiktok' | 'instagram' | 'whatsapp' | 'youtube' | 'facebook' | 'snapchat' | 'none'
  /** Mode template : coché → le sticker sera imprimé en N exemplaires et chaque
   *  scan d'un client créera un nouveau sticker dans l'admin avec son URL. */
  isTemplate: boolean
}

const EMPTY_FORM: StickerForm = {
  label: '',
  targetUrl: '',
  slug: '',
  active: true,
  customActionText: '',
  customNetwork: 'auto',
  isTemplate: false,
}

// Payload retourné par GET /api/stats
type StatsPayload = {
  generatedAt: string
  summary: {
    total: number
    configured: number
    blank: number
    active: number
    totalScans: number
    avgScansPerSticker: number
  }
  topStickers: Array<{
    slug: string
    label: string | null
    targetUrl: string | null
    scanCount: number
    active: boolean
  }>
  recentScans: Array<{
    slug: string
    ts: string
    targetUrl: string | null
    label: string | null
  }>
}

// Branding — lu depuis les variables d'env NEXT_PUBLIC_*
// (évalué au build time côté client, mais reste configurable via .env)
const BRAND_NAME = process.env.NEXT_PUBLIC_BRAND_NAME || 'ScanBridge'
const BRAND_LOGO_URL = "/dkrtap-logo.png"
const BRAND_PHONE = process.env.NEXT_PUBLIC_BRAND_PHONE || ''

// Helper pour charger une Image depuis une URL (Promise-based).
// Utilisé par downloadStickerPng pour charger l'image uploadée + le SVG du QR.
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Échec de chargement de l'image: ${src.slice(0, 50)}...`))
    img.src = src
  })
}

/**
 * Lit un fichier image (File) et le convertit en data URL base64.
 * Redimensionne si trop grand (> 1024px sur le plus long côté) pour limiter la taille.
 * Compresse en JPEG qualité 0.85 (sauf si PNG avec transparence — on garde PNG).
 *
 * @returns data URL string prêt à être envoyé à l'API
 */
async function fileToDataUrl(
  file: File,
  maxSize = 2048
): Promise<{ dataUrl: string; contentType: string; width: number; height: number }> {
  // Vérifier le type
  if (!file.type.startsWith('image/')) {
    throw new Error('Le fichier doit être une image (PNG, JPG, ou WebP).')
  }
  const allowedTypes = ['image/png', 'image/jpeg', 'image/webp']
  if (!allowedTypes.includes(file.type)) {
    throw new Error(`Format non supporté : ${file.type}. Accepté : PNG, JPG, WebP.`)
  }

  // Vérifier la taille brute (max 2MB avant redimensionnement)
  if (file.size > 2 * 1024 * 1024) {
    throw new Error(
      `Fichier trop volumineux (${Math.round(file.size / 1024)} KB). Maximum 2 MB.`
    )
  }

  // Lire le fichier en data URL
  const fileDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error('Lecture du fichier impossible.'))
    reader.readAsDataURL(file)
  })

  // Charger en Image pour mesurer les dimensions
  const img = await loadImage(fileDataUrl)
  let { naturalWidth: w, naturalHeight: h } = img

  // Redimensionner si trop grand (en gardant le ratio)
  let needsResize = false
  if (Math.max(w, h) > maxSize) {
    const ratio = maxSize / Math.max(w, h)
    w = Math.round(w * ratio)
    h = Math.round(h * ratio)
    needsResize = true
  }

  // Si pas de redimensionnement nécessaire, renvoyer le data URL original
  if (!needsResize) {
    return {
      dataUrl: fileDataUrl,
      contentType: file.type,
      width: img.naturalWidth,
      height: img.naturalHeight,
    }
  }

  // Dessiner sur canvas à la nouvelle taille
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas non supporté.')
  ctx.drawImage(img, 0, 0, w, h)

  // Exporter en data URL (PNG pour préserver la transparence, sinon JPEG pour la taille)
  const outType = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
  const quality = outType === 'image/jpeg' ? 0.85 : undefined
  const newDataUrl = canvas.toDataURL(outType, quality)

  return {
    dataUrl: newDataUrl,
    contentType: outType,
    width: w,
    height: h,
  }
}

export default function Home() {
  const router = useRouter()
  const { toast } = useToast()
  const [stickers, setStickers] = useState<Sticker[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'all' | 'configured' | 'blank'>('all')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')

  // Auth state
  type AuthState =
    | { status: 'loading' }
    | { status: 'unconfigured' }
    | { status: 'unauthenticated' }
    | { status: 'authenticated' }
  const [authState, setAuthState] = useState<AuthState>({ status: 'loading' })
  const [loginPassword, setLoginPassword] = useState('')
  const [loginLoading, setLoginLoading] = useState(false)

  // Modals
  const [editOpen, setEditOpen] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)
  // Modal scanner QR code (pour édition rapide d'un sticker physique)
  const [scannerOpen, setScannerOpen] = useState(false)
  // Modal création en masse (label + quantité → N stickers + page impression)
  const [bulkOpen, setBulkOpen] = useState(false)
  // Confirmation "Tout supprimer" (cleanup admin)
  const [deleteAllOpen, setDeleteAllOpen] = useState(false)
  const [deleteAllLoading, setDeleteAllLoading] = useState(false)
  // Modal assistant IA (aide création/personnalisation cartes)
  const [aiAssistantOpen, setAiAssistantOpen] = useState(false)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [form, setForm] = useState<StickerForm>(EMPTY_FORM)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [qrSticker, setQrSticker] = useState<Sticker | null>(null)
  // Image uploadée pour le sticker en cours d'aperçu (data URL base64)
  const [stickerImageDataUrl, setStickerImageDataUrl] = useState<string | null>(null)
  const [imageLoading, setImageLoading] = useState(false)
  // Position draggable du QR code (en %, 0-1) — utilisée pour le preview et le download
  const [qrPosition, setQrPosition] = useState<{ x: number; y: number }>({ x: 0.85, y: 0.85 })
  // Taille du QR code en % du min(w, h) — utilisée pour le preview et le download
  const [qrSize, setQrSize] = useState<number>(0.25)
  // "Dirty" = modifications non enregistrées dans le modal QR design.
  // On n'auto-save plus sur chaque drag/slider/preset (ça causait des
  // glitches visuels où le QR semblait "bouger"). L'utilisateur clique
  // explicitement sur "Enregistrer" pour persister les changements.
  const [designDirty, setDesignDirty] = useState(false)
  const [designSaving, setDesignSaving] = useState(false)
  // Texte optionnel superposé à l'image (draggable comme le QR)
  const [textOverlay, setTextOverlay] = useState<{
    content: string
    x: number
    y: number
    size: number
  } | null>(null)
  // Thème visuel du sticker (blanc/noir/transparent) — configurable dans le modal design
  const [stickerTheme, setStickerTheme] = useState<'white' | 'black' | 'transparent'>('white')
  const [isDraggingQr, setIsDraggingQr] = useState(false)
  const [isDraggingText, setIsDraggingText] = useState(false)
  const [isResizingQr, setIsResizingQr] = useState(false)
  // Taille affichée du QR dans le preview (px) — calculée depuis qrSize et container dims
  const [containerSize, setContainerSize] = useState({ w: 320, h: 320 })
  const previewContainerRef = useRef<HTMLDivElement>(null)
  // Dimensions naturelles de l'image (pour aspect-ratio du container)
  const [imageDimensions, setImageDimensions] = useState<{ w: number; h: number } | null>(null)
  const [saving, setSaving] = useState(false)
  // Ref sur le conteneur du QR SVG pour permettre le download PNG local
  const qrSvgRef = useRef<HTMLDivElement>(null)
  // Stats détaillées (top stickers + activité récente)
  const [statsData, setStatsData] = useState<StatsPayload | null>(null)
  const [statsLoading, setStatsLoading] = useState(false)

  // Récupérer la liste des stickers
  const fetchStickers = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/stickers', { cache: 'no-store' })
      if (res.status === 401) {
        setAuthState({ status: 'unauthenticated' })
        setStickers([])
        return
      }
      if (res.status === 503) {
        setAuthState({ status: 'unconfigured' })
        setStickers([])
        return
      }
      if (!res.ok) throw new Error('Erreur réseau')
      const data = await res.json()
      setStickers(data)
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erreur',
        description: 'Impossible de charger les stickers.',
      })
    } finally {
      setLoading(false)
    }
  }, [toast])

  // Vérifier l'auth au montage
  const checkAuth = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/check', { cache: 'no-store' })
      if (!res.ok) {
        setAuthState({ status: 'unauthenticated' })
        return
      }
      const data: { configured: boolean; authenticated: boolean } = await res.json()
      if (!data.configured) {
        setAuthState({ status: 'unconfigured' })
      } else if (data.authenticated) {
        setAuthState({ status: 'authenticated' })
      } else {
        setAuthState({ status: 'unauthenticated' })
      }
    } catch {
      setAuthState({ status: 'unauthenticated' })
    }
  }, [])

  useEffect(() => {
    checkAuth()
  }, [checkAuth])

  // Charger les stickers quand authentifié
  useEffect(() => {
    if (authState.status === 'authenticated') {
      fetchStickers()
    }
  }, [authState.status, fetchStickers])

  // Récupérer les statistiques (top stickers + activité récente)
  const fetchStats = useCallback(async () => {
    setStatsLoading(true)
    try {
      const res = await fetch('/api/stats', { cache: 'no-store' })
      if (res.status === 401) {
        setAuthState({ status: 'unauthenticated' })
        return
      }
      if (!res.ok) throw new Error('Erreur réseau')
      const data: StatsPayload = await res.json()
      setStatsData(data)
    } catch {
      // Silencieux — pas de toast pour ne pas polluer
    } finally {
      setStatsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (authState.status === 'authenticated') {
      fetchStats()
    }
  }, [authState.status, fetchStats])

  // Re-charger les stats après modification d'un sticker ou scan test via curl
  // (rafraîchissement manuel via le bouton "Rafraîchir" dans la section stats)

  // Suivre la taille du container de preview (pour calculer la taille d'affichage du QR)
  useEffect(() => {
    if (!qrOpen || !previewContainerRef.current) return
    const updateSize = () => {
      const rect = previewContainerRef.current?.getBoundingClientRect()
      if (rect && rect.width > 0) {
        setContainerSize({ w: rect.width, h: rect.height })
      }
    }
    updateSize()
    // Re-check after a short delay (image might not be loaded yet)
    const timer = setTimeout(updateSize, 200)
    const observer = new ResizeObserver(updateSize)
    observer.observe(previewContainerRef.current)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [qrOpen, stickerImageDataUrl, imageDimensions])

  // Taille d'affichage du QR dans le preview (px) — proportionnelle au container
  const qrPreviewSize = Math.round(
    qrSize * Math.min(containerSize.w, containerSize.h)
  )

  // Connexion
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loginLoading || !loginPassword) return
    setLoginLoading(true)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: loginPassword }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast({
          variant: 'destructive',
          title: 'Connexion échouée',
          description:
            typeof data.error === 'string' ? data.error : 'Mot de passe incorrect',
        })
        return
      }
      toast({ title: 'Connecté', description: 'Bienvenue dans l\'interface admin.' })
      setLoginPassword('')
      setAuthState({ status: 'authenticated' })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erreur',
        description: 'Impossible de contacter le serveur.',
      })
    } finally {
      setLoginLoading(false)
    }
  }

  // Déconnexion
  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' })
      toast({ title: 'Déconnecté' })
      setStickers([])
      setAuthState({ status: 'unauthenticated' })
      router.refresh()
    } catch {
      // ignore
    }
  }

  // Extraire la catégorie d'un sticker depuis son label
  // Les stickers créés depuis commandes ont un label comme "Instagram #1 (cmd ord_xxx)"
  function getStickerCategory(s: Sticker): string {
    if (!s.label) return 'Autre'
    const lower = s.label.toLowerCase()
    if (lower.includes('instagram')) return 'Instagram'
    if (lower.includes('tiktok')) return 'TikTok'
    if (lower.includes('google')) return 'Google Reviews'
    if (lower.includes('whatsapp')) return 'WhatsApp'
    if (lower.includes('youtube')) return 'YouTube'
    if (lower.includes('facebook')) return 'Facebook'
    if (lower.includes('snapchat') || lower.includes('snap')) return 'Snapchat'
    if (lower.includes('personnalis')) return 'Personnalisé'
    return 'Autre'
  }

  // Liste des catégories uniques (pour le filtre)
  const stickerCategories = useMemo(() => {
    const cats = new Set(stickers.map(getStickerCategory))
    return ['all', ...Array.from(cats).sort()]
  }, [stickers])

  // Filtrer la liste
  const filtered = useMemo(() => {
    return stickers.filter((s) => {
      const matchesSearch =
        !search ||
        s.slug.toLowerCase().includes(search.toLowerCase()) ||
        (s.label?.toLowerCase().includes(search.toLowerCase()) ?? false) ||
        (s.targetUrl?.toLowerCase().includes(search.toLowerCase()) ?? false)

      const matchesFilter =
        filter === 'all' ||
        (filter === 'configured' && !!s.targetUrl) ||
        (filter === 'blank' && !s.targetUrl)

      const matchesCategory =
        categoryFilter === 'all' ||
        getStickerCategory(s) === categoryFilter

      return matchesSearch && matchesFilter && matchesCategory
    })
  }, [stickers, search, filter, categoryFilter])

  // Stats
  const stats = useMemo(
    () => ({
      total: stickers.length,
      configured: stickers.filter((s) => !!s.targetUrl).length,
      blank: stickers.filter((s) => !s.targetUrl).length,
      totalScans: stickers.reduce((acc, s) => acc + s.scanCount, 0),
    }),
    [stickers]
  )

  // URL publique complète du sticker
  const getPublicUrl = (slug: string) => {
    if (typeof window === 'undefined') return `/api/r/${slug}`
    return `${window.location.origin}/api/r/${slug}`
  }

  // Ouvrir le modal d'édition (création ou édition)
  const openEdit = (sticker?: Sticker) => {
    if (sticker) {
      setEditingId(sticker.id)
      setForm({
        label: sticker.label ?? '',
        targetUrl: sticker.targetUrl ?? '',
        slug: sticker.slug,
        active: sticker.active,
        customActionText: sticker.customActionText ?? '',
        customNetwork:
          (sticker.customNetwork as StickerForm['customNetwork']) ?? 'auto',
        isTemplate: sticker.isTemplate ?? false,
      })
    } else {
      setEditingId(null)
      setForm(EMPTY_FORM)
    }
    setEditOpen(true)
  }

  // Quand un slug est scanné (caméra) ou saisi manuellement → ouvrir l'édition
  // Retourne true si un sticker correspondant a été trouvé (le modal s'ouvre),
  // false sinon (le scanner reste ouvert avec un message d'erreur).
  const handleSlugScanned = (slug: string): boolean => {
    const sticker = stickers.find(
      (s) => s.slug.toLowerCase() === slug.toLowerCase()
    )
    if (!sticker) {
      return false
    }
    // Ouvrir le modal d'édition du sticker trouvé
    openEdit(sticker)
    toast({
      title: 'Sticker trouvé',
      description: `Slug "${slug}" — ouverture de l'édition.`,
    })
    return true
  }

  // Sauvegarder (création ou update)
  const handleSave = async () => {
    if (saving) return
    setSaving(true)
    try {
      const payload = {
        label: form.label.trim() || undefined,
        targetUrl: form.targetUrl.trim() || undefined,
        slug: form.slug.trim() || undefined,
        active: form.active,
        customActionText: form.customActionText.trim() || null,
        customNetwork: form.customNetwork === 'auto' ? null : form.customNetwork,
        isTemplate: form.isTemplate,
      }

      const url = editingId
        ? `/api/stickers/${editingId}`
        : '/api/stickers'
      const method = editingId ? 'PUT' : 'POST'

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (res.status === 401) {
        setEditOpen(false)
        setAuthState({ status: 'unauthenticated' })
        toast({
          variant: 'destructive',
          title: 'Session expirée',
          description: 'Veuillez vous reconnecter.',
        })
        return
      }

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Erreur lors de la sauvegarde')
      }

      toast({
        title: editingId ? 'Sticker mis à jour' : 'Sticker créé',
        description: `Le lien a été ${editingId ? 'modifié' : 'créé'} avec succès.`,
      })

      setEditOpen(false)
      await fetchStickers()
    } catch (e) {
      toast({
        variant: 'destructive',
        title: 'Erreur',
        description: e instanceof Error ? e.message : 'Erreur inconnue',
      })
    } finally {
      setSaving(false)
    }
  }

  // Dupliquer un sticker (modèle → nouveau sticker avec même image + position QR)
  const handleDuplicate = async (sticker: Sticker) => {
    try {
      const res = await fetch(`/api/stickers/${sticker.id}/duplicate`, {
        method: 'POST',
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || `Erreur (${res.status})`)
      }
      toast({
        title: 'Sticker dupliqué',
        description: 'Modifie l\'URL cible du nouveau sticker.',
      })
      await fetchStickers()
    } catch (e) {
      toast({
        variant: 'destructive',
        title: 'Duplication impossible',
        description: e instanceof Error ? e.message : 'Erreur inconnue',
      })
    }
  }

  // Supprimer
  const handleDelete = async () => {
    if (!deleteId) return
    try {
      const res = await fetch(`/api/stickers/${deleteId}`, {
        method: 'DELETE',
      })
      if (res.status === 401) {
        setDeleteId(null)
        setAuthState({ status: 'unauthenticated' })
        toast({
          variant: 'destructive',
          title: 'Session expirée',
          description: 'Veuillez vous reconnecter.',
        })
        return
      }
      if (!res.ok) throw new Error('Erreur lors de la suppression')

      toast({ title: 'Sticker supprimé' })
      setDeleteId(null)
      await fetchStickers()
    } catch (e) {
      toast({
        variant: 'destructive',
        title: 'Erreur',
        description: e instanceof Error ? e.message : 'Erreur inconnue',
      })
    }
  }

  // Copier l'URL publique dans le presse-papier
  const copyPublicUrl = async (slug: string) => {
    try {
      await navigator.clipboard.writeText(getPublicUrl(slug))
      toast({ title: 'URL copiée', description: 'Prête à coller dans un générateur de QR code.' })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Impossible de copier',
      })
    }
  }

  // ⚠️ Tout supprimer : cleanup complet des stickers (avant un nouveau batch)
  const handleDeleteAll = async () => {
    setDeleteAllLoading(true)
    try {
      const res = await fetch('/api/stickers/all', { method: 'DELETE' })
      if (res.status === 401) {
        setDeleteAllOpen(false)
        setAuthState({ status: 'unauthenticated' })
        toast({ variant: 'destructive', title: 'Session expirée' })
        return
      }
      if (!res.ok) throw new Error('Erreur lors de la suppression')
      const data = await res.json()
      toast({
        title: 'Stickers supprimés',
        description: `${data.deleted} stickers effacés de la base.`,
      })
      setDeleteAllOpen(false)
      await fetchStickers()
    } catch (e) {
      toast({
        variant: 'destructive',
        title: 'Erreur',
        description: e instanceof Error ? e.message : 'Erreur inconnue',
      })
    } finally {
      setDeleteAllLoading(false)
    }
  }

  // Ouvrir modal QR + charger l'image uploadée (si elle existe) + qrPosition/qrSize/textOverlay sauvegardés
  const openQr = async (s: Sticker) => {
    setQrSticker(s)
    setStickerImageDataUrl(null)
    setImageDimensions(null)
    // Charger le thème visuel sauvegardé (ou 'white' par défaut)
    setStickerTheme(s.stickerTheme ?? 'white')
    // Charger la position/taille QR + textOverlay sauvegardés (ou défauts)
    setQrPosition(s.qrPosition ?? { x: 0.85, y: 0.85 })
    setQrSize(s.qrSize ?? 0.25)
    setTextOverlay(s.textOverlay ?? null)
    // Reset dirty : pas de modifications non enregistrées à l'ouverture
    setDesignDirty(false)
    setQrOpen(true)

    // Tenter de charger l'image depuis l'API (404 si aucune image)
    try {
      const res = await fetch(`/api/stickers/${s.id}/image`, { cache: 'no-store' })
      if (res.ok) {
        const blob = await res.blob()
        const url = URL.createObjectURL(blob)
        setStickerImageDataUrl(url)
        // Charger les dimensions naturelles de l'image pour l'aspect-ratio
        const img = await loadImage(url)
        setImageDimensions({ w: img.naturalWidth, h: img.naturalHeight })
      }
    } catch {
      // Silencieux : imageLoading juste pour l'UI
    }
  }

  // Uploader une image pour le sticker en cours
  const handleImageUpload = async (file: File) => {
    if (!qrSticker) return
    setImageLoading(true)
    try {
      // 1. Convertir + redimensionner côté client
      const { dataUrl, width, height } = await fileToDataUrl(file)
      // 2. Envoyer à l'API
      const res = await fetch(`/api/stickers/${qrSticker.id}/image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: dataUrl }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || `Erreur (${res.status})`)
      }
      // 3. Mettre à jour le preview local + dimensions
      setStickerImageDataUrl(dataUrl)
      setImageDimensions({ w: width, h: height })
      toast({
        title: 'Image importée',
        description: `${width}×${height}px — déplace le QR où tu veux`,
      })
    } catch (e) {
      toast({
        variant: 'destructive',
        title: 'Import impossible',
        description: e instanceof Error ? e.message : 'Erreur inconnue',
      })
    } finally {
      setImageLoading(false)
    }
  }

  // Supprimer l'image uploadée pour le sticker en cours
  const handleImageDelete = async () => {
    if (!qrSticker) return
    setImageLoading(true)
    try {
      const res = await fetch(`/api/stickers/${qrSticker.id}/image`, {
        method: 'DELETE',
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || `Erreur (${res.status})`)
      }
      setStickerImageDataUrl(null)
      setImageDimensions(null)
      toast({ title: 'Image supprimée' })
    } catch (e) {
      toast({
        variant: 'destructive',
        title: 'Suppression impossible',
        description: e instanceof Error ? e.message : 'Erreur inconnue',
      })
    } finally {
      setImageLoading(false)
    }
  }

  // Handler drag-and-drop du QR overlay (pointer events = mouse + touch)
  const handleQrPointerDown = (e: React.PointerEvent) => {
    setIsDraggingQr(true)
    e.currentTarget.setPointerCapture(e.pointerId)
    e.preventDefault() // empêche le scroll mobile pendant le drag
  }

  const handleQrPointerMove = (e: React.PointerEvent) => {
    if (!isDraggingQr || !previewContainerRef.current) return
    const rect = previewContainerRef.current.getBoundingClientRect()
    const x = (e.clientX - rect.left) / rect.width
    const y = (e.clientY - rect.top) / rect.height
    // Clamp [0.05, 0.95] pour éviter que le QR sorte complètement de l'image
    setQrPosition({
      x: Math.max(0.05, Math.min(0.95, x)),
      y: Math.max(0.05, Math.min(0.95, y)),
    })
  }

  const handleQrPointerUp = (e: React.PointerEvent) => {
    setIsDraggingQr(false)
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // ignore si l'element n'a plus le pointer capture
    }
    // Sauvegarder la position via API (silencieux)
    void saveStickerField({ qrPosition })
  }

  // === Resize du QR par drag de la poignée (coin bas-droite) ===

  const handleQrResizeStart = (e: React.PointerEvent) => {
    e.stopPropagation() // empêche le drag de position de se déclencher aussi
    setIsResizingQr(true)
    e.currentTarget.setPointerCapture(e.pointerId)
    e.preventDefault()
  }

  const handleQrResizeMove = (e: React.PointerEvent) => {
    if (!isResizingQr || !previewContainerRef.current) return
    const rect = previewContainerRef.current.getBoundingClientRect()
    const minDim = Math.min(rect.width, rect.height)
    // Position du CENTRE du QR (en px screen coords)
    const qrCenterX = qrPosition.x * rect.width + rect.left
    const qrCenterY = qrPosition.y * rect.height + rect.top
    // Distance du pointer au centre du QR
    const dx = Math.abs(e.clientX - qrCenterX)
    const dy = Math.abs(e.clientY - qrCenterY)
    // Le côté du carré QR = 2 × max(dx, dy) — on garde le ratio carré
    const newSize = Math.max(0.05, Math.min(0.5, (2 * Math.max(dx, dy)) / minDim))
    setQrSize(newSize)
  }

  const handleQrResizeEnd = (e: React.PointerEvent) => {
    setIsResizingQr(false)
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // ignore
    }
    // Sauvegarder la taille via API (silencieux)
    void saveStickerField({ qrSize })
  }

  // Handler drag-and-drop du TEXTE overlay (pointer events)
  const handleTextPointerDown = (e: React.PointerEvent) => {
    setIsDraggingText(true)
    e.currentTarget.setPointerCapture(e.pointerId)
    e.preventDefault()
  }

  const handleTextPointerMove = (e: React.PointerEvent) => {
    if (!isDraggingText || !previewContainerRef.current || !textOverlay) return
    const rect = previewContainerRef.current.getBoundingClientRect()
    const x = (e.clientX - rect.left) / rect.width
    const y = (e.clientY - rect.top) / rect.height
    setTextOverlay({
      ...textOverlay,
      x: Math.max(0.05, Math.min(0.95, x)),
      y: Math.max(0.05, Math.min(0.95, y)),
    })
  }

  const handleTextPointerUp = (e: React.PointerEvent) => {
    setIsDraggingText(false)
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // ignore
    }
    // Sauvegarder la position/taille/contenu via API (silencieux)
    void saveStickerField({ textOverlay })
  }

  // Marque le design comme "dirty" (modifications non enregistrées).
  // Ne sauvegarde PAS automatiquement — l'utilisateur clique sur "Enregistrer"
  // en bas du modal pour persister tous les champs d'un coup.
  const saveStickerField = (_updates: Record<string, unknown>) => {
    setDesignDirty(true)
  }

  // Sauvegarde MANUELLE de tout le design (qrPosition, qrSize, textOverlay,
  // stickerTheme) en un seul appel PUT. Déclenchée par le bouton "Enregistrer".
  const handleSaveDesign = async () => {
    if (!qrSticker) return
    setDesignSaving(true)
    try {
      const res = await fetch(`/api/stickers/${qrSticker.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          qrPosition,
          qrSize,
          textOverlay,
          stickerTheme,
        }),
      })
      if (res.status === 401) {
        setAuthState({ status: 'unauthenticated' })
        toast({ variant: 'destructive', title: 'Session expirée' })
        return
      }
      if (!res.ok) throw new Error('Erreur lors de la sauvegarde')
      // Mettre à jour qrSticker local pour que la prochaine ouverture
      // du modal parte des valeurs sauvegardées (et non des anciennes).
      const updated = await res.json()
      setQrSticker(updated)
      setDesignDirty(false)
      toast({ title: 'Design enregistré' })
    } catch (e) {
      toast({
        variant: 'destructive',
        title: 'Erreur',
        description: e instanceof Error ? e.message : 'Erreur inconnue',
      })
    } finally {
      setDesignSaving(false)
    }
  }

  // Handler changement de la taille du QR (slider)
  const handleQrSizeChange = (newSize: number) => {
    setQrSize(newSize)
    void saveStickerField({ qrSize: newSize })
  }

  // Handler changement du thème visuel du sticker (blanc/noir/transparent)
  const handleThemeChange = (newTheme: 'white' | 'black' | 'transparent') => {
    setStickerTheme(newTheme)
    void saveStickerField({ stickerTheme: newTheme })
  }

  // Handler changement de la taille du texte (slider)
  const handleTextSizeChange = (newSize: number) => {
    if (!textOverlay) return
    const updated = { ...textOverlay, size: newSize }
    setTextOverlay(updated)
    void saveStickerField({ textOverlay: updated })
  }

  // Activer/désactiver le texte
  const handleTextToggle = () => {
    if (textOverlay) {
      // Désactiver
      setTextOverlay(null)
      void saveStickerField({ textOverlay: null })
    } else {
      // Activer avec valeurs par défaut
      const newOverlay = {
        content: 'Scannez-moi !',
        x: 0.5,
        y: 0.15,
        size: 0.06,
      }
      setTextOverlay(newOverlay)
      void saveStickerField({ textOverlay: newOverlay })
    }
  }

  // Modifier le contenu du texte
  const handleTextContentChange = (content: string) => {
    if (!textOverlay) return
    const updated = { ...textOverlay, content }
    setTextOverlay(updated)
    // Save (debounced ideally, mais pour simplifier on save direct)
    void saveStickerField({ textOverlay: updated })
  }

  // Ouvrir l'URL cible dans un nouvel onglet
  const openTarget = (url: string) => {
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  // Télécharger le sticker : compose l'image uploadée par l'utilisateur + un QR code overlay.
  // Le QR est placé en bas-droite, taille = 25% du min(width, height) de l'image.
  // Le thème (blanc/noir/transparent) détermine la couleur de fond du canvas AVANT
  // de dessiner l'image (utile si l'image a de la transparence ou si pas d'image).
  // Si aucune image n'est uploadée, on affiche une erreur demandant d'uploader un design.
  const downloadStickerPng = async (
    sticker: Sticker,
    liveQrPosition: { x: number; y: number },
    liveQrSize: number,
    liveTextOverlay: {
      content: string
      x: number
      y: number
      size: number
    } | null,
    theme: 'white' | 'black' | 'transparent' = 'white'
  ) => {
    try {
      // 1. Charger l'image uploadée
      const imgResponse = await fetch(`/api/stickers/${sticker.id}/image`)
      if (!imgResponse.ok) {
        throw new Error(
          imgResponse.status === 404
            ? 'Aucun design uploadé. Importe d\'abord une image depuis le bouton ci-dessus.'
            : `Erreur chargement image (${imgResponse.status})`
        )
      }
      const imgBlob = await imgResponse.blob()
      const imgUrl = URL.createObjectURL(imgBlob)

      // 2. Récupérer le SVG du QR depuis le DOM (rendu par <QRCodeSVG> caché)
      const svgEl = qrSvgRef.current?.querySelector('svg')
      if (!svgEl) {
        throw new Error('QR code non trouvé dans le DOM')
      }
      const qrSvgString = new XMLSerializer().serializeToString(svgEl)
      const qrSvgWithXmlns = qrSvgString.includes('xmlns=')
        ? qrSvgString
        : qrSvgString.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
      const qrBlob = new Blob([qrSvgWithXmlns], {
        type: 'image/svg+xml;charset=utf-8',
      })
      const qrUrl = URL.createObjectURL(qrBlob)

      // 3. Charger les 2 images en parallèle
      const [bgImg, qrImg] = await Promise.all([
        loadImage(imgUrl),
        loadImage(qrUrl),
      ])

      // 4. Composer sur canvas (taille = résolution naturelle de l'image bg)
      const canvas = document.createElement('canvas')
      canvas.width = bgImg.naturalWidth
      canvas.height = bgImg.naturalHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        throw new Error('Canvas non supporté')
      }
      // 🎨 Remplir le fond selon le thème AVANT de dessiner l'image
      // - white : fond blanc #ffffff
      // - black : fond noir #0a0a0a
      // - transparent : ne rien remplir (le canvas reste transparent — utile si l'image
      //   uploadée a de la transparence PNG, ou pour faire un sticker sans fond)
      if (theme === 'white') {
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
      } else if (theme === 'black') {
        ctx.fillStyle = '#0a0a0a'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
      }
      // theme === 'transparent' → pas de fill (canvas transparent)
      // Dessiner l'image de fond (rendu à sa résolution naturelle)
      ctx.drawImage(bgImg, 0, 0)

      // 5. Dessiner le QR code à la position sauvegardée (ou bas-droite par défaut)
      //    Position = CENTRE du QR en % des dimensions de l'image.
      //    Taille : qrSize % du min(width, height) — SANS clamp fixe.
      //    Le QR fait exactement la même proportion que dans l'aperçu.
      const minDim = Math.min(bgImg.naturalWidth, bgImg.naturalHeight)
      const clampedQrSize = Math.max(0.05, Math.min(0.8, liveQrSize ?? 0.25))
      const qrSize = Math.round(minDim * clampedQrSize)
      // Position du CENTRE du QR (en px) à partir de la position LIVE passée en argument
      // (la state qrPosition est mise à jour par le drag, contrairement à sticker.qrPosition
      // qui est resté à la valeur initiale du chargement du modal)
      const pos = liveQrPosition ?? { x: 0.85, y: 0.85 }
      const qrCenterX = pos.x * bgImg.naturalWidth
      const qrCenterY = pos.y * bgImg.naturalHeight
      const qrX = qrCenterX - qrSize / 2
      const qrY = qrCenterY - qrSize / 2

      // Pas de fond blanc — le QR est dessiné directement sur l'image (transparent).
      // L'utilisateur doit s'assurer que son design a une zone claire à l'endroit du QR.
      ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize)

      // 6. Dessiner le texte overlay (si présent)
      if (liveTextOverlay && liveTextOverlay.content.trim()) {
        const fontSize = Math.round(minDim * liveTextOverlay.size)
        ctx.font = `bold ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        const textX = liveTextOverlay.x * bgImg.naturalWidth
        const textY = liveTextOverlay.y * bgImg.naturalHeight
        // Ombre portée pour la lisibilité sur fond clair ou foncé
        ctx.shadowColor = 'rgba(0, 0, 0, 0.6)'
        ctx.shadowBlur = Math.round(fontSize * 0.15)
        ctx.shadowOffsetX = 0
        ctx.shadowOffsetY = Math.round(fontSize * 0.06)
        ctx.fillStyle = '#ffffff'
        // Support multi-ligne (split sur \n)
        const lines = liveTextOverlay.content.split('\n')
        const lineHeight = Math.round(fontSize * 1.2)
        const totalHeight = lineHeight * lines.length
        const startY = textY - totalHeight / 2 + fontSize / 2
        lines.forEach((line, i) => {
          ctx.fillText(line, textX, startY + i * lineHeight)
        })
        // Reset shadow
        ctx.shadowColor = 'transparent'
        ctx.shadowBlur = 0
        ctx.shadowOffsetX = 0
        ctx.shadowOffsetY = 0
      }

      // 6. Libérer les Object URLs
      URL.revokeObjectURL(imgUrl)
      URL.revokeObjectURL(qrUrl)

      // 7. Télécharger le PNG
      canvas.toBlob((blob) => {
        if (!blob) {
          toast({
            variant: 'destructive',
            title: 'Téléchargement impossible',
            description: 'Échec de génération du PNG',
          })
          return
        }
        const dlUrl = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = dlUrl
        a.download = `sticker-${sticker.slug}.png`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        URL.revokeObjectURL(dlUrl)
        toast({
          title: 'Sticker téléchargé',
          description: `sticker-${sticker.slug}.png`,
        })
      }, 'image/png')
    } catch (e) {
      toast({
        variant: 'destructive',
        title: 'Téléchargement impossible',
        description: e instanceof Error ? e.message : 'Erreur inconnue',
      })
    }
  }

  // Écran de chargement pendant la vérification de session
  if (authState.status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50">
        <div className="flex flex-col items-center text-zinc-400">
          <Loader2 size={28} className="animate-spin mb-3" />
          <p className="text-sm">Vérification de l&apos;authentification...</p>
        </div>
      </div>
    )
  }

  // Écran d'erreur de configuration
  if (authState.status === 'unconfigured') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 p-6">
        <Card className="max-w-md w-full bg-white border-zinc-200">
          <CardHeader>
            <CardTitle className="text-zinc-900">Authentification non configurée</CardTitle>
            <CardDescription>
              La variable d&apos;environnement <code className="px-1 py-0.5 bg-zinc-100 rounded text-xs font-mono">ADMIN_PASSWORD</code> n&apos;est pas définie.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-zinc-600">
            <p>
              Pour activer l&apos;authentification, ajoutez dans votre fichier <code className="px-1 py-0.5 bg-zinc-100 rounded text-xs font-mono">.env</code> :
            </p>
            <pre className="bg-zinc-900 text-zinc-100 text-xs p-3 rounded overflow-x-auto">
{`ADMIN_PASSWORD=votre-mot-de-passe-secret`}
            </pre>
            <p>
              Puis redémarrez le serveur de développement.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  // Écran de connexion
  if (authState.status === 'unauthenticated') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 p-6">
        <Card className="max-w-md w-full bg-white border-zinc-200">
          <CardHeader className="space-y-3 text-center">
            {/* Logo de marque en grand, sur fond sombre */}
            <div className="mx-auto w-16 h-16 rounded-2xl bg-zinc-900 flex items-center justify-center p-3 shadow-lg shadow-zinc-900/20">
              <img
                src={BRAND_LOGO_URL}
                alt={`Logo ${BRAND_NAME}`}
                width={48}
                height={48}
                className="w-full h-full"
              />
            </div>
            <div>
              <CardTitle className="text-zinc-900 text-2xl tracking-tight">
                {BRAND_NAME}
              </CardTitle>
              <p className="text-xs text-zinc-500 font-medium uppercase tracking-wider mt-1">
                Accès administrateur
              </p>
            </div>
            <CardDescription>
              Saisissez le mot de passe pour gérer les stickers.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="password">Mot de passe</Label>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  autoFocus
                  placeholder="••••••••••••"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  disabled={loginLoading}
                />
              </div>
              <Button
                type="submit"
                className="w-full"
                disabled={loginLoading || !loginPassword}
              >
                {loginLoading ? (
                  <>
                    <Loader2 size={16} className="mr-1.5 animate-spin" />
                    Connexion...
                  </>
                ) : (
                  'Se connecter'
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    )
  }

  // Rendu principal (authentifié)
  return (
    <div className="min-h-screen flex flex-col bg-zinc-50">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-zinc-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Logo de marque dans un conteneur sombre pour le contraste sur fond blanc */}
            <div className="w-9 h-9 rounded-lg bg-zinc-900 flex items-center justify-center p-1.5 shrink-0">
              <img
                src={BRAND_LOGO_URL}
                alt={`Logo ${BRAND_NAME}`}
                width={26}
                height={26}
                className="w-full h-full"
              />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-semibold text-zinc-900 tracking-tight truncate">
                {BRAND_NAME}
              </h1>
              <p className="text-[11px] text-zinc-500 -mt-0.5 hidden sm:block">
                Tableau de bord stickers QR
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              onClick={() => setScannerOpen(true)}
              variant="outline"
              size="icon"
              title="Scanner un sticker physique"
              aria-label="Scanner"
              className="shrink-0"
            >
              <ScanLine size={16} />
            </Button>
            <Button onClick={() => openEdit()} size="sm" className="shrink-0">
              <Plus size={14} className="sm:mr-1.5" />
              <span className="hidden sm:inline">Nouveau sticker</span>
              <span className="sm:hidden sr-only">Nouveau sticker</span>
            </Button>
            <Button
              onClick={() => setBulkOpen(true)}
              variant="outline"
              size="sm"
              className="shrink-0 hidden sm:inline-flex"
              title="Créer plusieurs stickers d'un coup + page d'impression"
            >
              <Layers size={14} className="mr-1.5" />
              Création en masse
            </Button>
            <Button
              onClick={() => setDeleteAllOpen(true)}
              variant="ghost"
              size="sm"
              className="shrink-0 hidden sm:inline-flex text-red-600 hover:text-red-700 hover:bg-red-50"
              title="Supprimer TOUS les stickers (cleanup)"
            >
              <Trash2 size={14} className="mr-1.5" />
              Tout supprimer
            </Button>
            <Button
              onClick={handleLogout}
              variant="ghost"
              size="icon"
              title="Se déconnecter"
              aria-label="Se déconnecter"
              className="shrink-0 text-zinc-500 hover:text-zinc-900"
            >
              <LogOut size={16} />
            </Button>
          </div>
        </div>
      </header>

      {/* Contenu */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8">
        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 mb-6">
          <StatCard
            label="Stickers"
            value={stats.total}
            icon={<StickyNote size={16} />}
          />
          <StatCard
            label="Configurés"
            value={stats.configured}
            icon={<Globe size={16} />}
            tone="green"
          />
          <StatCard
            label="Vierges"
            value={stats.blank}
            icon={<EyeOff size={16} />}
            tone="amber"
          />
          <StatCard
            label="Scans totaux"
            value={stats.totalScans}
            icon={<MousePointerClick size={16} />}
            tone="blue"
          />
        </div>

        {/* Filtres + recherche */}
        <div className="flex flex-col sm:flex-row gap-3 mb-4">
          <div className="relative flex-1">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
            />
            <Input
              placeholder="Rechercher par slug, label ou URL..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 bg-white"
            />
          </div>

          {/* Filtre par catégorie */}
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-zinc-200 bg-white text-sm font-medium text-zinc-700 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            {stickerCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'all' ? '📋 Toutes catégories' : cat}
              </option>
            ))}
          </select>

          <div className="flex gap-1.5 bg-white rounded-lg border border-zinc-200 p-1">
            <FilterButton
              active={filter === 'all'}
              onClick={() => setFilter('all')}
            >
              Tous
            </FilterButton>
            <FilterButton
              active={filter === 'configured'}
              onClick={() => setFilter('configured')}
            >
              Configurés
            </FilterButton>
            <FilterButton
              active={filter === 'blank'}
              onClick={() => setFilter('blank')}
            >
              Vierges
            </FilterButton>
          </div>
        </div>

        {/* Liste */}
        <Card className="bg-white border-zinc-200">
          <CardContent className="p-0">
            {loading ? (
              <div className="flex flex-col items-center justify-center py-16 text-zinc-400">
                <Loader2 size={24} className="animate-spin mb-2" />
                <p className="text-sm">Chargement des stickers...</p>
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-zinc-400">
                <StickyNote size={32} className="mb-3 opacity-40" />
                <p className="text-sm">
                  {stickers.length === 0
                    ? 'Aucun sticker pour le moment. Cliquez sur "Nouveau sticker" pour commencer.'
                    : 'Aucun sticker ne correspond à votre recherche.'}
                </p>
              </div>
            ) : (
              // Plain div avec overflow-y-auto — plus fiable que <ScrollArea>
              // de Radix qui ne contraint pas bien max-h (le Viewport interne
              // a size-full qui ne résout pas sans height explicite sur le
              // parent). Sur certains navigateurs, les cartes débordaient sur
              // la section StatsDetailSection juste en dessous.
              <div className="max-h-[60vh] overflow-y-auto overscroll-contain">
                <div className="flex flex-col gap-2.5 p-3">
                  {filtered.map((s) => (
                    <StickerRow
                      key={s.id}
                      sticker={s}
                      category={getStickerCategory(s)}
                      onEdit={() => openEdit(s)}
                      onDelete={() => setDeleteId(s.id)}
                      onQr={() => openQr(s)}
                      onCopyUrl={() => copyPublicUrl(s.slug)}
                      onOpenTarget={() => s.targetUrl && openTarget(s.targetUrl)}
                      onDuplicate={() => handleDuplicate(s)}
                      publicUrl={getPublicUrl(s.slug)}
                    />
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Section Statistiques détaillées */}
        <StatsDetailSection
          stats={statsData}
          loading={statsLoading}
          onRefresh={fetchStats}
          onOpenSticker={(slug) => {
            // Ouvrir le modal QR du sticker
            const sticker = stickers.find((s) => s.slug === slug)
            if (sticker) {
              setQrSticker(sticker)
              setQrOpen(true)
            }
          }}
        />

        {/* Section Catégories / Modèles */}
        <CategoriesSection />

        {/* Section Annonces */}
        <AnnoncesSection />

        {/* Section Commandes reçues (panier revendeur) */}
        <OrdersSection />
      </main>

      {/* Footer */}
      <footer className="mt-auto bg-white border-t border-zinc-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-center gap-2 text-xs text-zinc-400">
          <img
            src={BRAND_LOGO_URL}
            alt=""
            width={14}
            height={14}
            className="opacity-60"
            aria-hidden="true"
          />
          <span>
            {BRAND_NAME} — chaque sticker est accessible via{' '}
            <code className="text-zinc-600">/api/r/&lt;slug&gt;</code>
          </span>
        </div>
      </footer>

      {/* Modal d'édition / création */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingId ? 'Modifier le sticker' : 'Nouveau sticker'}
            </DialogTitle>
            <DialogDescription>
              {editingId
                ? 'Changez l\'URL de redirection, le label ou le statut. Laissez l\'URL vide pour un sticker vierge.'
                : 'Créez un sticker vierge (sans URL) ou configurez-le immédiatement. Le slug est généré automatiquement si vous n\'en indiquez pas.'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="label">Label (optionnel)</Label>
              <Input
                id="label"
                placeholder="Ex : Sticker stand salon B26"
                value={form.label}
                onChange={(e) =>
                  setForm((f) => ({ ...f, label: e.target.value }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="targetUrl">URL cible</Label>
              <Input
                id="targetUrl"
                placeholder="https://www.tiktok.com/@votre-compte"
                value={form.targetUrl}
                onChange={(e) =>
                  setForm((f) => ({ ...f, targetUrl: e.target.value }))
                }
              />
              <p className="text-xs text-zinc-500">
                Laissez vide pour un sticker non configuré (redirige vers la page d&apos;attente).
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="slug">Slug personnalisé (optionnel)</Label>
              <Input
                id="slug"
                placeholder="auto-généré si vide"
                value={form.slug}
                onChange={(e) =>
                  setForm((f) => ({ ...f, slug: e.target.value }))
                }
                disabled={!!editingId}
              />
              {editingId && (
                <p className="text-xs text-amber-600">
                  Le slug ne peut pas être modifié après création (il est encodé dans le QR code physique).
                </p>
              )}
            </div>

            {/* Réseau (auto-détecté ou forcé) */}
            <div className="space-y-1.5">
              <Label htmlFor="customNetwork">Réseau affiché sur le sticker</Label>
              <select
                id="customNetwork"
                value={form.customNetwork}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    customNetwork: e.target
                      .value as StickerForm['customNetwork'],
                  }))
                }
                className="w-full px-3 py-2 rounded-md border border-zinc-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 focus:border-transparent"
              >
                <option value="auto">
                  Auto-détecté depuis l&apos;URL{form.targetUrl ? ` (${detectNetwork(form.targetUrl) || 'aucun réseau détecté'})` : ''}
                </option>
                <option value="google">⭐ Google (avis 5 étoiles)</option>
                <option value="instagram">📸 Instagram (followers)</option>
                <option value="tiktok">🎵 TikTok (abonnés vidéos)</option>
                <option value="whatsapp">📲 WhatsApp (chat direct)</option>
                <option value="youtube">▶️ YouTube (abonnés chaîne)</option>
                <option value="facebook">👥 Facebook (fans page)</option>
                <option value="snapchat">👻 Snapchat (ajout snap)</option>
                <option value="none">🚫 Aucun logo (sticker générique)</option>
              </select>
              <p className="text-xs text-zinc-500">
                Force le logo affiché en haut du sticker. « Auto » détecte depuis l&apos;URL cible.
              </p>
            </div>

            {/* Texte d'action personnalisé */}
            <div className="space-y-1.5">
              <Label htmlFor="customActionText">
                Texte d&apos;action personnalisé <span className="text-zinc-400 font-normal">(optionnel)</span>
              </Label>
              <Input
                id="customActionText"
                placeholder={(() => {
                  const net = form.customNetwork === 'auto'
                    ? detectNetwork(form.targetUrl)
                    : form.customNetwork === 'none'
                      ? null
                      : form.customNetwork
                  return net ? NETWORKS[net].action : 'Scannez ce QR code'
                })()}
                value={form.customActionText}
                onChange={(e) =>
                  setForm((f) => ({ ...f, customActionText: e.target.value }))
                }
              />
              <p className="text-xs text-zinc-500">
                Laisse vide pour utiliser le texte par défaut du réseau. Sinon, tape ton propre message
                (ex : « Notez-nous 5 étoiles sur Google ! ⭐ », « Suis-nous sur TikTok 🎵 »).
              </p>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 p-3">
              <div>
                <Label htmlFor="active" className="text-sm font-medium">
                  Sticker actif
                </Label>
                <p className="text-xs text-zinc-500">
                  Désactivé = redirige vers page d&apos;attente même si URL configurée
                </p>
              </div>
              <Switch
                id="active"
                checked={form.active}
                onCheckedChange={(c) =>
                  setForm((f) => ({ ...f, active: c }))
                }
              />
            </div>

            {/* Mode template — impression en masse */}
            <div className="flex items-start justify-between gap-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3">
              <div className="min-w-0">
                <Label htmlFor="isTemplate" className="text-sm font-medium">
                  Mode impression en masse
                </Label>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Tu imprimes ce sticker en plusieurs exemplaires identiques.
                  Chaque client qui scanne et configure son URL crée
                  automatiquement une nouvelle ligne dans l&apos;admin —
                  l&apos;original reste ouvert pour les prochains scans.
                </p>
              </div>
              <Switch
                id="isTemplate"
                checked={form.isTemplate}
                onCheckedChange={(c) =>
                  setForm((f) => ({ ...f, isTemplate: c }))
                }
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setEditOpen(false)}
              disabled={saving}
            >
              Annuler
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? (
                <>
                  <Loader2 size={16} className="mr-1.5 animate-spin" />
                  Sauvegarde...
                </>
              ) : editingId ? (
                'Enregistrer'
              ) : (
                'Créer'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal : import image + preview avec QR overlay DRAGGABLE + download */}
      <Dialog open={qrOpen} onOpenChange={setQrOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Design du sticker</DialogTitle>
            <DialogDescription>
              Importe ton propre design. Le QR code est déplaçable sur l&apos;image — glisse-le où tu veux.
            </DialogDescription>
          </DialogHeader>
          {qrSticker && (
            <div className="flex flex-col items-center py-2">
              {/* Sélecteur de thème visuel : Blanc / Noir / Transparent */}
              <div className="w-full mb-3">
                <Label className="text-[11px] text-zinc-600 mb-1.5 block">
                  Thème du sticker (fond)
                </Label>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    onClick={() => handleThemeChange('white')}
                    className={`p-2 rounded-lg border text-xs font-semibold flex flex-col items-center gap-1 transition-colors ${
                      stickerTheme === 'white'
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                        : 'border-zinc-200 hover:border-zinc-300 text-zinc-700'
                    }`}
                  >
                    <div className="w-8 h-8 rounded-md border border-zinc-300 bg-white flex items-center justify-center">
                      <div className="w-4 h-4 rounded-sm bg-black" />
                    </div>
                    Blanc
                  </button>
                  <button
                    onClick={() => handleThemeChange('black')}
                    className={`p-2 rounded-lg border text-xs font-semibold flex flex-col items-center gap-1 transition-colors ${
                      stickerTheme === 'black'
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                        : 'border-zinc-200 hover:border-zinc-300 text-zinc-700'
                    }`}
                  >
                    <div className="w-8 h-8 rounded-md bg-zinc-900 flex items-center justify-center">
                      <div className="w-4 h-4 rounded-sm bg-white" />
                    </div>
                    Noir
                  </button>
                  <button
                    onClick={() => handleThemeChange('transparent')}
                    className={`p-2 rounded-lg border text-xs font-semibold flex flex-col items-center gap-1 transition-colors ${
                      stickerTheme === 'transparent'
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                        : 'border-zinc-200 hover:border-zinc-300 text-zinc-700'
                    }`}
                  >
                    <div
                      className="w-8 h-8 rounded-md border border-zinc-300"
                      style={{
                        backgroundImage:
                          'linear-gradient(45deg, #e5e7eb 25%, transparent 25%, transparent 75%, #e5e7eb 75%), linear-gradient(45deg, #e5e7eb 25%, white 25%, white 75%, #e5e7eb 75%)',
                        backgroundSize: '8px 8px',
                        backgroundPosition: '0 0, 4px 4px',
                      }}
                    />
                    Transparent
                  </button>
                </div>
                <p className="text-[10px] text-zinc-500 mt-1.5">
                  {stickerTheme === 'white' && 'Fond blanc classique (recommandé pour l\'impression standard).'}
                  {stickerTheme === 'black' && 'Fond noir — sticker dark mode premium avec QR blanc.'}
                  {stickerTheme === 'transparent' && 'Pas de fond — pour impression sur papier coloré / transparent.'}
                </p>
              </div>

              {/* QR code caché : sert de source pour la génération du sticker PNG.
                  Ne PAS supprimer, le ref est lu par downloadStickerPng(). */}
              <div
                ref={qrSvgRef}
                aria-hidden="true"
                style={{ position: 'absolute', left: -9999, top: -9999 }}
              >
                <QRCodeSVG
                  value={getPublicUrl(qrSticker.slug)}
                  size={280}
                  level="M"
                  marginSize={0}
                  bgColor="transparent"
                  fgColor={stickerTheme === 'black' ? '#ffffff' : '#000000'}
                />
              </div>

              {/* Zone preview : image uploadée + QR overlay DRAGGABLE */}
              <div
                ref={previewContainerRef}
                className="relative w-full max-w-[320px] mx-auto bg-zinc-100 rounded-xl overflow-hidden border border-zinc-200 touch-none select-none"
                style={{
                  aspectRatio: imageDimensions
                    ? `${imageDimensions.w} / ${imageDimensions.h}`
                    : '1 / 1',
                }}
              >
                {stickerImageDataUrl ? (
                  <>
                    {/* Image de fond */}
                    <img
                      src={stickerImageDataUrl}
                      alt="Design du sticker"
                      className="absolute inset-0 w-full h-full object-cover"
                      draggable={false}
                    />
                    {/* QR overlay draggable + resizable — pas de fond blanc */}
                    <div
                      onPointerDown={handleQrPointerDown}
                      onPointerMove={handleQrPointerMove}
                      onPointerUp={handleQrPointerUp}
                      className={`absolute cursor-move ${isDraggingQr ? 'cursor-grabbing' : ''}`}
                      style={{
                        left: `${qrPosition.x * 100}%`,
                        top: `${qrPosition.y * 100}%`,
                        transform: 'translate(-50%, -50%)',
                        touchAction: 'none',
                      }}
                    >
                      {/* Le QR lui-même — taille dynamique basée sur qrSize */}
                      <QRCodeSVG
                        value={getPublicUrl(qrSticker.slug)}
                        size={Math.max(40, qrPreviewSize)}
                        level="M"
                        marginSize={0}
                        bgColor="transparent"
                        fgColor="#000000"
                        style={{ display: 'block' }}
                      />
                      {/* Poignée de redimensionnement (coin bas-droite) */}
                      <div
                        onPointerDown={handleQrResizeStart}
                        onPointerMove={handleQrResizeMove}
                        onPointerUp={handleQrResizeEnd}
                        className={`absolute -bottom-1.5 -right-1.5 w-4 h-4 rounded-full border-2 border-white shadow-md cursor-se-resize touch-none ${isResizingQr ? 'bg-emerald-500' : 'bg-emerald-400'}`}
                        style={{ touchAction: 'none' }}
                      />
                    </div>
                    {/* Indice drag */}
                    {!isDraggingQr && !isDraggingText && (
                      <div className="absolute top-2 left-2 px-2 py-1 bg-black/60 text-white text-[10px] rounded-full pointer-events-none">
                        ✋ Glisse le QR ou le texte
                      </div>
                    )}
                    {/* Texte overlay draggable (si activé) */}
                    {textOverlay && textOverlay.content.trim() && (
                      <div
                        onPointerDown={handleTextPointerDown}
                        onPointerMove={handleTextPointerMove}
                        onPointerUp={handleTextPointerUp}
                        className={`absolute cursor-move touch-none select-none ${isDraggingText ? 'cursor-grabbing ring-2 ring-emerald-400 rounded' : ''}`}
                        style={{
                          left: `${textOverlay.x * 100}%`,
                          top: `${textOverlay.y * 100}%`,
                          transform: 'translate(-50%, -50%)',
                          touchAction: 'none',
                        }}
                      >
                        <span
                          className="inline-block text-white font-bold max-w-[280px]"
                          style={{
                            // taille fixe pour le preview modal — le rendu final
                            // utilise la vraie taille via canvas (qui dépend de l'image)
                            fontSize: '14px',
                            lineHeight: 1.2,
                            textShadow:
                              '0 2px 6px rgba(0,0,0,0.7), 0 1px 2px rgba(0,0,0,0.9)',
                          }}
                        >
                          {textOverlay.content.split('\n').map((line, i) => (
                            <span
                              key={i}
                              style={{ display: 'block' }}
                            >
                              {line}
                            </span>
                          ))}
                        </span>
                      </div>
                    )}
                  </>
                ) : imageLoading ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-zinc-400">
                    <Loader2 size={24} className="animate-spin mb-2" />
                    <p className="text-xs">Chargement...</p>
                  </div>
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-zinc-400 p-4 text-center">
                    <StickyNote size={32} className="mb-2 opacity-40" />
                    <p className="text-xs">
                      Aucun design importé.<br/>
                      Importe ton image ci-dessous.
                    </p>
                  </div>
                )}
              </div>

              {/* Aperçu QR stylisé (branded) — points ronds + couleurs réseau */}
              {qrSticker && (
                <div className="mt-3 w-full p-3 rounded-lg border border-zinc-200 bg-zinc-50">
                  <p className="text-[10px] text-zinc-600 font-semibold uppercase tracking-wider mb-2 text-center">
                    Aperçu QR stylisé {(() => {
                      const net = getEffectiveNetwork(qrSticker.targetUrl, form.customNetwork === 'auto' ? null : form.customNetwork as any)
                      return net ? `(${net})` : '(générique)'
                    })()}
                  </p>
                  <div className="flex justify-center">
                    <BrandedQR
                      data={getPublicUrl(qrSticker.slug)}
                      network={getEffectiveNetwork(qrSticker.targetUrl, form.customNetwork === 'auto' ? null : form.customNetwork as any)}
                      size={180}
                      logoUrl={(() => {
                        const net = getEffectiveNetwork(qrSticker.targetUrl, form.customNetwork === 'auto' ? null : form.customNetwork as any)
                        if (!net) return undefined
                        return NETWORK_LOGO_PATHS[net]
                      })()}
                    />
                  </div>
                </div>
              )}

              {/* Boutons upload / supprimer */}
              <div className="mt-3 w-full">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  id="sticker-image-upload"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) handleImageUpload(f)
                    e.target.value = '' // permet de re-uploader le même fichier
                  }}
                />
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    disabled={imageLoading}
                    onClick={() => document.getElementById('sticker-image-upload')?.click()}
                  >
                    {imageLoading ? (
                      <Loader2 size={14} className="mr-1.5 animate-spin" />
                    ) : null}
                    {stickerImageDataUrl ? 'Remplacer' : 'Importer mon design'}
                  </Button>
                  {stickerImageDataUrl && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleImageDelete}
                      disabled={imageLoading}
                      title="Supprimer l'image"
                      className="text-red-600 hover:text-red-700 hover:bg-red-50"
                    >
                      <Trash2 size={14} />
                    </Button>
                  )}
                </div>
                <p className="text-[10px] text-zinc-400 text-center mt-1">
                  PNG, JPG ou WebP — max 2 MB
                </p>
              </div>

              {/* Texte overlay (uniquement si une image est uploadée) */}
              {stickerImageDataUrl && (
                <div className="mt-3 w-full space-y-3 border-t border-zinc-100 pt-3">
                  {/* Tableau de bord QR */}
                  <div className="rounded-lg border border-zinc-200 p-3 space-y-3 bg-zinc-50">
                    <p className="text-xs font-bold text-zinc-700 uppercase tracking-wider">
                      🎛️ Tableau de bord QR
                    </p>

                    {/* Taille du QR */}
                    <div>
                      <Label className="text-[10px] text-zinc-600 mb-1 flex items-center justify-between">
                        <span>Taille du QR</span>
                        <span className="font-bold text-emerald-600">{Math.round(qrSize * 100)}%</span>
                      </Label>
                      <input
                        type="range"
                        min="0.05"
                        max="0.8"
                        step="0.01"
                        value={qrSize}
                        onChange={(e) => handleQrSizeChange(parseFloat(e.target.value))}
                        className="w-full accent-emerald-500"
                      />
                      <div className="flex justify-between text-[9px] text-zinc-400 mt-0.5">
                        <span>5%</span>
                        <span>25% (défaut)</span>
                        <span>80%</span>
                      </div>
                    </div>

                    {/* Position X/Y précise */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label className="text-[10px] text-zinc-600 mb-0.5 block">Position X (horizontal)</Label>
                        <input
                          type="range"
                          min="0.1"
                          max="0.9"
                          step="0.01"
                          value={qrPosition.x}
                          onChange={(e) => {
                            const newPos = { ...qrPosition, x: parseFloat(e.target.value) }
                            setQrPosition(newPos)
                            void saveStickerField({ qrPosition: newPos })
                          }}
                          className="w-full accent-emerald-500"
                        />
                        <span className="text-[9px] text-zinc-400">{Math.round(qrPosition.x * 100)}%</span>
                      </div>
                      <div>
                        <Label className="text-[10px] text-zinc-600 mb-0.5 block">Position Y (vertical)</Label>
                        <input
                          type="range"
                          min="0.1"
                          max="0.9"
                          step="0.01"
                          value={qrPosition.y}
                          onChange={(e) => {
                            const newPos = { ...qrPosition, y: parseFloat(e.target.value) }
                            setQrPosition(newPos)
                            void saveStickerField({ qrPosition: newPos })
                          }}
                          className="w-full accent-emerald-500"
                        />
                        <span className="text-[9px] text-zinc-400">{Math.round(qrPosition.y * 100)}%</span>
                      </div>
                    </div>

                    {/* Boutons de position rapide */}
                    <div className="grid grid-cols-3 gap-1">
                      <button
                        onClick={() => { const p = {x: 0.15, y: 0.85}; setQrPosition(p); void saveStickerField({ qrPosition: p }) }}
                        className="text-[9px] py-1 rounded border border-zinc-200 hover:border-emerald-400 hover:bg-emerald-50"
                      >↙ Bas-G</button>
                      <button
                        onClick={() => { const p = {x: 0.5, y: 0.85}; setQrPosition(p); void saveStickerField({ qrPosition: p }) }}
                        className="text-[9px] py-1 rounded border border-zinc-200 hover:border-emerald-400 hover:bg-emerald-50"
                      >↓ Bas-C</button>
                      <button
                        onClick={() => { const p = {x: 0.85, y: 0.85}; setQrPosition(p); void saveStickerField({ qrPosition: p }) }}
                        className="text-[9px] py-1 rounded border border-zinc-200 hover:border-emerald-400 hover:bg-emerald-50"
                      >↘ Bas-D</button>
                      <button
                        onClick={() => { const p = {x: 0.15, y: 0.5}; setQrPosition(p); void saveStickerField({ qrPosition: p }) }}
                        className="text-[9px] py-1 rounded border border-zinc-200 hover:border-emerald-400 hover:bg-emerald-50"
                      >← Milieu-G</button>
                      <button
                        onClick={() => { const p = {x: 0.5, y: 0.5}; setQrPosition(p); void saveStickerField({ qrPosition: p }) }}
                        className="text-[9px] py-1 rounded border border-zinc-200 hover:border-emerald-400 hover:bg-emerald-50"
                      >● Centre</button>
                      <button
                        onClick={() => { const p = {x: 0.85, y: 0.5}; setQrPosition(p); void saveStickerField({ qrPosition: p }) }}
                        className="text-[9px] py-1 rounded border border-zinc-200 hover:border-emerald-400 hover:bg-emerald-50"
                      >→ Milieu-D</button>
                    </div>
                  </div>

                  {/* Indice redimensionnement */}
                  <p className="text-[10px] text-zinc-400 text-center">
                    📐 Glisse aussi la pastille verte (coin du QR) pour redimensionner directement sur l'image
                  </p>

                  {/* Toggle texte overlay */}
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 p-2.5">
                    <div>
                      <Label className="text-sm font-medium">
                        Texte sur l&apos;image
                      </Label>
                      <p className="text-[10px] text-zinc-500">
                        Ajoute un message personnalisé (draggable)
                      </p>
                    </div>
                    <Switch
                      checked={!!textOverlay}
                      onCheckedChange={handleTextToggle}
                    />
                  </div>

                  {/* Input contenu + slider taille du texte (si activé) */}
                  {textOverlay && (
                    <div className="space-y-2 pl-2 border-l-2 border-emerald-200">
                      <textarea
                        placeholder="Ton message (ex: Scannez pour un avis ⭐)"
                        value={textOverlay.content}
                        onChange={(e) =>
                          handleTextContentChange(e.target.value)
                        }
                        rows={2}
                        className="w-full px-2 py-1.5 text-sm rounded border border-zinc-200 bg-white resize-none focus:outline-none focus:ring-2 focus:ring-emerald-400"
                      />
                      <div>
                        <Label className="text-[10px] text-zinc-600 mb-1 block">
                          Taille du texte : {Math.round(textOverlay.size * 1000) / 10}%
                        </Label>
                        <input
                          type="range"
                          min="0.02"
                          max="0.15"
                          step="0.005"
                          value={textOverlay.size}
                          onChange={(e) =>
                            handleTextSizeChange(parseFloat(e.target.value))
                          }
                          className="w-full accent-emerald-500"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Actions : copier URL (silencieux, sans afficher l'URL) + download */}
              <div className="mt-4 flex gap-2 w-full">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => copyPublicUrl(qrSticker.slug)}
                >
                  <Copy size={14} className="mr-1.5" />
                  Copier l&apos;URL
                </Button>
                <Button
                  size="sm"
                  className="flex-1"
                  disabled={!stickerImageDataUrl}
                  onClick={() =>
                    downloadStickerPng(qrSticker, qrPosition, qrSize, textOverlay, stickerTheme)
                  }
                >
                  <Download size={14} className="mr-1.5" />
                  Télécharger
                </Button>
              </div>

              {/* Bouton Enregistrer — save manuelle de tout le design.
                  Plus d'auto-save sur chaque drag/slider/preset → le QR
                  ne "bouge" plus après édition. */}
              <div className="mt-3 w-full">
                <Button
                  onClick={handleSaveDesign}
                  disabled={designSaving || !designDirty}
                  className="w-full"
                >
                  {designSaving ? (
                    <>
                      <Loader2 size={14} className="mr-1.5 animate-spin" />
                      Enregistrement...
                    </>
                  ) : designDirty ? (
                    <>
                      <Save size={14} className="mr-1.5" />
                      Enregistrer le design
                    </>
                  ) : (
                    <>
                      <Check size={14} className="mr-1.5" />
                      Design enregistré
                    </>
                  )}
                </Button>
                {designDirty && (
                  <p className="text-[11px] text-amber-600 mt-1.5 text-center">
                    Modifies non enregistrés — clique pour sauvegarder.
                  </p>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal Scanner QR code (caméra + quick edit) */}
      <ScannerModal
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        onSlugScanned={handleSlugScanned}
        stickers={stickers.map((s) => ({
          id: s.id,
          slug: s.slug,
          label: s.label,
          targetUrl: s.targetUrl,
          active: s.active,
          scanCount: s.scanCount,
        }))}
      />

      {/* Bouton flottant Assistant IA */}
      <button
        onClick={() => setAiAssistantOpen(true)}
        className="fixed bottom-6 right-6 z-40 px-4 py-3 rounded-full bg-gradient-to-r from-emerald-500 to-emerald-600 text-white font-bold text-sm shadow-2xl shadow-emerald-500/30 hover:scale-105 active:scale-95 transition-transform flex items-center gap-2"
        title="Assistant IA — crée et personnalise tes cartes avec l'IA"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>
          <path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>
        </svg>
        Assistant IA
      </button>

      {/* Modal Assistant IA (chat + génération d'images) */}
      <AIAssistantModal open={aiAssistantOpen} onOpenChange={setAiAssistantOpen} />

      {/* Modal création en masse — N stickers vierges + page impression */}
      <BulkCreateDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        onCreated={(slugs) => {
          // Stocker les slugs en sessionStorage (au cas où l'URL serait trop longue)
          try {
            sessionStorage.setItem('bulk-print-slugs', JSON.stringify(slugs))
          } catch {}
          // Et aussi dans l'URL pour partageabilité
          const slugsParam = slugs.join(',')
          // Limiter la longueur URL — si > 1500 chars, on se base uniquement sur sessionStorage
          if (slugsParam.length < 1500) {
            window.location.href = `/admin/print/batch?slugs=${slugsParam}`
          } else {
            window.location.href = `/admin/print/batch`
          }
        }}
      />

      {/* Confirmation de suppression d'un sticker unique */}
      <AlertDialog
        open={!!deleteId}
        onOpenChange={(o) => !o && setDeleteId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer ce sticker ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est irréversible. Si ce sticker est déjà imprimé sur un
              QR code physique, le scan ne fonctionnera plus.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirmation "Tout supprimer" — cleanup complet avant un nouveau batch */}
      <AlertDialog
        open={deleteAllOpen}
        onOpenChange={(o) => !o && setDeleteAllOpen(false)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer TOUS les stickers ?</AlertDialogTitle>
            <AlertDialogDescription>
              ⚠️ Cette action est <strong>irréversible</strong> et va supprimer
              tous les stickers de la base (stickers configurés, vierges,
              templates, auto-créés), tous les scans et toutes les images
              uploadées. Les commandes ne sont pas affectées.
              <br /><br />
              À utiliser avant de repartir de zéro (nouveau batch, nouvelle
              session de test, etc.).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteAllLoading}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteAll}
              disabled={deleteAllLoading}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {deleteAllLoading ? 'Suppression...' : 'Oui, tout supprimer'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Toaster />
    </div>
  )
}

/* ---------------- Sous-composants ---------------- */

/**
 * Section "Statistiques détaillées" — affichée après la liste des stickers.
 * Contient :
 *   - Top 5 stickers par scans (avec barres horizontales relatives)
 *   - Activité récente : 5 derniers scans (slug + timestamp + label)
 *
 * Bouton "Rafraîchir" pour re-fetcher les stats (utile après un scan de test).
 */
function StatsDetailSection({
  stats,
  loading,
  onRefresh,
  onOpenSticker,
}: {
  stats: StatsPayload | null
  loading: boolean
  onRefresh: () => void
  onOpenSticker: (slug: string) => void
}) {
  // Calcul du max pour les barres horizontales (Top stickers)
  const maxScans =
    stats?.topStickers?.reduce(
      (max, s) => Math.max(max, s.scanCount),
      0
    ) || 0

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
      {/* Top stickers */}
      <Card className="bg-white border-zinc-200">
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base font-semibold">
              Top 5 stickers
            </CardTitle>
            <CardDescription className="text-xs">
              Classés par nombre de scans
            </CardDescription>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onRefresh}
            disabled={loading}
            title="Rafraîchir les statistiques"
          >
            {loading ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <RefreshIcon size={14} />
            )}
          </Button>
        </CardHeader>
        <CardContent className="pt-0">
          {!stats || stats.topStickers.length === 0 ? (
            <p className="text-sm text-zinc-400 py-6 text-center">
              Aucun sticker scanné pour le moment
            </p>
          ) : (
            <div className="space-y-3">
              {stats.topStickers.map((s, i) => {
                const pct =
                  maxScans > 0 ? Math.round((s.scanCount / maxScans) * 100) : 0
                return (
                  <button
                    key={s.slug}
                    onClick={() => onOpenSticker(s.slug)}
                    className="w-full text-left hover:bg-zinc-50 rounded-lg p-2 -m-2 transition-colors group"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                          i === 0
                            ? 'bg-amber-100 text-amber-700'
                            : i === 1
                              ? 'bg-zinc-200 text-zinc-700'
                              : i === 2
                                ? 'bg-orange-100 text-orange-700'
                                : 'bg-zinc-100 text-zinc-500'
                        }`}
                      >
                        {i + 1}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <code className="text-sm font-mono font-medium text-zinc-900 truncate group-hover:underline">
                            {s.slug}
                          </code>
                          <span className="text-xs font-semibold text-zinc-600 shrink-0">
                            {s.scanCount} scan{s.scanCount > 1 ? 's' : ''}
                          </span>
                        </div>
                        {s.label && (
                          <p className="text-xs text-zinc-500 truncate mb-1.5">
                            {s.label}
                          </p>
                        )}
                        {/* Barre horizontale relative */}
                        <div className="h-1.5 bg-zinc-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 rounded-full transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Activité récente */}
      <Card className="bg-white border-zinc-200">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">
            Activité récente
          </CardTitle>
          <CardDescription className="text-xs">
            Les 5 derniers scans
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-0">
          {!stats || stats.recentScans.length === 0 ? (
            <p className="text-sm text-zinc-400 py-6 text-center">
              Aucune activité récente
            </p>
          ) : (
            <div className="space-y-2.5">
              {stats.recentScans.map((scan, i) => (
                <div
                  key={`${scan.slug}-${scan.ts}-${i}`}
                  className="flex items-start gap-3 py-1.5 border-b border-zinc-50 last:border-0"
                >
                  <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-2 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <code className="text-xs font-mono font-medium text-zinc-900 truncate">
                        {scan.slug}
                      </code>
                      <span className="text-xs text-zinc-400 shrink-0 font-mono">
                        {formatRelativeTime(scan.ts)}
                      </span>
                    </div>
                    <div className="text-xs text-zinc-500 truncate">
                      {scan.label ? (
                        <span>{scan.label} · </span>
                      ) : null}
                      <span className="text-zinc-400">
                        → {scan.targetUrl || '(non configuré)'}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

/** Formate un timestamp ISO en "il y a X" relatif. */
function formatRelativeTime(iso: string): string {
  if (!iso) return ''
  const date = new Date(iso)
  const diffMs = Date.now() - date.getTime()
  if (Number.isNaN(diffMs)) return ''
  if (diffMs < 60_000) return 'à l\'instant'
  const diffMin = Math.round(diffMs / 60_000)
  if (diffMin < 60) return `il y a ${diffMin} min`
  const diffH = Math.round(diffMin / 60)
  if (diffH < 24) return `il y a ${diffH}h`
  const diffD = Math.round(diffH / 24)
  if (diffD < 30) return `il y a ${diffD}j`
  return date.toLocaleDateString('fr-FR')
}

/** Icône Refresh custom (évite un import supplémentaire de lucide). */
function RefreshIcon({ size = 16, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
      <path d="M3 21v-5h5" />
    </svg>
  )
}

/**
 * Preview du sticker complet (rendu via renderStickerSvg injecté comme innerHTML).
 * Le SVG est mis à l'échelle via CSS (max-w-full) pour s'adapter au conteneur.
 *
 * @param sticker Le sticker (pour détecter le réseau)
 * @param publicUrl URL publique complète (à afficher sous le QR)
 * @param qrRef Ref vers le QR code caché dans le DOM (pour récupérer le SVG)
 */
function StickerPreview({
  sticker,
  publicUrl,
  qrRef,
}: {
  sticker: Sticker
  publicUrl: string
  qrRef: React.RefObject<HTMLDivElement | null>
}) {
  const [svgHtml, setSvgHtml] = useState<string>('')

  useEffect(() => {
    // Attendre que le QR code caché soit dans le DOM (1 rafFrame suffit en général)
    const raf = requestAnimationFrame(() => {
      const svgEl = qrRef.current?.querySelector('svg')
      if (!svgEl) {
        setSvgHtml('')
        return
      }
      const qrSvgString = new XMLSerializer().serializeToString(svgEl)
      const network = getEffectiveNetwork(
        sticker.targetUrl,
        sticker.customNetwork ?? null
      )
      const stickerSvg = renderStickerSvg({
        qrSvgString,
        network,
        publicUrl,
        brandName: BRAND_NAME,
        brandLogoUrl: BRAND_LOGO_URL,
        brandPhone: BRAND_PHONE,
        baseUrl: typeof window !== 'undefined' ? window.location.origin : undefined,
        customActionText: sticker.customActionText ?? null,
      })
      setSvgHtml(stickerSvg)
    })
    return () => cancelAnimationFrame(raf)
  }, [sticker, publicUrl, qrRef])

  if (!svgHtml) {
    return (
      <div className="w-full aspect-square max-w-[280px] mx-auto bg-zinc-100 rounded-xl animate-pulse" />
    )
  }

  // Le SVG 1181×1181 est mis à l'échelle via CSS max-w-full + aspect-square
  // + height: auto pour préserver les ratios
  return (
    <div
      className="w-full max-w-[320px] mx-auto bg-white rounded-xl overflow-hidden border border-zinc-200 shadow-sm"
      dangerouslySetInnerHTML={{ __html: svgHtml }}
      style={{ aspectRatio: '1 / 1' }}
    />
  )
}

/* ---------------- Section Catégories / Modèles ---------------- */

type Category = {
  id: string
  name: string
  network: string | null
  description: string | null
  price: number
  imagePath: string | null
  createdAt: string
  updatedAt: string
}

function CategoriesSection() {
  const { toast } = useToast()
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState({
    name: '',
    network: '',
    description: '',
    price: '3000',
    imagePath: '',
  })
  // États pour les modèles par catégorie
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null)
  const [catModels, setCatModels] = useState<Record<string, StickerModel[]>>({})
  const [modelLoading, setModelLoading] = useState(false)
  const [showModelForm, setShowModelForm] = useState(false)
  const [editingModelId, setEditingModelId] = useState<string | null>(null)
  const [modelForm, setModelForm] = useState({ name: '', description: '', price: '3000', imagePath: '', popularity: '0' })

  type StickerModel = {
    id: string
    categoryId: string
    name: string
    description: string | null
    price: number
    imagePath: string | null
    stockStatus?: 'in_stock' | 'on_order' | null
    stockQuantity?: number | null
    popularity?: number
    createdAt: string
    updatedAt: string
  }

  const fetchCategories = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/categories', { cache: 'no-store' })
      if (res.ok) {
        const data = await res.json()
        setCategories(data)
      }
    } catch {
      // silencieux
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchCategories()
  }, [fetchCategories])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const payload = {
      name: form.name.trim(),
      network: form.network.trim() || null,
      description: form.description.trim() || null,
      price: parseInt(form.price) || 3000,
      imagePath: form.imagePath.trim() || null,
    }
    if (!payload.name) {
      toast({ variant: 'destructive', title: 'Nom requis' })
      return
    }
    try {
      const url = editingId ? `/api/categories/${editingId}` : '/api/categories'
      const method = editingId ? 'PUT' : 'POST'
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error('Erreur')
      toast({ title: editingId ? 'Catégorie modifiée' : 'Catégorie créée' })
      setShowForm(false)
      setEditingId(null)
      setForm({ name: '', network: '', description: '', price: '3000', imagePath: '' })
      await fetchCategories()
    } catch {
      toast({ variant: 'destructive', title: 'Erreur' })
    }
  }

  const handleEdit = (cat: Category) => {
    setEditingId(cat.id)
    setForm({
      name: cat.name,
      network: cat.network ?? '',
      description: cat.description ?? '',
      price: String(cat.price),
      imagePath: cat.imagePath ?? '',
    })
    setShowForm(true)
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Supprimer cette catégorie ?')) return
    try {
      await fetch(`/api/categories/${id}`, { method: 'DELETE' })
      toast({ title: 'Catégorie supprimée' })
      await fetchCategories()
    } catch {
      toast({ variant: 'destructive', title: 'Erreur' })
    }
  }

  // === Gestion des modèles ===

  const fetchModels = useCallback(async (catId: string) => {
    setModelLoading(true)
    try {
      const res = await fetch(`/api/categories/${catId}/models`, { cache: 'no-store' })
      if (res.ok) {
        const data = await res.json()
        setCatModels((prev) => ({ ...prev, [catId]: data }))
      }
    } catch {}
    setModelLoading(false)
  }, [])

  const setSelectedCategory = (cat: Category) => {
    setSelectedCategoryId((prev) => (prev === cat.id ? null : cat.id))
    setShowModelForm(false)
  }

  const handleModelSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedCategoryId || !modelForm.name.trim()) {
      toast({ variant: 'destructive', title: 'Nom requis' })
      return
    }
    try {
      const payload = {
        name: modelForm.name.trim(),
        description: modelForm.description.trim() || null,
        price: parseInt(modelForm.price) || undefined,
        imagePath: modelForm.imagePath.trim() || null,
        popularity: parseInt(modelForm.popularity) || 0,
      }
      if (editingModelId) {
        await fetch(`/api/models/${editingModelId}`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
        toast({ title: 'Modèle modifié' })
      } else {
        await fetch(`/api/categories/${selectedCategoryId}/models`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
        toast({ title: 'Modèle créé' })
      }
      setShowModelForm(false)
      setEditingModelId(null)
      setModelForm({ name: '', description: '', price: '3000', imagePath: '', popularity: '0' })
      await fetchModels(selectedCategoryId)
    } catch {
      toast({ variant: 'destructive', title: 'Erreur' })
    }
  }

  const handleEditModel = (m: StickerModel) => {
    setEditingModelId(m.id)
    setModelForm({ name: m.name, description: m.description ?? '', price: String(m.price), imagePath: m.imagePath ?? '', popularity: String(m.popularity ?? 0) })
    setShowModelForm(true)
  }

  // Ajustement rapide de la popularité (boutons ± dans la liste des modèles)
  const adjustPopularity = async (m: StickerModel, delta: number) => {
    const newPop = Math.max(0, (m.popularity ?? 0) + delta)
    try {
      await fetch(`/api/models/${m.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ popularity: newPop }),
      })
      // Mise à jour optimiste du cache local
      if (selectedCategoryId && catModels[selectedCategoryId]) {
        setCatModels((prev) => ({
          ...prev,
          [selectedCategoryId]: prev[selectedCategoryId]
            .map((mm) => (mm.id === m.id ? { ...mm, popularity: newPop } : mm))
            .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0)),
        }))
      }
      toast({ title: `Popularité: ${newPop}` })
    } catch {
      toast({ variant: 'destructive', title: 'Erreur' })
    }
  }

  const handleDeleteModel = async (modelId: string, catId: string) => {
    if (!confirm('Supprimer ce modèle ?')) return
    try {
      await fetch(`/api/models/${modelId}`, { method: 'DELETE' })
      toast({ title: 'Modèle supprimé' })
      await fetchModels(catId)
    } catch {
      toast({ variant: 'destructive', title: 'Erreur' })
    }
  }

  return (
    <Card className="bg-white border-zinc-200 mt-4">
      <CardHeader className="pb-3 flex flex-row items-center justify-between">
        <div>
          <CardTitle className="text-base font-semibold">Catégories & Modèles</CardTitle>
          <CardDescription className="text-xs">
            Gère les catégories affichées sur le site vitrine
          </CardDescription>
        </div>
        <Button
          size="sm"
          onClick={() => {
            setEditingId(null)
            setForm({ name: '', network: '', description: '', price: '3000', imagePath: '' })
            setShowForm(!showForm)
          }}
        >
          {showForm ? 'Annuler' : 'Nouvelle catégorie'}
        </Button>
      </CardHeader>
      <CardContent className="pt-0">
        {showForm && (
          <form onSubmit={handleSubmit} className="space-y-3 mb-4 p-3 rounded-lg border border-zinc-200 bg-zinc-50">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="cat-name">Nom *</Label>
                <Input id="cat-name" placeholder="Ex: Google Reviews" value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="cat-network">Réseau (optionnel)</Label>
                <Input id="cat-network" placeholder="Ex: google" value={form.network}
                  onChange={(e) => setForm({ ...form, network: e.target.value })} />
              </div>
            </div>
            <div>
              <Label htmlFor="cat-desc">Description</Label>
              <Textarea id="cat-desc" placeholder="Description du modèle" rows={2} value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="cat-price">Prix (FCFA)</Label>
                <Input id="cat-price" type="number" value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="cat-image">Chemin image (optionnel)</Label>
                <Input id="cat-image" placeholder="/model-photo-1.png" value={form.imagePath}
                  onChange={(e) => setForm({ ...form, imagePath: e.target.value })} />
              </div>
            </div>
            <Button type="submit" size="sm">{editingId ? 'Enregistrer' : 'Créer'}</Button>
          </form>
        )}

        {loading ? (
          <p className="text-sm text-zinc-400 py-4 text-center">Chargement...</p>
        ) : categories.length === 0 ? (
          <p className="text-sm text-zinc-400 py-4 text-center">
            Aucune catégorie. Clique sur "Nouvelle catégorie" pour en créer une.
          </p>
        ) : (
          <div className="flex flex-col gap-2.5">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="rounded-lg border border-zinc-200 bg-white p-3 hover:border-zinc-300 transition-colors"
              >
                <div className="flex items-start sm:items-center justify-between gap-3">
                  <button
                    className="flex-1 min-w-0 text-left flex flex-col sm:flex-row sm:items-center sm:flex-wrap gap-1.5 sm:gap-2 hover:bg-zinc-50 rounded-lg p-1 -m-1 transition-colors"
                    onClick={() => {
                      setSelectedCategory(cat)
                      fetchModels(cat.id)
                    }}
                  >
                    {/* Ligne 1 : nom (tronqué) + badge réseau */}
                    <div className="flex items-center gap-2 min-w-0 flex-1 sm:flex-none">
                      <span className="font-medium text-sm truncate">{cat.name}</span>
                      {cat.network && (
                        <Badge variant="outline" className="text-xs shrink-0">{cat.network}</Badge>
                      )}
                    </div>
                    {/* Ligne 2 (mobile) / suite (desktop) : prix + nb modèles */}
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-emerald-600 whitespace-nowrap">
                        {cat.price.toLocaleString('fr-FR')} FCFA
                      </span>
                      {catModels[cat.id] && catModels[cat.id].length > 0 && (
                        <Badge variant="outline" className="text-xs text-zinc-500 shrink-0">
                          {catModels[cat.id].length} modèle(s)
                        </Badge>
                      )}
                    </div>
                  </button>
                  <div className="flex gap-1 shrink-0">
                    <Button size="sm" variant="ghost" onClick={() => handleEdit(cat)} title="Modifier">
                      <Pencil size={14} />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => handleDelete(cat.id)} title="Supprimer"
                      className="text-red-600 hover:text-red-700 hover:bg-red-50">
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </div>
                {/* Modèles de cette catégorie (affiché si la catégorie est sélectionnée) */}
                {selectedCategoryId === cat.id && (
                  <div className="pl-4 pb-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-600">Modèles disponibles</span>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => {
                          setModelForm({ name: '', description: '', price: String(cat.price), imagePath: '', popularity: '0' })
                          setShowModelForm(true)
                          setEditingModelId(null)
                        }}
                      >
                        <Plus size={12} className="mr-1" /> Ajouter un modèle
                      </Button>
                    </div>
                    {showModelForm && selectedCategoryId === cat.id && (
                      <form onSubmit={handleModelSubmit} className="space-y-2 p-2 rounded border border-zinc-200 bg-zinc-50">
                        <Input placeholder="Nom du modèle *" value={modelForm.name}
                          onChange={(e) => setModelForm({ ...modelForm, name: e.target.value })} />
                        <Input placeholder="Description" value={modelForm.description}
                          onChange={(e) => setModelForm({ ...modelForm, description: e.target.value })} />
                        <div className="flex gap-2">
                          <Input type="number" placeholder="Prix FCFA" value={modelForm.price}
                            onChange={(e) => setModelForm({ ...modelForm, price: e.target.value })} className="w-32" />
                          <Input placeholder="/chemin-image.png" value={modelForm.imagePath}
                            onChange={(e) => setModelForm({ ...modelForm, imagePath: e.target.value })} className="flex-1" />
                        </div>
                        <div className="flex items-center gap-2">
                          <Input type="number" min="0" placeholder="Popularité" value={modelForm.popularity}
                            onChange={(e) => setModelForm({ ...modelForm, popularity: e.target.value })} className="w-32" />
                          <span className="text-[10px] text-zinc-400 leading-tight">
                            Score de popularité (0-100+). Plus élevé = en haut de la liste sur le site. ≥ 50 affiche le badge 🔥 Populaire.
                          </span>
                        </div>
                        <div className="flex gap-2">
                          <Button type="submit" size="sm">{editingModelId ? 'Enregistrer' : 'Créer'}</Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => setShowModelForm(false)}>Annuler</Button>
                        </div>
                      </form>
                    )}
                    {modelLoading ? (
                      <p className="text-xs text-zinc-400">Chargement...</p>
                    ) : (catModels[cat.id] || []).length === 0 ? (
                      <p className="text-xs text-zinc-400">Aucun modèle. Clique sur "Ajouter un modèle".</p>
                    ) : (
                      <div className="space-y-1">
                        {(catModels[cat.id] || []).map((m, idx) => (
                          <div key={m.id} className="flex items-center justify-between gap-2 p-1.5 rounded bg-white border border-zinc-100">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5">
                                {idx === 0 && (m.popularity ?? 0) > 0 && (
                                  <span className="text-[9px] px-1 py-px rounded bg-orange-100 text-orange-600 font-bold">🔥 TOP</span>
                                )}
                                <span className="text-xs font-medium">{m.name}</span>
                                {m.price !== cat.price && <span className="text-xs text-emerald-600 ml-1">{m.price.toLocaleString('fr-FR')} FCFA</span>}
                              </div>
                              {m.description && <p className="text-[10px] text-zinc-400 truncate">{m.description}</p>}
                            </div>
                            {/* Contrôle popularité rapide (±10) */}
                            <div className="flex items-center gap-0.5 shrink-0">
                              <span className="text-[10px] text-zinc-400 mr-1 tabular-nums" title="Score de popularité">
                                {(m.popularity ?? 0) >= 50 ? '🔥' : '★'} {m.popularity ?? 0}
                              </span>
                              <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={() => adjustPopularity(m, -10)} title="-10 popularité">
                                <Minus size={10} />
                              </Button>
                              <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={() => adjustPopularity(m, 10)} title="+10 popularité">
                                <Plus size={10} />
                              </Button>
                            </div>
                            <div className="flex gap-0.5">
                              <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={() => handleEditModel(m)}>
                                <Pencil size={10} />
                              </Button>
                              <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-red-600" onClick={() => handleDeleteModel(m.id, cat.id)}>
                                <Trash2 size={10} />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Section upload photos modèles */}
        <ModelPhotosSection />
      </CardContent>
    </Card>
  )
}

/* ---------------- Section Upload Photos Modèles ---------------- */

/* ---------------- Section Annonces ---------------- */

function AnnoncesSection() {
  const { toast } = useToast()
  const [annonces, setAnnonces] = useState<StickerModel[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [form, setForm] = useState({
    categoryId: '',
    name: '',
    description: '',
    price: '3000',
    imagePath: '',
    stockStatus: 'in_stock' as 'in_stock' | 'on_order',
    stockQuantity: '' as string, // vide = null (illimité)
  })

  type StickerModel = {
    id: string
    categoryId: string
    name: string
    description: string | null
    price: number
    imagePath: string | null
    stockStatus?: 'in_stock' | 'on_order' | null
    stockQuantity?: number | null
    createdAt: string
    updatedAt: string
    categoryName?: string
  }

  type Category = {
    id: string
    name: string
    network: string | null
    description: string | null
    price: number
    imagePath: string | null
  }

  // Helper local pour afficher le badge de stock
  function renderStockBadge(a: { stockStatus?: 'in_stock' | 'on_order' | null; stockQuantity?: number | null }) {
    const status = a.stockStatus ?? 'in_stock'
    if (status === 'on_order') {
      return (
        <Badge variant="outline" className="text-amber-700 border-amber-300 bg-amber-50 text-[10px]">
          🛠️ Sur commande
        </Badge>
      )
    }
    // in_stock
    if (a.stockQuantity == null) {
      return (
        <Badge variant="outline" className="text-emerald-700 border-emerald-300 bg-emerald-50 text-[10px]">
          📦 En stock (illimité)
        </Badge>
      )
    }
    if (a.stockQuantity === 0) {
      return (
        <Badge variant="outline" className="text-red-700 border-red-300 bg-red-50 text-[10px]">
          ❌ Rupture de stock
        </Badge>
      )
    }
    return (
      <Badge variant="outline" className="text-emerald-700 border-emerald-300 bg-emerald-50 text-[10px]">
        📦 En stock ({a.stockQuantity})
      </Badge>
    )
  }

  // Charger les catégories
  const fetchCategories = useCallback(async () => {
    try {
      const res = await fetch('/api/categories', { cache: 'no-store' })
      if (res.ok) {
        const data = await res.json()
        setCategories(data)
      }
    } catch {}
  }, [])

  // Charger toutes les annonces (de toutes les catégories)
  const fetchAnnonces = useCallback(async () => {
    setLoading(true)
    try {
      const cats = await fetch('/api/categories', { cache: 'no-store' }).then((r) => r.json())
      const allModels: StickerModel[] = []
      for (const cat of cats) {
        const res = await fetch(`/api/categories/${cat.id}/models`, { cache: 'no-store' })
        if (res.ok) {
          const models = await res.json()
          for (const m of models) {
            allModels.push({ ...m, categoryName: cat.name })
          }
        }
      }
      allModels.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      setAnnonces(allModels)
    } catch {}
    setLoading(false)
  }, [])

  useEffect(() => {
    fetchCategories()
    fetchAnnonces()
  }, [fetchCategories, fetchAnnonces])

  // Pré-remplir la catégorie sélectionnée quand les catégories sont chargées
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => {
    if (categories.length > 0 && !form.categoryId) {
      setForm((f) => ({ ...f, categoryId: categories[0].id }))
    }
  }, [categories])

  // Upload image (stockée en base64 dans KV comme les stickers)
  const handleImageUpload = async (file: File) => {
    setUploading(true)
    try {
      const reader = new FileReader()
      const dataUrl = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(reader.result as string)
        reader.onerror = () => reject(new Error('Lecture impossible'))
        reader.readAsDataURL(file)
      })
      // Redimensionner
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const i = new Image()
        i.onload = () => resolve(i)
        i.onerror = () => reject(new Error('Image invalide'))
        i.src = dataUrl
      })
      let w = img.naturalWidth, h = img.naturalHeight
      if (Math.max(w, h) > 800) {
        const ratio = 800 / Math.max(w, h)
        w = Math.round(w * ratio); h = Math.round(h * ratio)
      }
      const canvas = document.createElement('canvas')
      canvas.width = w; canvas.height = h
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0, w, h)
      const outType = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
      const compressed = canvas.toDataURL(outType, 0.85)
      setForm((f) => ({ ...f, imagePath: compressed }))
      toast({ title: 'Image importée' })
    } catch (e) {
      toast({ variant: 'destructive', title: 'Import impossible' })
    }
    setUploading(false)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.categoryId || !form.name.trim()) {
      toast({ variant: 'destructive', title: 'Catégorie et nom requis' })
      return
    }
    try {
      // Stock quantity : si vide → null (illimité), sinon parse en int
      const stockQty = form.stockQuantity.trim() === '' ? null : parseInt(form.stockQuantity)
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        price: parseInt(form.price) || undefined,
        imagePath: form.imagePath || null,
        stockStatus: form.stockStatus,
        stockQuantity: stockQty,
      }
      if (editingId) {
        await fetch(`/api/models/${editingId}`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
        toast({ title: 'Annonce modifiée' })
      } else {
        await fetch(`/api/categories/${form.categoryId}/models`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
        toast({ title: 'Annonce créée' })
      }
      setShowForm(false)
      setEditingId(null)
      setForm({ categoryId: categories[0]?.id || '', name: '', description: '', price: '3000', imagePath: '', stockStatus: 'in_stock', stockQuantity: '' })
      await fetchAnnonces()
    } catch {
      toast({ variant: 'destructive', title: 'Erreur' })
    }
  }

  const handleEdit = (a: StickerModel) => {
    setEditingId(a.id)
    setForm({
      categoryId: a.categoryId,
      name: a.name,
      description: a.description ?? '',
      price: String(a.price),
      imagePath: a.imagePath ?? '',
      stockStatus: (a.stockStatus ?? 'in_stock') as 'in_stock' | 'on_order',
      stockQuantity: a.stockQuantity != null ? String(a.stockQuantity) : '',
    })
    setShowForm(true)
  }

  const handleDelete = async (id: string, catId: string) => {
    if (!confirm('Supprimer cette annonce ?')) return
    try {
      await fetch(`/api/models/${id}`, { method: 'DELETE' })
      toast({ title: 'Annonce supprimée' })
      await fetchAnnonces()
    } catch {
      toast({ variant: 'destructive', title: 'Erreur' })
    }
  }

  // Trouver le nom de la catégorie pour une annonce
  const getCatName = (catId: string) => {
    const cat = categories.find((c) => c.id === catId)
    return cat?.name || 'Inconnue'
  }

  return (
    <Card className="bg-white border-zinc-200 mt-4">
      <CardHeader className="pb-3 flex flex-row items-center justify-between">
        <div>
          <CardTitle className="text-base font-semibold">Annonces</CardTitle>
          <CardDescription className="text-xs">
            Crée et gère tes annonces (cartes) par catégorie
          </CardDescription>
        </div>
        <Button
          size="sm"
          onClick={() => {
            setEditingId(null)
            setForm({ categoryId: categories[0]?.id || '', name: '', description: '', price: '3000', imagePath: '', stockStatus: 'in_stock', stockQuantity: '' })
            setShowForm(!showForm)
          }}
        >
          <Plus size={16} className="mr-1.5" />
          {showForm ? 'Annuler' : 'Nouvelle annonce'}
        </Button>
      </CardHeader>
      <CardContent className="pt-0">
        {showForm && (
          <form onSubmit={handleSubmit} className="space-y-3 mb-4 p-4 rounded-lg border border-zinc-200 bg-zinc-50">
            {/* Catégorie */}
            <div>
              <Label htmlFor="annonce-cat">Catégorie *</Label>
              <select
                id="annonce-cat"
                value={form.categoryId}
                onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                className="w-full px-3 py-2 rounded-md border border-zinc-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.price.toLocaleString('fr-FR')} FCFA)</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="annonce-name">Nom de l'annonce *</Label>
                <Input id="annonce-name" placeholder="Ex: Carte Google Classique" value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="annonce-price">Prix (FCFA)</Label>
                <Input id="annonce-price" type="number" value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })} />
              </div>
            </div>

            <div>
              <Label htmlFor="annonce-desc">Description</Label>
              <Textarea id="annonce-desc" placeholder="Description de l'annonce..." rows={2} value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>

            {/* Statut de stock */}
            <div className="grid grid-cols-2 gap-3 p-3 rounded-lg border border-zinc-200 bg-zinc-50">
              <div>
                <Label htmlFor="annonce-stock-status" className="text-xs">Statut de stock</Label>
                <select
                  id="annonce-stock-status"
                  value={form.stockStatus}
                  onChange={(e) => setForm({ ...form, stockStatus: e.target.value as 'in_stock' | 'on_order' })}
                  className="w-full px-2 py-1.5 rounded-md border border-zinc-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
                >
                  <option value="in_stock">📦 En stock (déjà fabriqué)</option>
                  <option value="on_order">🛠️ Sur commande (à fabriquer)</option>
                </select>
              </div>
              <div>
                <Label htmlFor="annonce-stock-qty" className="text-xs">
                  Quantité en stock
                  <span className="text-zinc-400 font-normal ml-1">(vide = illimité)</span>
                </Label>
                <Input
                  id="annonce-stock-qty"
                  type="number"
                  min="0"
                  placeholder="ex: 10 (vide = illimité)"
                  value={form.stockQuantity}
                  disabled={form.stockStatus === 'on_order'}
                  onChange={(e) => setForm({ ...form, stockQuantity: e.target.value })}
                  className={form.stockStatus === 'on_order' ? 'bg-zinc-100 text-zinc-400' : ''}
                />
              </div>
              <p className="col-span-2 text-[10px] text-zinc-500 leading-relaxed">
                {form.stockStatus === 'in_stock'
                  ? '📦 "En stock" : l\'annonce est déjà fabriquée, livraison immédiate après paiement. Indique la quantité disponible (vide = illimité).'
                  : '🛠️ "Sur commande" : l\'annonce est fabriquée APRÈS le paiement du client. Délai de production à prévoir. La quantité en stock n\'est pas pertinente — le champ est désactivé.'}
              </p>
            </div>

            {/* Upload image */}
            <div>
              <Label>Image de l'annonce</Label>
              <div className="flex items-center gap-3">
                <div className="w-20 h-20 rounded-lg border border-zinc-200 overflow-hidden bg-white flex items-center justify-center shrink-0">
                  {form.imagePath ? (
                    <img src={form.imagePath} alt="Aperçu" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-xs text-zinc-400">Pas d'image</span>
                  )}
                </div>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  id="annonce-image"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) handleImageUpload(f)
                    e.target.value = ''
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploading}
                  onClick={() => document.getElementById('annonce-image')?.click()}
                >
                  {uploading ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : null}
                  {form.imagePath ? 'Remplacer l\'image' : 'Importer une image'}
                </Button>
              </div>
              <p className="text-[10px] text-zinc-400 mt-1">L'image s'affiche sur le site vitrine dans la catégorie choisie.</p>
            </div>

            <Button type="submit" size="sm">{editingId ? 'Enregistrer' : 'Créer l\'annonce'}</Button>
          </form>
        )}

        {/* Liste des annonces */}
        {loading ? (
          <p className="text-sm text-zinc-400 py-4 text-center">Chargement...</p>
        ) : annonces.length === 0 ? (
          <p className="text-sm text-zinc-400 py-4 text-center">
            Aucune annonce. Clique sur "Nouvelle annonce" pour en créer une.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {annonces.map((a) => (
              <div key={a.id} className="flex items-center gap-3 p-2 rounded-lg border border-zinc-100 hover:border-zinc-300 transition-colors">
                {/* Image */}
                <div className="w-14 h-14 rounded-lg overflow-hidden bg-zinc-100 shrink-0 flex items-center justify-center">
                  {a.imagePath ? (
                    <img src={a.imagePath} alt={a.name} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-[10px] text-zinc-400">Pas d'image</span>
                  )}
                </div>
                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium truncate">{a.name}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs flex-wrap">
                    <Badge variant="outline" className="text-zinc-500">{getCatName(a.categoryId)}</Badge>
                    <span className="text-emerald-600 font-bold">{a.price.toLocaleString('fr-FR')} FCFA</span>
                    {renderStockBadge(a)}
                  </div>
                  {a.description && <p className="text-[10px] text-zinc-400 truncate">{a.description}</p>}
                </div>
                {/* Actions */}
                <div className="flex gap-1 shrink-0">
                  <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => handleEdit(a)}>
                    <Pencil size={12} />
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-red-600" onClick={() => handleDelete(a.id, a.categoryId)}>
                    <Trash2 size={12} />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function ModelPhotosSection() {
  const { toast } = useToast()
  const [photos, setPhotos] = useState<(string | null)[]>([null, null, null, null])
  const [uploading, setUploading] = useState<number | null>(null)
  // Réglages de visibilité — masquer/afficher photos sur le site public
  const [photoVisible, setPhotoVisible] = useState<Record<number, boolean>>({ 1: true, 2: true, 3: true, 4: true })
  const [heroImageVisible, setHeroImageVisible] = useState(true)

  const fetchPhotos = useCallback(async () => {
    const results = await Promise.all(
      [1, 2, 3, 4].map(async (n) => {
        try {
          const res = await fetch(`/api/models/photos/${n}`, { cache: 'no-store' })
          if (res.ok) {
            const blob = await res.blob()
            return URL.createObjectURL(blob)
          }
        } catch {}
        return null
      })
    )
    setPhotos(results)
  }, [])

  useEffect(() => {
    fetchPhotos()
  }, [fetchPhotos])

  // Charger les réglages de visibilité depuis le serveur
  const fetchSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/site-settings', { cache: 'no-store' })
      if (res.ok) {
        const s = await res.json()
        setPhotoVisible(s.photoVisible || { 1: true, 2: true, 3: true, 4: true })
        setHeroImageVisible(s.heroImageVisible ?? true)
      }
    } catch {}
  }, [])

  useEffect(() => {
    fetchSettings()
  }, [fetchSettings])

  // Toggle visibilité d'une photo vitrine (masquer/afficher sans supprimer)
  const togglePhoto = async (slot: number) => {
    const newValue = !(photoVisible[slot] ?? true)
    setPhotoVisible((prev) => ({ ...prev, [slot]: newValue }))
    try {
      await fetch('/api/site-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photoVisible: { [slot]: newValue } }),
      })
      toast({ title: newValue ? `Photo ${slot} affichée` : `Photo ${slot} masquée` })
    } catch {
      setPhotoVisible((prev) => ({ ...prev, [slot]: !newValue }))
      toast({ variant: 'destructive', title: 'Erreur', description: 'Impossible de mettre à jour' })
    }
  }

  // Toggle visibilité de l'image hero
  const toggleHero = async () => {
    const newValue = !heroImageVisible
    setHeroImageVisible(newValue)
    try {
      await fetch('/api/site-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ heroImageVisible: newValue }),
      })
      toast({ title: newValue ? 'Image hero affichée' : 'Image hero masquée' })
    } catch {
      setHeroImageVisible(!newValue)
      toast({ variant: 'destructive', title: 'Erreur', description: 'Impossible de mettre à jour' })
    }
  }

  const handleUpload = async (slot: number, file: File) => {
    setUploading(slot)
    try {
      // Redimensionner l'image
      const fileDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as string)
        reader.onerror = () => reject(new Error('Lecture impossible'))
        reader.readAsDataURL(file)
      })

      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const i = new Image()
        i.onload = () => resolve(i)
        i.onerror = () => reject(new Error('Image invalide'))
        i.src = fileDataUrl
      })

      let w = img.naturalWidth
      let h = img.naturalHeight
      const maxSize = 2048
      if (Math.max(w, h) > maxSize) {
        const ratio = maxSize / Math.max(w, h)
        w = Math.round(w * ratio)
        h = Math.round(h * ratio)
      }

      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas non supporté')
      ctx.drawImage(img, 0, 0, w, h)

      const outType = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
      const quality = outType === 'image/jpeg' ? 0.85 : undefined
      const dataUrl = canvas.toDataURL(outType, quality)

      const res = await fetch(`/api/models/photos/${slot}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: dataUrl }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Erreur')
      }
      toast({ title: `Photo ${slot} mise à jour` })
      await fetchPhotos()
    } catch (e) {
      toast({
        variant: 'destructive',
        title: 'Upload impossible',
        description: e instanceof Error ? e.message : 'Erreur',
      })
    } finally {
      setUploading(null)
    }
  }

  return (
    <div className="mt-4 pt-4 border-t border-zinc-100">
      {/* Image hero — toggle masquer/afficher sur le site */}
      <div className="flex items-center justify-between mb-3 p-3 rounded-lg bg-zinc-50 border border-zinc-200">
        <div>
          <p className="text-xs font-medium text-zinc-700">Image hero (page d&apos;accueil)</p>
          <p className="text-[10px] text-zinc-500">
            {heroImageVisible ? 'Affichée sur le site' : 'Masquée sur le site'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-medium text-zinc-500">
            {heroImageVisible ? 'Visible' : 'Masqué'}
          </span>
          <Switch checked={heroImageVisible} onCheckedChange={toggleHero} />
        </div>
      </div>

      <p className="text-xs text-zinc-500 mb-3 font-medium">Photos du site vitrine (4 emplacements) :</p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="text-center">
            <div className="relative">
              <div className={`aspect-video rounded-lg overflow-hidden border bg-zinc-100 mb-2 flex items-center justify-center ${photoVisible[n] ?? true ? 'border-zinc-200' : 'border-zinc-300 border-dashed opacity-40'}`}>
                {photos[n - 1] ? (
                  <img src={photos[n - 1]!} alt={`Photo ${n}`} className="w-full h-full object-cover" />
                ) : (
                  <span className="text-xs text-zinc-400">Photo {n}</span>
                )}
              </div>
              {photos[n - 1] && !(photoVisible[n] ?? true) && (
                <span className="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-zinc-900 text-white text-[9px] font-bold">MASQUÉ</span>
              )}
            </div>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              id={`photo-upload-${n}`}
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) handleUpload(n, f)
                e.target.value = ''
              }}
            />
            <Button
              size="sm"
              variant="outline"
              className="w-full text-xs mb-1"
              disabled={uploading === n}
              onClick={() => document.getElementById(`photo-upload-${n}`)?.click()}
            >
              {uploading === n ? (
                <Loader2 size={12} className="mr-1 animate-spin" />
              ) : null}
              {photos[n - 1] ? 'Remplacer' : 'Upload'}
            </Button>
            {photos[n - 1] && (
              <div className="flex items-center justify-center gap-1.5">
                <span className="text-[10px] text-zinc-500">
                  {photoVisible[n] ?? true ? 'Visible' : 'Masqué'}
                </span>
                <Switch
                  checked={photoVisible[n] ?? true}
                  onCheckedChange={() => togglePhoto(n)}
                />
              </div>
            )}
          </div>
        ))}
      </div>
      <p className="text-[10px] text-zinc-400 text-center mt-2">
        Active/désactive chaque photo sur le site sans la supprimer
      </p>
    </div>
  )
}

function StatCard({
  label,
  value,
  icon,
  tone = 'default',
}: {
  label: string
  value: number
  icon: React.ReactNode
  tone?: 'default' | 'green' | 'amber' | 'blue'
}) {
  const toneClass = {
    default: 'bg-zinc-100 text-zinc-600',
    green: 'bg-emerald-100 text-emerald-700',
    amber: 'bg-amber-100 text-amber-700',
    blue: 'bg-sky-100 text-sky-700',
  }[tone]

  return (
    <Card className="bg-white border-zinc-200">
      <CardContent className="p-4 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs text-zinc-500">{label}</p>
          <p className="text-2xl font-bold text-zinc-900 leading-tight">
            {value}
          </p>
        </div>
        <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${toneClass}`}>
          {icon}
        </div>
      </CardContent>
    </Card>
  )
}

function FilterButton({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
        active
          ? 'bg-zinc-900 text-white'
          : 'text-zinc-600 hover:bg-zinc-100'
      }`}
    >
      {children}
    </button>
  )
}

function StickerRow({
  sticker,
  onEdit,
  onDelete,
  onQr,
  onCopyUrl,
  onOpenTarget,
  onDuplicate,
  publicUrl,
  category,
}: {
  sticker: Sticker
  onEdit: () => void
  onDelete: () => void
  onQr: () => void
  onCopyUrl: () => void
  onOpenTarget: () => void
  onDuplicate: () => void
  publicUrl: string
  category: string
}) {
  const [showUrl, setShowUrl] = useState(false)

  // Un seul point coloré pour le statut — remplace les anciens badges
  // "Inactif" / "Configuré" / "Vierge" qui surchargeaient la ligne.
  // Pour les templates, le statut est "Template" (orange) car il ne redirige
  // jamais — chaque scan crée un nouveau sticker.
  const statusDot = sticker.isTemplate
    ? { color: 'bg-orange-500', label: 'Template' }
    : !sticker.active
      ? { color: 'bg-zinc-400', label: 'Inactif' }
      : sticker.targetUrl
        ? { color: 'bg-emerald-500', label: 'Configuré' }
        : { color: 'bg-amber-500', label: 'Vierge' }

  // Couleur du badge catégorie — on garde les teintes existantes mais
  // en plus discret (border + bg plus clairs) pour un rendu moins "AI".
  const catColors: Record<string, string> = {
    'Instagram': 'text-pink-600',
    'TikTok': 'text-red-600',
    'Google Reviews': 'text-blue-600',
    'WhatsApp': 'text-green-600',
    'YouTube': 'text-red-600',
    'Facebook': 'text-blue-600',
    'Snapchat': 'text-yellow-600',
    'Personnalisé': 'text-purple-600',
    'Autre': 'text-zinc-500',
  }
  const catColor = catColors[category] || catColors['Autre']

  return (
    <div className="p-4 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 hover:border-zinc-300 transition-colors">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        {/* Aperçu QR stylisé (mini) */}
        <div className="shrink-0 w-12 h-12 rounded-lg overflow-hidden border border-zinc-200 bg-white flex items-center justify-center">
          <BrandedQR
            data={publicUrl}
            network={(() => {
              const net = getEffectiveNetwork(sticker.targetUrl, sticker.customNetwork ?? null)
              return net
            })()}
            size={48}
            logoUrl={(() => {
              const net = getEffectiveNetwork(sticker.targetUrl, sticker.customNetwork ?? null)
              if (!net) return undefined
              return NETWORK_LOGO_PATHS[net]
            })()}
          />
        </div>

        {/* Identité — layout plus propre : slug + label sur ligne 1,
            catégorie en sous-titre sur ligne 2, sans empilement de badges. */}
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-2 min-w-0">
            <code className="text-sm font-mono font-semibold text-zinc-900 truncate min-w-0">
              {sticker.slug}
            </code>
            {sticker.label && (
              <span className="text-sm text-zinc-500 truncate min-w-0">
                · {sticker.label}
              </span>
            )}
            {/* Point statut + label discret à droite */}
            <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-zinc-500 shrink-0">
              <span className={`w-1.5 h-1.5 rounded-full ${statusDot.color}`} />
              {statusDot.label}
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs text-zinc-500 mt-0.5">
            <span className={catColor}>{category}</span>
            <span>·</span>
            <span>{sticker.scanCount} scan{sticker.scanCount > 1 ? 's' : ''}</span>
            {sticker.createdFromTemplate && (
              <>
                <span>·</span>
                <span className="text-orange-500/80">auto</span>
              </>
            )}
            <span>·</span>
            <button
              onClick={() => setShowUrl((v) => !v)}
              className="inline-flex items-center gap-1 hover:text-zinc-900 transition-colors"
            >
              {showUrl ? <EyeOff size={11} /> : <Eye size={11} />}
              {showUrl ? 'Masquer l\'URL' : 'Voir l\'URL'}
            </button>
          </div>
          {showUrl && (
            <code className="block text-xs font-mono text-zinc-600 mt-1.5 break-all bg-zinc-50 px-2 py-1 rounded border border-zinc-100">
              {publicUrl}
            </code>
          )}
          {sticker.targetUrl && (
            <div className="mt-1 flex items-center gap-1.5 text-xs">
              <span className="text-zinc-400">→</span>
              <a
                href={sticker.targetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sky-600 hover:underline truncate max-w-full"
              >
                {sticker.targetUrl}
              </a>
            </div>
          )}
        </div>

        {/* Actions — wrap sur petit écran pour éviter chevauchement horizontal */}
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0 flex-wrap justify-start sm:justify-end">
          {sticker.targetUrl && (
            <Button
              size="sm"
              variant="ghost"
              onClick={onOpenTarget}
              title="Ouvrir l'URL cible"
            >
              <ExternalLink size={14} />
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={onQr}
            title="Voir le QR code"
          >
            <QrCode size={14} />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={onCopyUrl}
            title="Copier l'URL publique"
          >
            <Copy size={14} />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={onDuplicate}
            title="Dupliquer (modèle → nouveau sticker)"
          >
            <CopyPlus size={14} />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={onEdit}
            title="Modifier"
          >
            <Pencil size={14} />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={onDelete}
            title="Supprimer"
            className="text-red-600 hover:text-red-700 hover:bg-red-50"
          >
            <Trash2 size={14} />
          </Button>
        </div>
      </div>
    </div>
  )
}

// Petit composant icône Download locale (Lucide a déjà Download, mais pour éviter de l'importer en haut)
function Download({ size = 16, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  )
}

/* ---------------- Modal création en masse ---------------- */
/* Permet à l'admin de créer N stickers vierges (chacun avec son propre slug
 * unique) en une seule action, puis d'imprimer tous les QR codes sur une
 * page A4 (6 QR codes par page). Chaque sticker est indépendant : le
 * premier scan ouvre /configure, les suivants redirigent vers l'URL.
 */
function BulkCreateDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  onCreated: (slugs: string[]) => void
}) {
  const { toast } = useToast()
  const [labelPrefix, setLabelPrefix] = useState('')
  const [qty, setQty] = useState('10')
  // Réseau par défaut : Instagram (rose/dégradé). 'auto' ne marche pas pour
  // des stickers vierges car il n'y a pas d'URL à analyser → QR noir.
  const [customNetwork, setCustomNetwork] = useState<'google' | 'tiktok' | 'instagram' | 'whatsapp' | 'youtube' | 'facebook' | 'snapchat' | 'none'>('instagram')
  const [creating, setCreating] = useState(false)

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    const count = parseInt(qty, 10)
    if (!Number.isFinite(count) || count < 1 || count > 500) {
      toast({ variant: 'destructive', title: 'Quantité invalide', description: 'Entre 1 et 500.' })
      return
    }
    if (!labelPrefix.trim()) {
      toast({ variant: 'destructive', title: 'Label requis', description: 'Donne un préfixe pour identifier ce batch.' })
      return
    }
    setCreating(true)
    try {
      const res = await fetch('/api/stickers/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          labelPrefix: labelPrefix.trim(),
          qty: count,
          // Toujours envoyer un réseau spécifique (auto ne marche pas pour
          // des stickers vierges → QR noir à l'impression).
          customNetwork: customNetwork === 'none' ? null : customNetwork,
          active: true,
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Échec de la création')
      }
      const data = await res.json()
      const slugs = (data.created || []).map((s: { slug: string }) => s.slug)
      toast({
        title: `${slugs.length} stickers créés`,
        description: 'Redirection vers la page d\'impression...',
      })
      onOpenChange(false)
      // Reset pour la prochaine fois
      setLabelPrefix('')
      setQty('10')
      setCustomNetwork('instagram')
      onCreated(slugs)
    } catch (e) {
      toast({ variant: 'destructive', title: 'Erreur', description: (e as Error).message })
    } finally {
      setCreating(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Création en masse</DialogTitle>
          <DialogDescription>
            Crée N stickers vierges d&apos;un coup, chacun avec son propre QR code unique. Idéal pour un salon, un événement, une vente — chaque client configure SON URL indépendamment.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleCreate} className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="bulk-label">Label du batch *</Label>
            <Input
              id="bulk-label"
              placeholder="Ex : Stand Salon B26"
              value={labelPrefix}
              onChange={(e) => setLabelPrefix(e.target.value)}
              autoFocus
            />
            <p className="text-xs text-zinc-500">
              Chaque sticker aura comme label &quot;{labelPrefix || 'Stand'}&quot; #1, #2, #3...
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="bulk-qty">Quantité (1-500)</Label>
              <Input
                id="bulk-qty"
                type="number"
                min={1}
                max={500}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bulk-network">Couleur du QR *</Label>
              <select
                id="bulk-network"
                value={customNetwork}
                onChange={(e) => setCustomNetwork(e.target.value as typeof customNetwork)}
                className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-sm"
              >
                <option value="instagram">Instagram (rose/dégradé)</option>
                <option value="tiktok">TikTok (cyan/magenta)</option>
                <option value="google">Google Reviews (bleu/rouge)</option>
                <option value="whatsapp">WhatsApp (vert)</option>
                <option value="youtube">YouTube (rouge)</option>
                <option value="facebook">Facebook (bleu)</option>
                <option value="snapchat">Snapchat (jaune)</option>
                <option value="none">Noir simple</option>
              </select>
              <p className="text-[11px] text-zinc-500">
                Détermine les couleurs du QR code à l&apos;impression.
              </p>
            </div>
          </div>

          <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900">
            <strong>Comment ça marche :</strong> après création, tu seras redirigé vers une page d&apos;impression avec tous les QR codes en grille (6 par page A4). Imprime-les, distribue-les — chaque client scanne le sien, configure son URL, et les scans suivants redirigeront vers cette URL.
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={creating}>
              Annuler
            </Button>
            <Button type="submit" disabled={creating || !labelPrefix.trim()}>
              {creating ? (
                <>
                  <Loader2 size={14} className="mr-1.5 animate-spin" />
                  Création...
                </>
              ) : (
                <>
                  <Layers size={14} className="mr-1.5" />
                  Créer et imprimer
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
