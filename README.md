# The Life App

Calendar, day planner, to-dos, notes and voice memos in one installable web app. Plain HTML, CSS and JavaScript: no build step, no server, no accounts of its own. Data lives in the browser and in the app's own OneDrive folder (`Apps/<app name>`).

## Host it
Serve this folder over https (GitHub Pages works). Put the app ID in `config.js`.

## Microsoft app registration (once)
1. In the Azure portal open App registrations, New registration.
2. Supported accounts: personal Microsoft accounts.
3. Redirect URI: type **Single-page application**, value = the exact address of the app, ending in `/`.
4. API permissions: Microsoft Graph, delegated, `Files.ReadWrite.AppFolder`.
5. Copy the Application (client) ID into `config.js`. It is an identifier, not a secret.

## How sync works
Each device writes only `data/<device>.json` and reads the others. The newest version of each item wins; if one note was edited on two devices, both texts are kept. Photos and recordings are separate files in `media/`. Exports dropped into `import/` are read in automatically.

Microsoft ends browser sign-ins after 24 hours, so the app renews on opening and sometimes asks for one tap.
When files change, bump `V` in `sw.js`.
