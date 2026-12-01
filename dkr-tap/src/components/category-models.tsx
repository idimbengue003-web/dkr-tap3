'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { Minus, Plus, ShoppingBag, ShoppingCart, Check, ArrowLeft } from 'lucide-react'
import { addToCart } from '@/components/cart-drawer'
import { ScrollReveal } from '@/components/scroll-reveal'
import type { Category, StickerModel } from '@/lib/db'

// Badge de stock affiché sur chaque carte modèle
function StockBadge({ model }: { model: StickerModel }) {
  const status = model.stockStatus ?? 'in_stock'
  if (status === 'on_order') {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[10px] font-semibold">
        🛠️ Sur commande
      </span>
    )
  }
  if (model.stockQuantity == null) {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-semibold">
        📦 En stock
      </span>
    )
  }
  if (model.stockQuantity === 0) {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-red-500/15 text-red-400 border border-red-500/30 text-[10px] font-semibold">
        ❌ Rupture
      </span>
    )
  }
  if (model.stockQuantity <= 5) {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-orange-500/15 text-orange-400 border border-orange-500/30 text-[10px] font-semibold">
        ⚠️ Plus que {model.stockQuantity}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-semibold">
      📦 En stock ({model.stockQuantity})
    </span>
  )
}

const WAVE_BASE_URL = process.env.NEXT_PUBLIC_WAVE_PAYMENT_URL || '#'

function buildWaveUrl(amount: number): string {
  if (WAVE_BASE_URL === '#') return '#'
  const base = WAVE_BASE_URL.replace(/\/$/, '')
  return `${base}?amount=${amount}`
}

function getUnitPrice(basePrice: number, qty: number): number {
  if (qty >= 20) return Math.round(basePrice * 0.5)
  if (qty >= 10) return Math.round(basePrice * 0.83)
  return basePrice
}

// Seuil d'affichage du badge "Populaire" (modifiable côté admin via le
// score de popularité de chaque modèle). >= POPULAR_THRESHOLD = badge feu.
const POPULAR_THRESHOLD = 50

// Badge "🔥 Populaire" affiché sur les modèles à forte popularité
function PopularBadge({ popularity }: { popularity: number }) {
  if (popularity < POPULAR_THRESHOLD) return null
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-orange-500/15 text-orange-400 border border-orange-500/30 text-[10px] font-bold">
      🔥 Populaire
    </span>
  )
}

type Props = {
  category: Category
  models: StickerModel[]
}

