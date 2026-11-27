import { notFound } from 'next/navigation'
import Link from 'next/link'
import { db, type Category } from '@/lib/db'
import { Navbar } from '@/components/navbar'
import { CategoryModels } from '@/components/category-models'
import { ScrollReveal } from '@/components/scroll-reveal'

const BRAND_NAME = process.env.NEXT_PUBLIC_BRAND_NAME || 'DKR TAP'
const BRAND_LOGO_URL = '/dkrtap-logo.png'
const BRAND_PHONE = process.env.NEXT_PUBLIC_BRAND_PHONE || '78 927 12 96'

// Couleur d'accent d'une catégorie selon son réseau
function getCatAccent(cat: Category): string {
  const colorMap: Record<string, string> = {
    google: '#4285F4',
    tiktok: '#FE2C55',
    instagram: '#d6299f',
    whatsapp: '#25D366',
    youtube: '#FF0000',
    facebook: '#1877F2',
    snapchat: '#FFFC00',
  }
  if (cat.network && colorMap[cat.network]) return colorMap[cat.network]
  return '#10b981'
}

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props) {
  const { id } = await params
  const cat = await db.getCategory(id)
  if (!cat) return { title: 'Catégorie introuvable' }
  return {
    title: `${cat.name} — ${BRAND_NAME}`,
    description: cat.description || `Stickers QR ${cat.name}. À partir de ${cat.price.toLocaleString('fr-FR')} FCFA.`,
  }
}

export default async function CategoryPage({ params }: Props) {
  const { id } = await params
  const [category, models, categories] = await Promise.all([
    db.getCategory(id),
    db.listModels(id),
    db.listCategories().catch(() => [] as Category[]),
  ])

  if (!category) notFound()

  const accent = getCatAccent(category)

  return (
    <div className="min-h-screen flex flex-col bg-zinc-950 text-white">
      <Navbar
        brandName={BRAND_NAME}
        brandLogo={BRAND_LOGO_URL}
        brandPhone={BRAND_PHONE}
        categories={categories}
      />

      {/* ===== HERO CATÉGORIE ===== */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-zinc-900/80 via-zinc-950 to-zinc-950" />
        <div
          className="absolute top-0 left-1/2 -translate-x-1/2 w-[500px] h-[400px] rounded-full blur-[120px] opacity-20"
          style={{ background: accent }}
        />

        <div className="relative max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
          {/* Fil d'ariane */}
          <ScrollReveal variant="fade">
            <nav className="flex items-center gap-2 text-sm text-zinc-500 mb-8">
              <Link href="/" className="hover:text-emerald-400 transition-colors">Accueil</Link>
              <span>/</span>
              <Link href="/#modeles" className="hover:text-emerald-400 transition-colors">Modèles</Link>
              <span>/</span>
              <span className="text-zinc-300">{category.name}</span>
            </nav>
          </ScrollReveal>

          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 sm:gap-8">
            {/* Image catégorie */}
            <ScrollReveal variant="scale" className="shrink-0">
              <div
                className="w-32 h-32 sm:w-40 sm:h-40 rounded-3xl flex items-center justify-center overflow-hidden border"
                style={{
                  background: `radial-gradient(circle at center, ${accent}20 0%, transparent 70%)`,
                  borderColor: `${accent}40`,
                }}
              >
                {category.imagePath ? (
                  <img
                    src={category.imagePath}
                    alt={category.name}
                    width={80}
                    height={80}
                    className="object-contain"
                  />
                ) : (
                  <span className="text-5xl">📦</span>
                )}
              </div>
            </ScrollReveal>

            {/* Infos catégorie */}
            <div className="text-center sm:text-left flex-1">
              <ScrollReveal variant="fade" delay={80}>
                <h1 className="text-3xl sm:text-5xl font-bold tracking-tight mb-3" style={{ color: accent }}>
                  {category.name}
                </h1>
              </ScrollReveal>

              {category.description && (
                <ScrollReveal variant="fade" delay={160}>
                  <p className="text-zinc-400 text-base sm:text-lg leading-relaxed mb-4 max-w-2xl">
                    {category.description}
                  </p>
                </ScrollReveal>
              )}

              <ScrollReveal variant="fade" delay={240}>
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-zinc-900 border border-zinc-800">
                  <span className="text-xs text-zinc-500">À partir de</span>
                  <span className="text-emerald-400 font-bold text-lg">
                    {category.price.toLocaleString('fr-FR')}
                  </span>
                  <span className="text-xs text-zinc-500">FCFA / carte</span>
                </div>
              </ScrollReveal>
            </div>
          </div>
        </div>
      </section>

      {/* ===== GRILLE DES MODÈLES ===== */}
      <section className="py-8 px-4 sm:px-6 pb-20">
        <div className="max-w-6xl mx-auto">
          <ScrollReveal variant="fade">
            <h2 className="text-xl sm:text-2xl font-bold mb-6 text-zinc-200">
              {models.length > 0
                ? `${models.length} modèle${models.length > 1 ? 's' : ''} disponible${models.length > 1 ? 's' : ''}`
                : 'Modèles'}
            </h2>
          </ScrollReveal>

          <CategoryModels category={category} models={models} />
        </div>
      </section>
    </div>
  )
}
