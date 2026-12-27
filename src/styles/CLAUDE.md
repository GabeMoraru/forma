# Style rules

- Screen-tall sizes use `var(--screen)`, never `svh`/`dvh`: on the Home Screen iOS can report a viewport short by the top inset (`src/styles/base.css`, WebKit bug 301108).
- One file per region in `src/styles/`, imported by `app.css` in cascade order; `rewards.css`, `guide.css`, `add-to-home-screen.css`, `progress.css`, `recap.css`, `friends.css`, `body-map.css` and `medal.css` only by lazy code (in any order, after the rest), so a class the first load uses never goes there.
- Shared parts: `components.css`; tokens: `base.css`.
- Class names tests read, hover and motion: `src/ui/CLAUDE.md`.