export function CategoryModels({ category, models }: Props) {
  const router = useRouter()
  const [orderModal, setOrderModal] = useState<{ name: string; price: number; image: string | null } | null>(null)
  const [qty, setQty] = useState(1)
  const [addedModelId, setAddedModelId] = useState<string | null>(null)

  const openOrderModal = (name: string, price: number, image: string | null) => {
    setOrderModal({ name, price, image })
    setQty(1)
  }

  const unitPrice = orderModal ? getUnitPrice(orderModal.price, qty) : 0
  const totalPrice = unitPrice * qty

  return (
    <>
      {/* Grille des modèles — cartes individuelles */}
      {models.length === 0 ? (
        <ScrollReveal className="text-center py-16">
          <div className="text-5xl mb-4">📦</div>
          <p className="text-zinc-400 mb-2 text-lg">Aucun modèle disponible pour l&apos;instant.</p>
          <p className="text-zinc-500 text-sm mb-6">
            Vous pouvez commander cette catégorie directement — nous personnaliserons votre sticker.
          </p>
          <button
            onClick={() => openOrderModal(category.name, category.price, category.imagePath)}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-500 text-black font-semibold text-sm hover:bg-emerald-400 hover:scale-[1.03] active:scale-[0.98] transition-all duration-300"
          >
            <ShoppingBag size={16} /> Commander cette catégorie
          </button>
        </ScrollReveal>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
          {models.map((m, i) => {
            const isAdded = addedModelId === m.id
            return (
              <ScrollReveal
                key={m.id}
                delay={i * 80}
                className="group rounded-2xl border border-zinc-800 overflow-hidden hover:border-emerald-500/50 hover:shadow-xl hover:shadow-emerald-500/5 transition-all duration-300 ease-out bg-zinc-900/50 hover:-translate-y-1"
              >
                {m.imagePath ? (
                  <div className="aspect-square bg-zinc-800 overflow-hidden">
                    <img
                      src={m.imagePath}
                      alt={m.name}
                      className="w-full h-full object-contain transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>
                ) : (
                  <div className="aspect-square bg-zinc-800 flex items-center justify-center">
                    <span className="text-4xl opacity-30">📦</span>
                  </div>
                )}
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <h4 className="font-semibold text-sm truncate text-white">{m.name}</h4>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <PopularBadge popularity={m.popularity ?? 0} />
                      <StockBadge model={m} />
                    </div>
                  </div>
                  {m.description && (
                    <p className="text-xs text-zinc-400 mb-3 line-clamp-2 leading-relaxed">{m.description}</p>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-emerald-400 font-bold">
                      {m.price.toLocaleString('fr-FR')}
                      <span className="text-xs text-zinc-500 font-normal ml-1">FCFA</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => {
                          addToCart({
                            key: `mod:${m.id}`,
                            name: m.name,
                            parentName: category.name,
                            price: m.price,
                            imagePath: m.imagePath,
                          })
                          setAddedModelId(m.id)
                          setTimeout(() => setAddedModelId((cur) => (cur === m.id ? null : cur)), 1500)
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all duration-300 ${
                          isAdded
                            ? 'bg-emerald-500 text-black'
                            : 'bg-zinc-800 text-emerald-400 hover:bg-zinc-700 hover:scale-105'
                        }`}
                        aria-label="Ajouter au panier"
                      >
                        {isAdded ? <><Check size={12} /> Ajouté</> : <><ShoppingCart size={12} /> Panier</>}
                      </button>
                      <button
                        onClick={() => openOrderModal(m.name, m.price, m.imagePath)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500 text-black text-xs font-semibold hover:bg-emerald-400 hover:scale-105 active:scale-95 transition-all duration-300"
                      >
                        Commander
                      </button>
                    </div>
                  </div>
                </div>
              </ScrollReveal>
            )
          })}
        </div>
      )}

      {/* Bouton retour simple (history back → restaure la position de scroll) */}
      <ScrollReveal variant="fade" className="mt-12 text-center">
        <button
          onClick={() => {
            if (typeof window !== 'undefined' && window.history.length > 1) {
              router.back()
            } else {
              router.push('/#modeles')
            }
          }}
          className="inline-flex items-center gap-2 text-zinc-400 hover:text-emerald-400 transition-colors text-sm font-medium"
        >
          <ArrowLeft size={16} />
          Retour aux catégories
        </button>
      </ScrollReveal>

      {/* Modal commande → quantité + prix dégressif + Wave */}
      <AnimatePresence>
        {orderModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setOrderModal(null)}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-zinc-900 rounded-2xl border border-zinc-800 max-w-md w-full overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="bg-zinc-800 p-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  {orderModal.image && <img src={orderModal.image} alt="" width={40} height={40} className="rounded-lg" />}
                  <h3 className="font-bold">{orderModal.name}</h3>
                </div>
                <button onClick={() => setOrderModal(null)} className="text-zinc-400 hover:text-white transition-colors">
                  ✕
                </button>
              </div>

              {/* Body */}
              <div className="p-6 space-y-6">
                {/* Quantité */}
                <div>
                  <label className="text-sm text-zinc-400 mb-3 block">Quantité</label>
                  <div className="flex items-center gap-4">
                    <button
                      onClick={() => setQty(Math.max(1, qty - 1))}
                      className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center hover:bg-zinc-700 transition-colors"
                    >
                      <Minus size={18} />
                    </button>
                    <span className="text-2xl font-bold w-12 text-center">{qty}</span>
                    <button
                      onClick={() => setQty(Math.min(100, qty + 1))}
                      className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center hover:bg-zinc-700 transition-colors"
                    >
                      <Plus size={18} />
                    </button>
                  </div>
                </div>

                {/* Prix dégressif */}
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-zinc-400">Prix unitaire</span>
                    <span className="text-white font-semibold">{unitPrice.toLocaleString('fr-FR')} FCFA</span>
                  </div>
                  {qty >= 10 && (
                    <div className="flex justify-between text-xs text-emerald-400">
                      <span>🎁 Remise volume appliquée</span>
                      <span>-{Math.round((1 - unitPrice / orderModal.price) * 100)}%</span>
                    </div>
                  )}
                  <div className="flex justify-between text-lg border-t border-zinc-800 pt-3">
                    <span className="text-white font-bold">Total</span>
                    <span className="text-emerald-400 font-bold text-xl">{totalPrice.toLocaleString('fr-FR')} FCFA</span>
                  </div>
                </div>

                {/* Tableau des paliers */}
                <div className="text-xs text-zinc-500 space-y-1">
                  <p className="font-semibold text-zinc-400 mb-1">Tarifs dégressifs :</p>
                  <div className="flex justify-between"><span>1 à 9 cartes</span><span>{orderModal.price.toLocaleString('fr-FR')} FCFA/carte</span></div>
                  <div className="flex justify-between"><span>10 à 19 cartes</span><span>{Math.round(orderModal.price * 0.83).toLocaleString('fr-FR')} FCFA/carte</span></div>
                  <div className="flex justify-between"><span>20 cartes et +</span><span>{Math.round(orderModal.price * 0.5).toLocaleString('fr-FR')} FCFA/carte</span></div>
                </div>

                {/* Bouton Wave — montant exact dynamique */}
                <a
                  href={buildWaveUrl(totalPrice)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-500 text-black font-bold text-lg hover:bg-emerald-400 hover:scale-[1.02] active:scale-[0.98] transition-all duration-300"
                >
                  <ShoppingBag size={20} />
                  Payer {totalPrice.toLocaleString('fr-FR')} FCFA avec Wave
                </a>

                <p className="text-xs text-zinc-500 text-center">
                  Après le paiement, appelez le {process.env.NEXT_PUBLIC_BRAND_PHONE} pour confirmer votre commande.
                </p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
