# AR605 FASHION

This React and Vite storefront includes nine sample garments and an admin-managed product catalog. Swipe or drag to browse the rail. Tap the selected garment to see its details. The original nine pieces also support press and hold to see the back.

## Try the login and dashboard locally

Use the existing dependencies and Node.js 26 (tested with 26.15.1). The local API uses the built-in `node:sqlite` module. Run these commands from the project directory. In PowerShell you can use `npm.cmd` in place of `npm`.

```sh
npm run demo
```

Open the printed login URL and use the temporary email and randomly generated password from that terminal. Keep the terminal open. **Demo products, photos, accounts and collections are temporary.** This mode creates an isolated SQLite database and removes it on normal shutdown. Stop with Ctrl+C. A forced shutdown can leave a temporary directory, which a future run will not reuse.

## List a product

1. In **Admin dashboard**, choose **New product**. Enter a name, positive USD price, category and description. Include fabric, fit and care information in the description if applicable.
2. Choose a photo and check the preview. Select one or more sizes, then type up to 12 unique color names separated by commas. Every color uses the same photo, price and size options.
3. Choose **Save draft** for a private listing or **Publish product** to list it immediately in **New Arrivals** and search. Under **Products**, use **Edit** to change details or replace the photo. The nine bundled pieces remain in the original rail and collection picker.
4. Choose **New collection**, enter a name and optional description, then select pieces in display order. The first selection opens the rail. A draft collection may contain draft products. Publish those products first, then choose **Publish collection**. To unpublish a product used in a published collection, first remove the piece or unpublish the collection.
5. Open `/` on the same server in a private browser window. The most recently updated published collection or New Arrivals opens first. Existing pages refresh on focus and every five seconds while visible. Use **Collections** to switch rails and **Shop** to return to the original nine pieces. Shoppers can select color and size and add different combinations to the bag separately.

Use the profile icon on desktop or **Sign in** in the mobile menu to reach `/login`. Administrators go to `/admin` and customers to `/account`. Guests can shop without logging in.

## Persistent local mode

There are no built-in persistent accounts or default passwords. If you need a persistent local test setup later, run the following commands with dummy accounts. The first command prompts twice for a hidden password of 12–256 characters. Role assignment is available only through this local operator command.

```sh
npm run create-user -- admin editor@example.test
npm run dev
```

Use `customer` in place of `admin` for a regular account. The API for `npm run dev` and `npm run preview` uses the same local database at `~/.ar605-local/store.sqlite`. To change that location, set `AR605_DATA_DIR` to a private directory outside the project before running either the account command or the server. All clients connected to the same server share the published catalog. Keep the database and any sidecar files out of static hosting, source control and client bundles.

Product metadata, price in integer cents, options and PNG bytes live in the same SQLite row. The normal server creates the products table if missing. Existing numbered garment IDs remain unchanged and new products use UUID-based IDs. Use the same database directory across restarts. No deployment or source rebuild is needed to publish a product locally.

## Photo handling

Use a JPEG, PNG or WebP up to 8 MiB. The editor checks the declared type, file signature and browser decoding, then scales the longest edge to at most 1024 pixels. The API accepts only a bounded raster of RGBA pixels. It validates dimensions, exact byte count and canonical base64 before building its own PNG. Filenames, original file contents and metadata are not stored. Photos are served through the API, with unpublished photos limited to authenticated admins. A single uploaded photo does not include a separate back view.

## Boundaries

- Only the server reads accounts and drafts. It checks an expiring session and database role on admin requests. Passwords use salted scrypt hashes. The browser receives an opaque HttpOnly, SameSite=Strict cookie, scoped to `/api`, with an eight-hour lifetime. Logout revokes the session. Local writes require same-origin JSON requests with the app header. Login throttling is per local server process.
- The Vite development and preview servers are for local use on loopback. Do not expose them to a network. A production rollout would need a production server, HTTPS and Secure cookies, persistent database provisioning and backups, account lifecycle management, and production traffic controls. A static upload alone cannot run the API.
- The offline HTML remains a standalone catalog of the original nine pieces. Use the running server for admin access, uploads and live products. Payment processing, inventory counts and real orders are outside this implementation. Wishlist and bag data remain browser-local. Unavailable products and retired size or color options are excluded from bag totals.

## Where to make changes

| File | What it controls |
| --- | --- |
| `src/entries.js`, `src/catalog.js` | Product names, prices in USD, colors, categories, sizes and descriptions. Stored collections use numeric positions, so keep existing IDs stable. |
| `src/garments/` | Transparent front, back and side images. The numbers start at zero and follow the catalog order. |
| `src/Rail.jsx` | Hanger positions, drag gestures and garment rotation |
| `src/main.jsx` | Header, collection title, filters, product details, search, wishlist, bag and demo checkout |
| `src/Account.jsx`, `src/account.css`, `src/api.js` | Login, dashboard, collection editor and API client |
| `src/ProductEditor.jsx`, `src/product-options.js`, `src/products.css` | Product form, photo preparation, sizes, categories, price formatting and styling |
| `server/products.js` | Product validation, PNG generation, storage and publication rules |
| `server/`, `vite.config.js` | SQLite, accounts, sessions, role checks, collection publishing, demo server and local API wiring |
| `src/style.css` | Typography, colors, rail layout and responsive rules |
| `src/panels.css` | Product details, shopping bag and other panels |
| `index.html` | Page title, description and favicon |

## Build and test

- `npm run build` creates the static website in `dist/`.
- `npm run preview` serves that build locally with the API.
- `npm run standalone` regenerates `AR605-FASHION.html` for offline shopping only.
- `npm test` uses the existing local Chrome and Playwright. It creates temporary accounts, SQLite storage, a production build and an offline file in a disposable directory. It checks permissions, publication, restart persistence, responsive layouts and shopping flows without using the regular database or overwriting the local build. Set `AR605_SCREENSHOTS=1` to capture example views under `qa/`.

The sample garment images were generated with ImageGen. See `IMAGE-PROMPTS.md` for the prompts and `THIRD-PARTY-NOTICES.txt` for bundled dependency licenses.
