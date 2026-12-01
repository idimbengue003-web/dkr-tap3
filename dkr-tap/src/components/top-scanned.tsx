import { ScrollReveal } from '@/components/scroll-reveal'

export type TopSticker = {
  slug: string
  label: string | null
  scanCount: number
  network: string
}

// Couleur d'accent selon le réseau social détecté
const NETWORK_COLORS: Record<string, string> = {
  google: '#4285F4',
  tiktok: '#FE2C55',
  instagram: '#d6299f',
  whatsapp: '#25D366',
  youtube: '#FF0000',
  facebook: '#1877F2',
  snapchat: '#FFFC00',
  none: '#10b981',
}

const NETWORK_LABELS: Record<string, string> = {
  google: 'Google',
  tiktok: 'TikTok',
  instagram: 'Instagram',
  whatsapp: 'WhatsApp',
  youtube: 'YouTube',
  facebook: 'Facebook',
  snapchat: 'Snapchat',
  none: 'QR',
}

// Médailles selon le rang
const MEDALS = ['🥇', '🥈', '🥉']

/**
 * Section "Top 3 des cartes les plus scannées" — preuve sociale.
 * Affiche un podium des 3 stickers les plus scannés (données réelles
 * issues du compteur incrementScanCount à chaque scan QR).
 *
 * Composant présentationnel : reçoit les données pré-filtrées du serveur.
 */
export function TopScannedStickers({ stickers }: { stickers: TopSticker[] }) {
  if (stickers.length === 0) return null

  const accent = (network: string) => NETWORK_COLORS[network] ?? NETWORK_COLORS.none

  return (
    <section className="py-12 px-4 sm:py-16 sm:px-6">
      <div className="max-w-5xl mx-auto">
        <ScrollReveal variant="fade">
          <h2 className="text-2xl sm:text-4xl font-bold text-center mb-3">
            🔥 Top 3 des cartes les plus scannées
          </h2>
        </ScrollReveal>
        <ScrollReveal variant="fade" delay={80}>
          <p className="text-center text-zinc-400 mb-10 max-w-2xl mx-auto text-sm sm:text-base">
            Les cartes QR qui génèrent le plus de visites — la preuve que nos stickers fonctionnent.
          </p>
        </ScrollReveal>

        {/* Podium — responsive : 1 colonne mobile, 3 colonnes desktop */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6">
          {stickers.map((s, i) => {
            const color = accent(s.network)
            const isFirst = i === 0
            return (
              <ScrollReveal
                key={s.slug}
                variant="scale"
                delay={i * 120}
                className={`relative rounded-2xl border p-6 text-center transition-all duration-300 hover:-translate-y-1.5 ${
                  isFirst
                    ? 'border-emerald-500/40 bg-gradient-to-b from-emerald-500/10 to-zinc-900/50 sm:scale-105 sm:-order-first'
                    : 'border-zinc-800 bg-zinc-900/50'
                }`}
              >
                {/* Médaille */}
                <div className="text-4xl mb-3">{MEDALS[i]}</div>

                {/* Badge réseau coloré */}
                <div
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold mb-3"
                  style={{
                    backgroundColor: `${color}20`,
                    color,
                    border: `1px solid ${color}40`,
                  }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                  {NETWORK_LABELS[s.network] ?? 'QR'}
                </div>

                {/* Nom de la carte / business */}
                <h3 className="font-bold text-base sm:text-lg text-white mb-2 truncate">
                  {s.label || 'Carte anonyme'}
                </h3>

                {/* Compteur de scans */}
                <div className="flex items-baseline justify-center gap-1.5">
                  <span
                    className="text-3xl sm:text-4xl font-bold tabular-nums"
                    style={{ color: isFirst ? '#10b981' : '#fff' }}
                  >
                    {s.scanCount.toLocaleString('fr-FR')}
                  </span>
                  <span className="text-xs text-zinc-500">
                    scan{s.scanCount > 1 ? 's' : ''}
                  </span>
                </div>

                {/* Trait d'accent en bas */}
                <div
                  className="absolute bottom-0 left-1/2 -translate-x-1/2 h-1 rounded-full transition-all duration-500"
                  style={{
                    backgroundColor: color,
                    width: isFirst ? '60%' : '40%',
                  }}
                />
              </ScrollReveal>
            )
          })}
        </div>
      </div>
    </section>
  )
}
