# Hyperframes Composition Brief: Vouch

## Objective
Create a 21-second polished launch-style brag video for **Vouch** (`vouch`), showcasing its unified Movies, TV Shows, and Video Games review & consensus experience.

## Output
- Composition directory: `brag-output/composition/`
- Rendered video: `brag-output/brag.mp4`
- Format: landscape — `1920x1080` at `30fps`
- Duration: `21s`

## Source Material
- Project root: `d:\College\Vouch`
- Primary files read: `frontend/index.html`, `frontend/src/index.css`, `frontend/src/pages/About.jsx`, `frontend/src/pages/Movies.jsx`, `frontend/src/pages/Product.jsx`, `frontend/src/pages/GameDetail.jsx`
- Product name: **Vouch**
- Tagline / strongest claim: `"The internet's opinion. Cut down to the truth."`
- Key UI or visual moment to recreate:
  - Simulated search bar typing `"Dune: Part Two"` + **Franchise** sidebar (`Prequel: Dune 2021`, `Sequel · Upcoming: Dune: Part Three 2026`)
  - **Rating Comparison** 4-column vertical bar chart (`Rotten Tomatoes 92%`, `IMDb 8.5/10`, `Metacritic 79/100`, `TMDB 8.2/10`)
  - **Video Games** IGDB detail card (`Red Dead Redemption 2`, `9.3 IGDB`, `9.4 CRITIC`, circular unmute trailer button)
- Copy that must appear verbatim:
  - `VOUCH`
  - `The internet's opinion. Cut down to the truth.`
  - `Rating Comparison`
  - `Compared across major review platforms.`
  - `Worth your time.`

## Creative Direction
- Tone preset: `polished`
- Creative direction: quiet premium dark-editorial product film
- Interpretation: Confident, uncluttered dark surfaces (`#0d0d10` / `#141418`), crisp `Arial, Helvetica, sans-serif` typography, smooth easing, fast-in then generous readable holds.
- Angle: Skip the 10 open browser tabs—Vouch unifies Rotten Tomatoes, IMDb, Metacritic, TMDB, IGDB, franchise timelines, and real community vouches in one clean interface.
- Hook: `"10 open tabs just to pick a movie?"` → snap reveal of **VOUCH**.
- Outro / punchline: `VOUCH` — `"Movies. TV Shows. Video Games. Worth your time."`
- Avoid:
  - Generic SaaS language
  - Abstract filler visuals
  - Real user data or secrets (use public movie/game titles only)

## Visual Identity
- Background: `#0d0d10` (surface cards `#141418`, border `rgba(255, 255, 255, 0.08)`)
- Text: `#ffffff` / `#f4f4f5`, muted `#a1a1aa`
- Accent: `#ff5436` (brand orange), `#8b5cf6` (games purple), `#e63928` (RT), `#eab308` (IMDb), `#22c55e` (Metacritic), `#3b82f6` (TMDB)
- Display font: `Arial, Helvetica, sans-serif`
- Body font: `Arial, Helvetica, sans-serif`

## Storyboard Summary
1. **Hook & Brand Reveal** — `3.5s` (`0.0s–3.5s`) — `"10 open tabs just to pick a movie?"` → **VOUCH** `"The internet's opinion. Cut down to the truth."`
2. **Search & Franchise Discovery** — `4.5s` (`3.5s–8.0s`) — Search `"Dune: Part Two"` → hero card + **Franchise** sidebar (`Prequel: Dune 2021`, `Sequel · Upcoming: Dune: Part Three 2026`).
3. **Rating Comparison** — `5.5s` (`8.0s–13.5s`) — 4 vertical columns (`Rotten Tomatoes 92%`, `IMDb 8.5/10`, `Metacritic 79/100`, `TMDB 8.2/10`) animating upward sequentially.
4. **Video Games & Background Trailer** — `4.5s` (`13.5s–18.0s`) — `Red Dead Redemption 2` (`9.3 IGDB`, `9.4 CRITIC`) + `Trailer in 1s` morphing to circular unmute button.
5. **Outro & Punchline** — `3.0s` (`18.0s–21.0s`) — **VOUCH** + `"Movies. TV Shows. Video Games."` + `"Worth your time."`

## Audio
- Audio role: warm professional bed with restrained motion-matched UI accents
- Music: `assets/music/happy-beats-business-moves-vol-1-by-ende-dot-app.mp3`
- Music treatment: `data-start="0"`, volume `0.28`, fade out cleanly over final `1.5s`
- SFX:
  - `assets/sfx/keyboard/keypress-001.wav` .. `keypress-004.wav` (subtle typing in Scene 2)
  - `assets/sfx/casino/card-place-1.ogg` (franchise cards)
  - `assets/sfx/interface/drop_001.ogg` (Rating Comparison bar arrivals)
  - `assets/sfx/ui/click2.ogg` (trailer button morph)
  - `assets/sfx/impact/impactSoft_medium_000.ogg` (brand reveal)
  - `assets/sfx/interface/bong_001.ogg` (final VOUCH lockup at `18.52s`)
