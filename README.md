# NoteSecure

A private notes app that runs in your browser and can be installed on your phone or computer. Lock individual notes with a PIN, password or pattern. There is no account, server or cloud sync: notes stay on your device.

> **Status: early development.** Read [Known limitations](#known-limitations) before storing anything sensitive.

## Features

**Locking and encryption**
- Lock notes one at a time or several at once; unlocked notes stay readable as normal notes
- Three lock types: PIN (4–8 digits), password (4+ characters) or pattern (4+ dots)
- AES-256-GCM encryption of a locked note’s title, text, images and attachments
- Optional masked title, password hint and default lock
- Security question for a forgotten passcode (see the limitations)
- Fingerprint, Touch ID, Face ID or Windows Hello unlock through WebAuthn, where supported
- Auto-lock after inactivity or when you switch tabs

**Writing**
- Live Markdown editor with preview and split views
- Headings, bold, italic, underline, strikethrough, text color and checklists
- Choice of font family and size
- Images and file attachments (video, PDF, Word, PowerPoint, Excel, text), up to 12 MB per file

**Organizing**
- Search, pinned notes and filters (all, unlocked, encrypted, pinned)
- Multi-select to lock or delete
- Deleting a locked note from the list requires verification

**App**
- Installable Progressive Web App with offline support
- Dark and light themes
- JSON backup and restore

## Tech stack

React 19, TypeScript, Vite 6, Tailwind CSS 4, Web Crypto API, WebAuthn, react-markdown with remark-gfm, and Lucide icons.

## Getting started

You need Node.js 20 or newer and npm (or [Bun](https://bun.sh)).

```bash
git clone https://github.com/Version-20/NoteSecure.git
cd NoteSecure
npm install      # or: bun install
npm run dev      # or: bun run dev
```

Open <http://localhost:3000>. No API key or `.env` file is needed for the current features.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server on port 3000 |
| `npm run build` | Build for production into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | Type-check with TypeScript |

## Deployment

Run `npm run build` and serve `dist/` from the root of any static host. Use **HTTPS**: encryption, fingerprint unlock and the service worker need a secure context (`localhost` also counts). Opening the dev server by IP address over plain HTTP will not work properly.

## Usage

1. On first launch the app creates sample notes. The sample locked note and the default lock use PIN **1234**.
2. Change or remove the default lock in **Security & Settings**.
3. Create a note, then lock it with a PIN, password or pattern.
4. Optionally enable fingerprint unlock in settings.
5. Install the app using your browser’s **Install** or **Add to Home Screen** option.

**Shortcuts** (use `Cmd` on macOS): `Ctrl+B` bold, `Ctrl+I` italic, `Ctrl+U` underline, `Ctrl+Shift+X` strikethrough.

## How it works

| Item | Detail |
| --- | --- |
| Cipher | AES-256-GCM with a random 12-byte IV for each encryption |
| Key derivation | PBKDF2-SHA-256, 100,000 iterations, random 16-byte salt |
| Notes and settings | `localStorage` |
| Fingerprint vault | Encrypted in `localStorage`; key derived with WebAuthn PRF, or a non-extractable key in IndexedDB as a fallback |

## Backup and restore

Export downloads all notes as a JSON file. Locked notes remain encrypted, but **unlocked notes are in plain text**. Importing **replaces** your current notes, so export first. Clearing browser data deletes your notes.

## Known limitations

- **Recovery can be lost:** automatic re-encryption of a locked note does not keep its security question.
- **Secrets in plain text:** the default lock’s passcode and the security question and answer are saved unencrypted in `localStorage`. Anyone with access to the browser profile can read them.
- **Short PINs are weak:** PINs and patterns can be brute-forced by someone who copies the stored data. Use a long password for important notes.
- **Metadata is visible:** category, dates, lock type, hint and unmasked titles are not encrypted.
- **Storage is small:** browsers usually allow only a few megabytes of `localStorage`, so large attachments may fail to save despite the 12 MB file limit.
- **Not audited:** the app has had no independent security review.

## Project structure

```
public/            Manifest, service worker and icons
src/
  App.tsx          State, locking and auto-lock logic
  types.ts         Shared data types
  components/      Editor, note list, lock screens and settings
  utils/
    crypto.ts      Encryption and key derivation
    biometrics.ts  WebAuthn and fingerprint vault
    storage.ts     Local persistence
```

## Contributing

Issues and pull requests are welcome. Run `npm run lint` and `npm run build` before submitting.

## License

No license has been specified yet, so all rights are reserved by the author.
