# Self-hosted game fonts

Downloaded on 2026-09-04 from the npm registry packages maintained by Fontsource:

- `@fontsource/bree-serif@5.3.0`: `bree-serif-latin-400-normal.woff2`
- `@fontsource-variable/nunito-sans@5.3.0`: `nunito-sans-latin-wght-normal.woff2` (200–900)

Both packages' SHA-512 integrity values were checked against registry metadata before extraction. Original OFL-1.1 license notices are included next to the font files and copied to `public/font-licenses/` for the deployed package. Files are unmodified Latin subsets; Chinese glyphs continue to use the system CJK fallback. Vite emits content-hashed same-origin URLs, so production does not need Google Fonts requests or broader CSP permissions.
