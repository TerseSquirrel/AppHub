# AppHub

A collection of small, client-side-only web apps. No server, no build step, no backend: every app runs entirely in the browser.

## Run

Open `index.html` in a browser, or serve the folder with any static server:

```sh
bunx serve .
```

## Layout

- `index.html` — hub page linking to each app
- `apps/<name>/` — one folder per app (add as they're built)

## Apps

| App | What it does |
|---|---|
| [Sticky Notes](apps/sticky-notes/) | Drag, resize and color notes. Saved in `localStorage`, with JSON export and import. |

## License

[MIT](LICENSE)
