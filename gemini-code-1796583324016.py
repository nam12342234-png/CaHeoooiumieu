import os
os.makedirs("assets", exist_ok=True)

with open("assets/app-logo.svg", "w", encoding="utf-8") as f:
    f.write("""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#3b3682"/>
      <stop offset="52%" stop-color="#635bff"/>
      <stop offset="100%" stop-color="#ec4899"/>
    </linearGradient>
    <linearGradient id="bookLeft" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="100%" stop-color="#eef2ff"/>
    </linearGradient>
    <linearGradient id="bookRight" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fdf2f8"/>
      <stop offset="100%" stop-color="#e0e7ff"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="124" fill="url(#bgGrad)"/>
  <circle cx="132" cy="126" r="10" fill="#fde047" opacity="0.85"/>
  <circle cx="392" cy="136" r="8" fill="#fbcfe8" opacity="0.9"/>
  <circle cx="384" cy="396" r="11" fill="#bae6fd" opacity="0.8"/>

  <!-- Open Study Book -->
  <g transform="translate(86, 152)">
    <path d="M170 42 C125 14, 52 12, 8 28 L8 198 C52 182, 125 184, 170 212 Z" fill="url(#bookLeft)" stroke="#312e81" stroke-width="6" stroke-linejoin="round"/>
    <path d="M170 42 C215 14, 288 12, 332 28 L332 198 C288 182, 215 184, 170 212 Z" fill="url(#bookRight)" stroke="#312e81" stroke-width="6" stroke-linejoin="round"/>
    <line x1="170" y1="42" x2="170" y2="212" stroke="#4338ca" stroke-width="7" stroke-linecap="round"/>
    <line x1="42" y1="74" x2="136" y2="68" stroke="#94a3b8" stroke-width="6" stroke-linecap="round"/>
    <line x1="42" y1="106" x2="136" y2="100" stroke="#94a3b8" stroke-width="6" stroke-linecap="round"/>
    <line x1="42" y1="138" x2="112" y2="134" stroke="#94a3b8" stroke-width="6" stroke-linecap="round"/>
    <line x1="204" y1="68" x2="298" y2="74" stroke="#94a3b8" stroke-width="6" stroke-linecap="round"/>
    <line x1="204" y1="100" x2="298" y2="106" stroke="#94a3b8" stroke-width="6" stroke-linecap="round"/>
  </g>

  <!-- Dolphin (Left) & Cat (Right) Emblem -->
  <g transform="translate(116, 102)">
    <circle cx="54" cy="54" r="46" fill="#38bdf8" stroke="#ffffff" stroke-width="6"/>
    <circle cx="42" cy="46" r="5.5" fill="#1e293b"/>
    <path d="M74 56 Q96 58 102 64 Q86 70 72 66 Z" fill="#0284c7"/>
    <path d="M46 66 Q54 74 64 66" fill="none" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round"/>
  </g>

  <g transform="translate(290, 102)">
    <circle cx="54" cy="54" r="46" fill="#f472b6" stroke="#ffffff" stroke-width="6"/>
    <polygon points="18,24 30,6 42,20" fill="#f472b6" stroke="#ffffff" stroke-width="4" stroke-linejoin="round"/>
    <polygon points="90,24 78,6 66,20" fill="#f472b6" stroke="#ffffff" stroke-width="4" stroke-linejoin="round"/>
    <circle cx="40" cy="52" r="5" fill="#1e293b"/>
    <circle cx="68" cy="52" r="5" fill="#1e293b"/>
    <path d="M49 62 Q54 67 59 62" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round"/>
  </g>

  <!-- Heart Badge in Center -->
  <path d="M256 218 C242 200, 214 205, 214 230 C214 252, 256 276, 256 276 C256 276, 298 252, 298 230 C298 205, 270 200, 256 218 Z" fill="#fb7185" stroke="#ffffff" stroke-width="6" stroke-linejoin="round"/>
</svg>""")

with open("manifest.json", "w", encoding="utf-8") as f:
    f.write("""{
  "name": "Couple Study Hub",
  "short_name": "Study Hub",
  "description": "Không gian học tập và đối đầu realtime của CaHeoo & Tiểu•๑miêu❥",
  "start_url": "./index_3.html",
  "scope": "./",
  "display": "standalone",
  "orientation": "portrait-primary",
  "background_color": "#eef0ff",
  "theme_color": "#564ca8",
  "icons": [
    {
      "src": "./assets/app-logo.svg",
      "sizes": "any",
      "type": "image/svg+xml",
      "purpose": "any maskable"
    }
  ]
}""")

print("Saved assets/app-logo.svg and manifest.json")