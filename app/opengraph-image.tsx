import { ImageResponse } from 'next/og'

export const alt = 'Condominio Los Ruiseñores'
export const size = {
  width: 1200,
  height: 630,
}
export const contentType = 'image/png'

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(135deg, #1d4ed8 0%, #2563eb 60%, #3b82f6 100%)',
          color: 'white',
          fontFamily: 'sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 180,
            height: 180,
            borderRadius: 40,
            background: 'rgba(255, 255, 255, 0.15)',
            marginBottom: 32,
          }}
        >
          <svg width="120" height="120" viewBox="0 0 64 64" fill="none">
            <rect x="14" y="24" width="22" height="28" rx="2.5" fill="white" />
            <rect x="34" y="32" width="16" height="20" rx="2" fill="#BFDBFE" />
            <rect x="19" y="29" width="4" height="4" rx="0.8" fill="#2563EB" />
            <rect x="27" y="29" width="4" height="4" rx="0.8" fill="#2563EB" />
            <rect x="19" y="36" width="4" height="4" rx="0.8" fill="#2563EB" />
            <rect x="27" y="36" width="4" height="4" rx="0.8" fill="#2563EB" />
            <rect x="23" y="44" width="4" height="8" rx="0.8" fill="#2563EB" />
            <rect x="39" y="37" width="3.5" height="3.5" rx="0.7" fill="#2563EB" />
            <rect x="39" y="43" width="3.5" height="3.5" rx="0.7" fill="#2563EB" />
            <path
              d="M40 21c2.5-3.5 6.5-5.5 11-5.5-1.2 1.8-1.5 3.5-0.8 5.2-2.2 0.2-4.2 1.2-5.7 2.8-1.5 1.6-3.8 1.8-5.5 0.5-1.2-0.9-1.1-2.1 1-3z"
              fill="#FDE047"
            />
          </svg>
        </div>
        <div style={{ fontSize: 64, fontWeight: 800, letterSpacing: '-0.02em' }}>
          Condominio Los Ruiseñores
        </div>
        <div style={{ fontSize: 30, opacity: 0.9, marginTop: 14 }}>
          Consulta y paga tu recibo de condominio en línea
        </div>
      </div>
    ),
    {
      ...size,
    }
  )
}
