# Security policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Use GitHub's
[private vulnerability reporting](https://docs.github.com/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)
on this repository instead. We aim to answer within 7 days and to ship a fix before details are published.

## Supported versions

Only the latest release receives security fixes.

## How SUBZERO protects your data

| Area | Measure |
| --- | --- |
| Local mode | All data stays in `%APPDATA%\SUBZERO\subzero.db`. No account, no network calls. |
| Telemetry | None. No analytics, no tracking, no crash reporting. |
| Passwords (server) | scrypt (N=2^15, r=8, p=1, 16-byte salt). Never stored or logged in plain text. |
| Sessions | 256-bit random tokens; only their SHA-256 hash is stored. 30-day expiry. Changing the password ends all sessions. |
| Token storage (desktop) | Windows Credential Manager via the OS keyring. The web UI uses `localStorage`. |
| Authorization | Every query is scoped to the signed-in user's id. Imports cannot claim ids owned by another user. |
| Input | All API input is validated with Zod schemas; URLs must be `http(s)://`. All SQL is parameterized. |
| Abuse | Rate limits: 10 login attempts per minute per IP and username, 600 API requests per minute per IP. |
| Transport | The app warns clearly when a server is reached over plain HTTP outside the local network. Use HTTPS (see [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md)). |
| Network exposure | SUBZERO never opens router ports (no UPnP). Exposing a server is always your explicit decision. |
| Payment data | SUBZERO never asks for or stores card numbers or bank details. |
| Desktop app | Strict Content Security Policy, minimal Tauri capabilities, file access limited to files you pick. |

## Known limits

- Rate limits live in memory of one server process.
- The web UI keeps its session token in `localStorage`; protect the browser profile you use.
