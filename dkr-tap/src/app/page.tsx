import Link from 'next/link'
import { ScrollSequence } from '@/components/scroll-sequence'
import { ImageWithFallback } from '@/components/image-with-fallback'
import { CategoryShop } from '@/components/category-shop'
import { Navbar } from '@/components/navbar'
import { ScrollReveal } from '@/components/scroll-reveal'
import { TopScannedStickers, type TopSticker } from '@/components/top-scanned'
import { getEffectiveNetwork } from '@/lib/sticker-template'
import { db, type Category } from '@/lib/db'

const BRAND_NAME = process.env.NEXT_PUBLIC_BRAND_NAME || 'DKR TAP'
const BRAND_LOGO_URL = "/dkrtap-logo.png"
const BRAND_PHONE = process.env.NEXT_PUBLIC_BRAND_PHONE || '78 927 12 96'
// Lien de paiement Wave — l'utilisateur le fournira plus tard
// Format: https://pay.wave.com/... ou un lien personnalisé
const WAVE_URL = process.env.NEXT_PUBLIC_WAVE_PAYMENT_URL || '#commander'

// Modèles de stickers disponibles avec prix en FCFA
const MODELES = [
  {
    name: 'Google Reviews',
    icon: '/network-google.svg',
    color: '#4285F4',
    price: '3 000',
    desc: 'Boostez vos avis Google. Vos clients scannent et laissent une note 5 étoiles en 1 clic.',
    features: ['Page d\'attente aux couleurs Google', 'Redirection vers Google Maps', 'Texte personnalisable'],
  },
  {
    name: 'TikTok',
    icon: '/network-tiktok.svg',
    color: '#25F4EE',
    price: '3 000',
    desc: 'Gagnez des abonnés TikTok. Le QR redirige directement vers votre profil ou une vidéo.',
    features: ['Page d\'attente aux couleurs TikTok', 'Redirection vers votre profil TikTok', 'Texte "Abonne-toi" intégré'],
  },
  {
    name: 'Instagram',
    icon: '/network-instagram.svg',
    color: '#d6299f',
    price: '3 000',
    desc: 'Augmentez vos followers Instagram. Le QR mène vers votre compte ou un post spécifique.',
    features: ['Dégradé Instagram sur la page d\'attente', 'Redirection vers votre profil IG', 'Design aux couleurs IG'],
  },
  {
    name: 'WhatsApp',
    icon: '/network-whatsapp.svg',
    color: '#25D366',
    price: '2 500',
    desc: 'Vos clients vous contactent directement sur WhatsApp Business en scannant le sticker.',
    features: ['Chat direct WhatsApp', 'Numéro pré-rempli', 'Message d\'accueil automatique'],
  },
  {
    name: 'YouTube',
    icon: '/network-youtube.svg',
    color: '#FF0000',
    price: '3 500',
    desc: 'Augmentez vos abonnés YouTube. Redirige vers votre chaîne ou une vidéo spécifique.',
    features: ['Redirection vers votre chaîne', 'Lien vers une vidéo spécifique', 'Page d\'attente YouTube'],
  },
  {
    name: 'Facebook',
    icon: '/network-facebook.svg',
    color: '#1877F2',
    price: '2 500',
    desc: 'Gagnez des fans Facebook et des recommandations sur votre page professionnelle.',
    features: ['Redirection vers votre page FB', 'Bouton "Recommander"', 'Page d\'attente FB'],
  },
  {
    name: 'Personnalisé',
    icon: '/dkrtap-logo.png',
    color: '#10b981',
    price: '5 000',
    desc: 'Votre propre design, votre propre URL. Importez votre image et placez le QR où vous voulez.',
    features: ['Image 100% personnalisée', 'QR redimensionnable et déplaçable', 'Texte sur l\'image', 'Duplication illimitée'],
  },
  {
    name: 'Snapchat',
    icon: '/network-snapchat.svg',
    color: '#FFFC00',
    price: '2 500',
    desc: 'Ajoutez vos clients sur Snapchat et partagez vos stories.',
    features: ['Redirection vers votre Snap', 'Code Snap intégré', 'Page d\'attente Snapchat'],
  },
]

