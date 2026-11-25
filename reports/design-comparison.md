# Dashboard vs allincapital.vc

| Dashboard | Website |
|---|---|
| ![Inbox](screenshots/dashboard-inbox.jpg) | ![Portfolio](screenshots/site-portfolio.jpg) |
| ![Detail](screenshots/dashboard-detail.jpg) | ![Apply](screenshots/site-apply.jpg) |
| ![Mobile detail, 375px](screenshots/dashboard-mobile.jpg) | |

## What was taken from the site (all in `src/app/tokens.css`)

- Colours from `css/style.css`: brand red `#C62F2B` (buttons, headings, links), logo coral `#ff534f`, ink `#313131` / `#1f1f1f`, muted `#666`, portfolio-page grey `#EFEFEF` background and header, white cards.
- Shapes: 25px card radius (`#content`, `.popup`, apply cards), 15px tile radius (`.portfolio-card--logo`), 40px pill buttons, uppercase semibold 14px button labels, secondary outline button in `#666`.
- Logo: `public/logo.svg`, downloaded from `/images/logo.svg`. Favicon from the site.
- Underlined company names (as `.portfolio-card--title`), red centred-feel page titles, footer in small book weight.
- Tone: "Nothing moves until you click", "Awaiting you", founder-first empty states.

## Differences I could not match

1. **Font.** The site uses Sharp Grotesk 20 (book / medium / semibold) and Matter. Both are commercial licensed fonts served only from allincapital.vc, so I did not copy them into the repo. The tokens name Sharp Grotesk first (it renders if installed) and fall back to Schibsted Grotesk (open licence). Letterforms are close but narrower and less "ink-trap" sharp.
2. **Header.** The site's header is a centred logo with a "MENU" pill and an "APPLY" pill that opens a full-screen rotated-link menu. A data tool needs visible navigation, so the dashboard uses a left logo with inline nav links in the same uppercase type and red active state.
3. **Density.** The site is spacious (container 770–920px, 50–125px section spacing). Data screens use a 1180px container, 25px card padding and compact tables so gates and checks scan quickly.
4. **Status colours.** The site has no status palette. Clear / flag / insufficient-info and the suggested-call pills use tints derived from the brand red, the Allstars yellow and blue, darkened to pass WCAG AA (4.75:1 to 11.3:1), always with an icon and a word.
5. **Illustrations and animation.** The site's line illustrations, marquee buttons and hover rotations are not used.
6. **Fund 2 cards.** The live portfolio page renders Fund 2 and the full Fund 1 list with JavaScript; only names and categories are public. Those 64 names feed the second-opinion conflict check; Call B keeps the 18 described companies, as specified.
