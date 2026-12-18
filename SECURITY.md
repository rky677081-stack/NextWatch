# Security Policy

## Reporting a Vulnerability

If you discover a security issue in **NextWatch**, please do **not** open a public issue with exploit details or keys. Instead:

1. Contact the repository maintainer privately via GitHub Security Advisories (**Security → Advisories → Report a private vulnerability**).
2. Include the affected route or file, steps to reproduce, and any relevant server logs (with secrets removed).
3. Allow reasonable time for a fix before public disclosure.

---

## Security Controls Implemented

### Secrets & Keys
- `TMDB_API_KEY` is stored strictly on the server in `.env` and is never exposed to browser code, `README.md`, or git history (`.env` is listed in `.gitignore`).
- `.env.example` contains empty placeholder keys only.
- User-facing errors return simple, safe messages; detailed upstream or network errors are redacted and logged only on the server.
- Debug mode is disabled in production (`NODE_ENV=production`).

### Input Validation
- **Tab / Category:** Strict allowlist (`movies`, `series`, `kdrama`, `cdrama`).
- **Type IDs, Exclude IDs & Page Numbers:** Strictly validated as whole numbers (`^\d+$`) within safe ranges (`1–100000000` for IDs, `1–500` for pages). Invalid values are rejected with HTTP `400` before any call to TMDB.
- **Search Text:** Limited to 100 characters; odd/control characters are stripped before encoding via `URLSearchParams`.
- **Region & Image Proxy:** Validated against strict patterns (`^[A-Za-z]{2}$` for region; allowlisted sizes `w92`/`w500` and TMDB image filenames for `/api/image`).

### Server, Network & Headers
- **XSS Prevention:** All dynamic text is rendered in the DOM via `.textContent` (never raw HTML injection).
- **Security Headers (`helmet`):** Sets strict `Content-Security-Policy` (`script-src 'self'`, `img-src 'self' https://image.tmdb.org data:`), `X-Frame-Options: DENY` / `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Strict-Transport-Security`.
- **Same-Origin CORS:** API endpoints check `Origin` against the server host and never emit `Access-Control-Allow-Origin: *`.
- **Rate Limiting (`express-rate-limit`):** Caps `/api/` traffic at **60 requests per minute per IP** (HTTP `429` after the limit).
- **Request Body Limit:** JSON and URL-encoded bodies are capped at `10kb`.
- **Upstream Timeouts & Redirects:** Outbound TMDB and image fetches enforce an 8-second timeout (`AbortSignal.timeout(8000)`) and `redirect: "error"` (never follow redirects to other hosts).
- **Server-Only Cache:** 24-hour cache lives exclusively on the server (`.cache/tmdb-cache.json`, mode `0600`, capped at 2,000 entries) using validated parameters as keys.
- **HTTPS:** Online production deployments redirect `x-forwarded-proto: http` requests to HTTPS. (No cookies are used; if added in the future, they must be `Secure`, `HttpOnly`, and `SameSite=Lax`.)

### Browser Storage
- The **Watch later** list is stored only in browser `localStorage` without login or personal/secret data, and every entry is validated and sanitized before rendering as plain text.

### Dependencies
- Uses minimal, well-known packages (`express`, `dotenv`, `helmet`, `express-rate-limit`) with a committed `package-lock.json` audited via `npm audit`.