// Tarifs par quantité (FCFA) — prix dégressifs
const TARIFS = [
  { qty: '1 à 9 cartes', price: '3 000', unit: 'FCFA / carte', desc: 'Prix unitaire standard' },
  { qty: '10 à 19 cartes', price: '2 500', unit: 'FCFA / carte', desc: 'Remise volume', highlight: true },
  { qty: '20 cartes et +', price: '1 500', unit: 'FCFA / carte', desc: 'Meilleur tarif' },
]

// Récupère les catégories côté serveur
async function getCategories(): Promise<Category[]> {
  try { return await db.listCategories() } catch { return [] }
}

export default async function LandingPage() {
  const categories = await getCategories()
  // Réglages de visibilité des photos (depuis l'admin) + photos vitrine (slots 1-4)
  // + Top 3 des cartes les plus scannées (stats réelles de scan QR)
  const [siteSettings, modelPhotos, topStickersRaw] = await Promise.all([
    db.getSiteSettings().catch(() => ({ photoVisible: { 1: true, 2: true, 3: true, 4: true }, heroImageVisible: true })),
    db.getAllModelPhotos().catch(() => [null, null, null, null] as (string | null)[]),
    db.getTopScannedStickers(3).catch(() => []),
  ])
  // Photos visibles = uploadées ET non masquées par l'admin
  const visiblePhotos = modelPhotos
    .map((photo, i) => (photo && siteSettings.photoVisible[i + 1] ? i + 1 : null))
    .filter((n): n is number => n !== null)
  // Top 3 → on ne garde que les infos publiques (label, scanCount, réseau)
  // Jamais de targetUrl côté client (confidentialité des clients)
  const topStickers: TopSticker[] = topStickersRaw.map((s) => ({
    slug: s.slug,
    label: s.label,
    scanCount: s.scanCount,
    network: getEffectiveNetwork(s.targetUrl, s.customNetwork ?? null),
  }))
  return (
    <div className="min-h-screen flex flex-col bg-zinc-950 text-white">
      {/* ===== NAVBAR (avec menu hamburger + panier revendeur) ===== */}
      <Navbar
        brandName={BRAND_NAME}
        brandLogo={BRAND_LOGO_URL}
        brandPhone={BRAND_PHONE}
        categories={categories}
      />

      {/* ===== HERO ===== */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-emerald-900/20 via-zinc-950 to-zinc-950" />
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[600px] bg-emerald-500/10 rounded-full blur-[120px]" />

        <div className="relative max-w-4xl mx-auto px-4 sm:px-6 py-12 sm:py-32 text-center">
          <div className="hero-enter inline-flex items-center gap-2 px-3 py-1 sm:px-4 sm:py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs sm:text-sm font-medium mb-6 sm:mb-8">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            Disponible maintenant au Sénégal
          </div>

          <h1 className="hero-enter stagger-1 text-3xl sm:text-6xl font-bold tracking-tight mb-4 sm:mb-6 leading-tight">
            DKR TAP. <span className="text-emerald-400">Grow your business.</span>
          </h1>

          {/* Tagline : 3 colonnes, chaque phrase avec un visuel dessous */}
          <div className="hero-enter stagger-2 flex flex-wrap items-start justify-center gap-x-6 sm:gap-x-12 gap-y-3 mb-6 sm:mb-8">
            <div className="flex flex-col items-center gap-1">
              <span className="text-zinc-300 text-base sm:text-2xl font-normal">Un scan.</span>
              <span className="text-2xl sm:text-3xl" role="img" aria-label="scan">📱</span>
            </div>
            <div className="flex flex-col items-center gap-1">
              <span className="text-zinc-300 text-base sm:text-2xl font-normal">Un abonné.</span>
              <span className="text-2xl sm:text-3xl" role="img" aria-label="abonné">🧑</span>
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <span className="text-zinc-300 text-base sm:text-2xl font-normal">Un avis cinq étoiles.</span>
              <div className="flex gap-0.5" aria-label="5 étoiles">
                {[0, 1, 2, 3, 4].map((i) => (
                  <svg key={i} width="18" height="18" viewBox="0 0 24 24" fill="#f97316" className="sm:w-5 sm:h-5">
                    <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                  </svg>
                ))}
              </div>
            </div>
          </div>

          <p className="hero-enter stagger-3 text-base sm:text-xl text-zinc-400 max-w-2xl mx-auto mb-8 sm:mb-10 leading-relaxed">
            Vos cartes QR DKR TAP redirigent vos clients directement vers vos réseaux sociaux.
            TikTok, Instagram, Google, WhatsApp — choisissez votre réseau, on s'occupe du reste.
            Vos clients scannent, votre audience grandit.
          </p>

          <div className="hero-enter stagger-4 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 w-full sm:w-auto">
            <a
              href="/recharger"
              className="inline-flex items-center gap-2 px-5 py-3 sm:px-6 rounded-xl bg-emerald-500 text-black font-semibold hover:bg-emerald-400 hover:scale-[1.03] active:scale-[0.98] transition-all duration-300 shadow-lg shadow-emerald-500/20 w-full sm:w-auto justify-center text-sm sm:text-base"
            >
              Recharger mon solde
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14"/><path d="M12 5l7 7-7 7"/>
              </svg>
            </a>
            <a
              href="/#modeles"
              className="inline-flex items-center gap-2 px-5 py-3 sm:px-6 rounded-xl bg-zinc-800 text-white font-semibold hover:bg-zinc-700 hover:scale-[1.03] active:scale-[0.98] transition-all duration-300 w-full sm:w-auto justify-center text-sm sm:text-base"
            >
              Voir les modèles
            </a>
          </div>

          {/* Image hero illustrative — masquable depuis l'admin */}
          {siteSettings.heroImageVisible && (
            <div className="hero-enter stagger-5 mt-8 sm:mt-12 max-w-2xl mx-auto rounded-2xl overflow-hidden border border-zinc-800 shadow-2xl shadow-emerald-500/10">
              <img
                src="/hero-scan.png"
                alt="Smartphone scannant un sticker QR code DKR TAP"
                className="w-full h-auto"
                width={1024}
                height={1024}
              />
            </div>
          )}

          <div className="hero-enter stagger-6 grid grid-cols-3 gap-4 sm:gap-8 mt-10 sm:mt-16 max-w-2xl mx-auto">
            <div>
              <p className="text-3xl font-bold text-emerald-400">8+</p>
              <p className="text-sm text-zinc-500">Réseaux disponibles</p>
            </div>
            <div>
              <p className="text-3xl font-bold text-emerald-400">24/7</p>
              <p className="text-sm text-zinc-500">Disponible tout le temps</p>
            </div>
            <div>
              <p className="text-3xl font-bold text-emerald-400">∞</p>
              <p className="text-sm text-zinc-500">Liens modifiables à volonté</p>
            </div>
          </div>
        </div>
      </section>

      {/* ===== PREUVES SOCIALES ===== */}
      <section className="py-12 px-4 sm:py-20 sm:px-6 bg-zinc-900/50">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-12">
            <p className="text-emerald-400 text-sm font-bold uppercase tracking-wider mb-2">Ils nous font confiance</p>
            <h2 className="text-2xl sm:text-4xl font-bold mb-2">
              Déjà adopté par des commerçants dakarois
            </h2>
            <p className="text-zinc-400 max-w-2xl mx-auto">
              Salons de coiffure, boutiques de prêt-à-porter, restaurants, cafés, marchands ambulants... ils ont choisi DKR TAP pour grossir leur audience.
            </p>
          </div>

          {/* Stats globales */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-12">
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 text-center">
              <p className="text-3xl font-bold text-emerald-400">200+</p>
              <p className="text-xs text-zinc-500 mt-1">Cartes vendues</p>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-center">
              <p className="text-3xl font-bold text-white">25+</p>
              <p className="text-xs text-zinc-500 mt-1">Commerçants clients</p>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-center">
              <p className="text-3xl font-bold text-white">5 000+</p>
              <p className="text-xs text-zinc-500 mt-1">Scans générés</p>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-center">
              <p className="text-3xl font-bold text-white">4.8/5</p>
              <p className="text-xs text-zinc-500 mt-1">Satisfaction client</p>
            </div>
          </div>

          {/* Témoignages */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                quote: "Depuis que j'ai mis la carte DKR TAP sur ma boutique, j'ai gagné 150 abonnés Instagram en 2 semaines. Mes clients scannent directement en payant.",
                author: 'Aïssatou D.',
                role: 'Boutique Sacré-Cœur, Médina',
                avatar: 'AD',
                color: 'bg-pink-500',
              },
              {
                quote: "Mes avis Google sont passés de 12 à 47 en 1 mois grâce à la carte DKR TAP. Le QR mène direct sur ma page Google Maps, trop facile pour les clients.",
                author: 'Mamadou S.',
                role: 'Restaurant Le Baobab, Plateau',
                avatar: 'MS',
                color: 'bg-blue-500',
              },
              {
                quote: "En tant que coiffeur, mon TikTok était vide. Avec la carte posée sur le miroir, +300 abonnés en 3 semaines. Le QR marche même quand je dors !",
                author: 'Fatou N.',
                role: 'Salon Élégance, Pikine',
                avatar: 'FN',
                color: 'bg-emerald-500',
              },
            ].map((t, i) => (
              <div key={i} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6">
                <div className="flex items-center gap-3 mb-3">
                  <div className={`w-10 h-10 rounded-full ${t.color} text-white font-bold flex items-center justify-center text-sm`}>
                    {t.avatar}
                  </div>
                  <div>
                    <p className="font-semibold text-sm">{t.author}</p>
                    <p className="text-xs text-zinc-500">{t.role}</p>
                  </div>
                </div>
                <div className="flex gap-0.5 mb-2">
                  {[1,2,3,4,5].map((s) => (
                    <span key={s} className="text-emerald-400 text-xs">★</span>
                  ))}
                </div>
                <p className="text-sm text-zinc-300 leading-relaxed italic">
                  « {t.quote} »
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===== SCROLL VIDÉO — 3 frames en séquence ===== */}
      <ScrollSequence />

      {/* ===== TOP 3 CARTES LES PLUS SCANNÉES (preuve sociale) ===== */}
      <TopScannedStickers stickers={topStickers} />

      {/* ===== MODÈLES ===== */}
      <section id="modeles" className="py-12 px-4 sm:py-20 sm:px-6 bg-zinc-900/50">
        <div className="max-w-6xl mx-auto">
          <ScrollReveal variant="fade">
          <h2 className="text-2xl sm:text-4xl font-bold text-center mb-4">
            Nos modèles de stickers
          </h2>
          </ScrollReveal>
          <ScrollReveal variant="fade" delay={80}>
          <p className="text-center text-zinc-400 mb-12 max-w-2xl mx-auto">
            Des designs professionnels pour chaque réseau social. Chaque sticker inclut la page d&apos;attente aux couleurs de la marque.
          </p>
          </ScrollReveal>

          {/* Catégories cliquables → ouvre les modèles + commande */}
          {categories.length > 0 ? (
            <CategoryShop categories={categories} />
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5 mb-8">
              {MODELES.map((model) => (
                <div
                  key={model.name}
                  className="group relative flex flex-col items-center text-center bg-white rounded-2xl border border-zinc-200 hover:border-emerald-500 hover:shadow-xl hover:shadow-emerald-500/10 transition-all overflow-hidden hover:-translate-y-1.5 duration-300 ease-out"
                >
                  {/* Header avec logo centré */}
                  <div
                    className="w-full h-28 flex items-center justify-center relative overflow-hidden"
                    style={{ background: `radial-gradient(circle at center, ${model.color}20 0%, transparent 70%)` }}
                  >
                    <img
                      src={model.icon}
                      alt={`Logo ${model.name}`}
                      width={64}
                      height={64}
                      className="object-contain transition-transform group-hover:scale-110 duration-300"
                    />
                  </div>

                  {/* Body centré */}
                  <div className="px-4 py-4 flex-1 flex flex-col items-center w-full">
                    <h3 className="font-bold text-zinc-900 text-base mb-1">{model.name}</h3>
                    <p className="font-bold text-lg mb-2" style={{ color: model.color }}>
                      {model.price}
                      <span className="text-xs text-zinc-500 font-normal ml-1">FCFA</span>
                    </p>
                    <p className="text-xs text-zinc-500 leading-relaxed mb-3 line-clamp-2 flex-1">
                      {model.desc}
                    </p>
                    <a
                      href="#commander"
                      className="mt-auto w-full py-2 rounded-lg bg-emerald-500 text-black text-xs font-semibold hover:bg-emerald-400 transition-colors flex items-center justify-center gap-1.5 group/btn"
                    >
                      Commander
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="transition-transform group-hover/btn:translate-x-0.5">
                        <path d="M5 12h14"/><path d="M12 5l7 7-7 7"/>
                      </svg>
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="text-center mt-10">
            <a
              href="/recharger"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-500 text-black font-semibold hover:bg-emerald-400 transition-colors"
            >
              Recharger mon solde
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14"/><path d="M12 5l7 7-7 7"/>
              </svg>
            </a>
          </div>
        </div>

        {/* Galerie photos vitrine — photos uploadées + non masquées depuis l'admin */}
        {visiblePhotos.length > 0 && (
          <div className="mt-12">
            <h3 className="text-center text-lg font-semibold text-zinc-300 mb-6">En images</h3>
            <div className={`grid gap-4 ${visiblePhotos.length === 1 ? 'grid-cols-1 max-w-2xl mx-auto' : visiblePhotos.length === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'}`}>
              {visiblePhotos.map((slot) => (
                <div key={slot} className="rounded-2xl overflow-hidden border border-zinc-800 bg-zinc-900 aspect-video flex items-center justify-center">
                  <img
                    src={`/api/models/photos/${slot}`}
                    alt={`Photo vitrine ${slot}`}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* ===== COMMENT ÇA MARCHE ===== */}
      <section className="py-12 px-4 sm:py-20 sm:px-6">
        <div className="max-w-5xl mx-auto">
          <ScrollReveal variant="fade">
          <h2 className="text-2xl sm:text-4xl font-bold text-center mb-4">
            Comment ça marche
          </h2>
          </ScrollReveal>
          <ScrollReveal variant="fade" delay={80}>
          <p className="text-center text-zinc-400 mb-12 max-w-2xl mx-auto">
            3 étapes simples pour avoir vos stickers QR pro et dynamiques
          </p>
          </ScrollReveal>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              {
                num: '1',
                title: 'Choisissez votre modèle',
                desc: 'Sélectionnez le réseau social (Google, TikTok, Instagram, WhatsApp...) et importez votre design.',
                icon: (
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
                    <circle cx="9" cy="9" r="2"/>
                    <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>
                  </svg>
                ),
              },
              {
                num: '2',
                title: 'Le client scanne',
                desc: 'Page d\'attente branded avec vos couleurs, puis redirection automatique vers votre réseau social.',
                icon: (
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="7" height="7"/>
                    <rect x="14" y="3" width="7" height="7"/>
                    <rect x="3" y="14" width="7" height="7"/>
                    <path d="M14 14h7v7h-7z"/>
                  </svg>
                ),
              },
              {
                num: '3',
                title: 'Modifiez quand vous voulez',
                desc: 'Changez l\'URL de redirection à tout moment. Le sticker imprimé ne change pas — le lien oui.',
                icon: (
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/>
                    <path d="M21 3v5h-5"/>
                  </svg>
                ),
              },
            ].map((step) => (
              <ScrollReveal key={step.num} className="text-center" delay={(Number(step.num) - 1) * 120}>
                <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 transition-transform duration-500 hover:scale-110 hover:bg-emerald-500/15">
                  {step.icon}
                </div>
                <div className="text-sm font-bold text-emerald-400 mb-2">ÉTAPE {step.num}</div>
                <h3 className="text-lg font-semibold mb-2">{step.title}</h3>
                <p className="text-sm text-zinc-400 leading-relaxed">{step.desc}</p>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </section>

      {/* ===== TARIFS PAR QUANTITÉ ===== */}
      <section id="tarifs" className="py-12 px-4 sm:py-20 sm:px-6">
        <div className="max-w-3xl mx-auto">
          <ScrollReveal variant="fade">
          <h2 className="text-2xl sm:text-4xl font-bold text-center mb-4">
            Nos tarifs
          </h2>
          </ScrollReveal>
          <ScrollReveal variant="fade" delay={80}>
          <p className="text-center text-zinc-400 mb-12 max-w-2xl mx-auto">
            Prix par carte sticker. Plus tu commandes, moins tu paies.
          </p>
          </ScrollReveal>

          <div className="space-y-4">
            {TARIFS.map((t, i) => (
              <ScrollReveal
                key={t.qty}
                delay={i * 100}
                className={`flex items-center justify-between gap-4 rounded-2xl p-5 transition-all duration-300 ease-out hover:scale-[1.01] ${t.highlight ? 'border-2 border-emerald-500 bg-emerald-500/5 hover:bg-emerald-500/10' : 'border border-zinc-800 hover:border-zinc-700'}`}
              >
                <div className="flex-1">
                  <p className="text-sm font-semibold text-white">{t.qty}</p>
                  <p className="text-xs text-zinc-500">{t.desc}</p>
                </div>
                <div className="text-right">
                  <span className={`text-2xl font-bold ${t.highlight ? 'text-emerald-400' : 'text-white'}`}>
                    {t.price}
                  </span>
                  <span className="text-sm text-zinc-500 ml-1">{t.unit}</span>
                </div>
                {t.highlight && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-black text-xs font-bold shrink-0">
                    POPULAIRE
                  </span>
                )}
              </ScrollReveal>
            ))}
          </div>

          <p className="text-center text-zinc-500 text-sm mt-8">
            Choisissez votre modèle (Google, TikTok, Instagram, etc.) et commandez la quantité voulue.
            Paiement via Wave ou appel.
          </p>
        </div>
      </section>

      {/* ===== COMMANDER ===== */}
      <section id="commander" className="py-12 px-4 sm:py-20 sm:px-6 bg-emerald-500/5">
        <div className="max-w-2xl mx-auto text-center">
          <h2 className="text-2xl sm:text-4xl font-bold mb-4">
            Prêt à commander ?
          </h2>
          <p className="text-zinc-400 mb-8">
            Payez avec Wave ou appelez-nous directement. On vous guide étape par étape.
          </p>

          <div className="flex flex-col items-center gap-6">
            {/* Bouton Wave */}
            {WAVE_URL !== '#commander' && (
              <a
                href="/recharger"
                className="inline-flex items-center gap-3 px-8 py-4 rounded-xl bg-emerald-500 text-black font-bold text-lg hover:bg-emerald-400 transition-colors shadow-lg shadow-emerald-500/30"
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="5" width="20" height="14" rx="2"/>
                  <path d="M2 10h20"/>
                </svg>
                Recharger mon solde
              </a>
            )}

            {/* Bouton appel */}
            <a
              href={`tel:${BRAND_PHONE.replace(/\s/g, '')}`}
              className="inline-flex items-center gap-3 px-8 py-4 rounded-xl bg-zinc-800 text-white font-bold text-lg hover:bg-zinc-700 transition-colors"
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/>
              </svg>
              {BRAND_PHONE}
            </a>

            <div className="flex items-center gap-2 text-zinc-500 text-sm">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
              </svg>
              Réponse rapide, en général sous 2h
            </div>
          </div>
        </div>
      </section>

      {/* ===== FOOTER ===== */}
      <footer className="mt-auto bg-zinc-950 border-t border-zinc-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-zinc-900 flex items-center justify-center p-1.5">
              <img src={BRAND_LOGO_URL} alt="" width={20} height={20} aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-semibold">{BRAND_NAME}</p>
              <p className="text-xs text-zinc-500">Stickers QR dynamiques — Dakar, Sénégal</p>
            </div>
          </div>

          <div className="flex items-center gap-4 text-sm flex-wrap justify-center">
            <a href="/comment-ca-marche" className="text-zinc-500 hover:text-white transition-colors">Comment ça marche</a>
            <a href="/faq" className="text-zinc-500 hover:text-white transition-colors">FAQ</a>
            <a href="/#modeles" className="text-zinc-500 hover:text-white transition-colors">Modèles</a>
            <a href="/#tarifs" className="text-zinc-500 hover:text-white transition-colors">Tarifs</a>
            <a href="/contact" className="text-zinc-500 hover:text-white transition-colors">Contact</a>
            <a href="/cgv" className="text-zinc-600 hover:text-white transition-colors text-xs">CGV</a>
            <a href="/mentions-legales" className="text-zinc-600 hover:text-white transition-colors text-xs">Mentions légales</a>
            <a href="/politique-confidentialite" className="text-zinc-600 hover:text-white transition-colors text-xs">Confidentialité</a>
          </div>

          <p className="text-xs text-zinc-600">
            © {new Date().getFullYear()} {BRAND_NAME}. Tous droits réservés.
          </p>
        </div>
      </footer>
    </div>
  )
}
