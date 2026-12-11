---
name: "unslop"
description: "Use when the user asks to unslop, polish, clean up or redesign a screen (e.g. a screen of AB5 Hub, edited directly in this repository) so it stops looking AI-generated: gradients, glows, emoji labels, uppercase tracked labels, uneven spacing."
license: CC-BY-4.0
---

# Unslop

unslop was created by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), who started the Unslopping series on X. It is licensed under CC BY 4.0, so keep this credit in any copy or adaptation.

**This is an adapted copy.** Changes from the original: the references `signs.md` and `tokens.md` are inlined as Appendix A and B; the story-video section and the `snapshot.mjs` / `story.mjs` scripts are removed (they are not bundled here); the `visuals.md`, `refs.md`, `effects.md`, `rtl.md` and `cjk.md` references are not included (see the source repo if needed); a section on applying the skill to AB5 Hub directly in its repository (Claude Code) was added, with the project's direction and color roles.

Vibecoded UI fails in the same predictable ways. Every surface glows, every label has an emoji, spacing is whatever the model typed that day, and the copy shouts. Unslopping fixes the craft and keeps the product. The features, content and order of sections stay. What changes is that every size, color, word and image becomes deliberate.

Removing slop is only half the job. A screen that is clean but could belong to any product is the next template. Every run ends with a screen that only this product could have.

The difference between slop and craft is where the richness goes. Slop spreads color and effects over the chrome, the backgrounds, buttons, borders and labels. Craft keeps the chrome quiet and puts the richness into one or two moments of content that people remember, like a rendered object, a beautiful chart or an image from the product's world.

Work like a designer doing a redline pass, one layer at a time, across the whole screen.

## Using it on AB5 Hub (Claude Code, direto no repositório)

AB5 Hub vive no repositório `AB5Lucas/ab5`, sincronizado com o Lovable: tudo que sobe no `main` aparece no editor do Lovable sozinho. Siga o `CLAUDE.md` e o `AGENTS.md` da raiz.

- **Nunca use o agente do Lovable** (`send_message`, `create_draft` ou similares): gasta créditos. Todas as mudanças são feitas editando os arquivos aqui.
- Stack: TanStack Start (React 19), Tailwind 4, shadcn/Radix. Tokens de tema em `src/styles.css` (`:root` e `.dark`); páginas em `src/routes/_authenticated/`; componentes de dashboard em `src/components/overview/`.

1. **Antes de editar**, rode `git pull --rebase origin main`.
2. **Olhe a tela.** Leia a rota e os componentes que ela usa. Se conseguir rodar o app ou ver a prévia (https://id-preview--0516d122-8bf6-45e1-98e5-768bcd4f3b69.lovable.app, exige login), faça isso para julgar o que o usuário vê.
3. **Diagnóstico e direção** como descrito abaixo; mostre ao usuário e espere o ok antes de editar.
4. **Escopo.** Mexa só na tela pedida. Componentes compartilhados (`src/components/overview/*`, `src/styles.css`, `src/components/ui/*`) são usados por outros módulos: para mudar só uma tela, use uma classe de escopo no contêiner da página (ex.: `.plan-dash`) com tokens e overrides próprios, ou uma prop opcional que mantém o comportamento atual como padrão. Mudanças globais só quando o usuário pedir.
5. **Só apresentação.** Nunca altere cálculos, consultas, dados, permissões ou regras de negócio durante um unslop.
6. **Verifique**: `bunx tsc --noEmit` sem erros novos e `bunx vitest run` sem falhas novas. Rode a checklist abaixo.
7. **Commit e push direto no `main`** (sem PR, salvo pedido; nunca force push, rebase, amend ou squash de commits já enviados). A mudança aparece no preview do Lovable em 1 a 3 minutos; o site publicado só muda quando o usuário pedir para publicar (`mcp__Lovable__deploy_project`, não gasta crédito).
8. **Relate** a direção, o que mudou em cada passada e o que ficou como sugestão.

### Direção do AB5 Hub (já definida)

AB5 Hub é uma ferramenta interna de operação (obras, equipes, custos, faturamento) usada o dia inteiro: trate como app/dashboard, com superfícies em grafite quase neutro, navegação densa e uniforme, números num formato só (moeda pt-BR, algarismos tabulares). Textos da interface em português.

- **Produto:** sistema interno da AB5 para programar equipes, acompanhar obras e fechar custos e faturamento, usado pela administração e pelos coordenadores.
- **Caráter:** firme, exato, de canteiro.
- **Mundo:** obra industrial, com aço galvanizado, andaime, prancheta de RDO e faixa de sinalização.
- **Momentos:** o gráfico principal de cada dashboard e as ilustrações próprias (andaime, esteira, contêiner, mapa). Ficam, mas animam uma vez ao abrir, sem loop.
- **Assinatura:** títulos de página em Barlow Condensed (letreiro de obra). É o único lugar da fonte condensada.

### Papéis de cor (regra 60-30-10)

| Cor | Papel | Onde |
|---|---|---|
| Grafite e neutros | Estrutura (cerca de 60% + 30%) | Fundos, menu, texto, botão principal |
| Vermelho AB5 `oklch(0.52 0.21 27)` | Marca | Logo e item ativo do menu |
| Amarelo sinalização `oklch(0.84 0.16 88)` (≈ #F5C21B) | Foco, no máximo cerca de 10% | Mês ou período atual nos gráficos, série principal, filtro ou período ativo, linha selecionada, número-chave da tela |
| Vermelho de alerta | Problema | Vencido, erro, pendência |
| Verde | Bom | Margem positiva, concluído |
| Laranja `oklch(0.7 0.17 50)` (≈ #E8732C) | Atenção | A vencer, aguardando |

- Texto sobre o amarelo é sempre grafite escuro (texto branco não passa no contraste). Sobre fundo claro, o amarelo nunca é cor de texto: use como preenchimento ou marca.
- 10% é teto, não meta. Uma tela de tabela pode ter 2%. Se o amarelo aparecer em todo card, borda e ícone, ele perde a função.
- Amarelo e laranja nunca se confundem: amarelo é foco, laranja é atenção.

## What good looks like

- **One bright element.** Each screen has one polished thing that carries the color and the craft, a rendered object, a painted scene or a rich chart. Everything around it is quiet, so it reads instantly.
- **Quiet chrome.** Navigation, buttons and text use the tinted neutrals and one accent. Nothing glows, nothing competes with the bright element.
- **A clear idea.** You can say in one sentence what the visual shows and why it belongs to this product.
- **Text on calm space.** The headline sits on a part of the image or layout that was left empty for it, short and specific, with one primary and one secondary action and nothing stacked under them.
- **Real product, real material.** Previews look like the real app with plausible data, and objects look like real things with weight, light and shadow.

## Run it

1. **Look at the screen.** Find the files that render it. If you can see the running app or a screenshot, do it, so you judge what people see and not only the code. Only a screenshot? Rebuild the screen as one static HTML file first, matching it closely, and treat that as the original.
2. **Audit.** Go through Appendix A and list every sign you find, one line each with where it lives.
3. **Decide how much to change.** Read the audit honestly before planning anything.
   - **Heavy slop**, many signs across color, type, icons and copy. Run the full process below.
   - **Light slop**, a screen that is mostly designed with a few signs left. Polish mode. Fix only what the audit found, take the direction from the existing brand instead of inventing a new one, and keep the palette, type, layout and visual. Bigger ideas go into the report as suggestions, not changes.
   - **No slop.** Say so plainly and suggest two or three small refinements at most, with exact values. Apply them only if the user agrees, and stop there. Never change a good screen just to make it different.
4. **Set the direction and stop.** Write the five lines described below. Show the audit and the direction to the user and wait for their answer before editing, since changing the direction later means redoing everything. If you have a tool for asking the user questions, ask through it, otherwise ask in plain text and stop. Skip the wait only when the user already said to just do it.
5. **Fix in nine passes, in order.** Finish a pass across the whole screen before starting the next. When nearly every line changes, plan the passes in order and then write the new screen in one go, as long as every pass is applied. Spacing comes first because everything else reads differently once the rhythm is right. Copy comes before type and layout because the length of the headline decides its size and where it sits. Visuals and motion come last because they should fit a screen that already works without them.
6. **Check.** Run the checklist at the end of this file, render again and compare with the audit list. Anything still on the list gets fixed.
7. **Report** the direction, a few lines per pass about what changed, and any image prompt you wrote.

Keep a run quick. Render the screen to check it at most three times.

Exact values for every pass live in Appendix B.

## Direction

Before touching anything, write five short lines. Derive them from what the page says the product does and who it is for. Never from what is trending.

- **Product.** What it does and for whom, in one plain sentence.
- **Character.** Two or three concrete words, like `calm, exact, a little warm` or `fast, technical, playful`. Words like clean, modern, sleek, minimal and premium are not allowed, because they describe every template.
- **World.** The place or material the product naturally belongs to. A note app lives near paper and ink, a monitoring tool near instruments and night shifts, a travel app near maps and window light. This world sets the tint of the neutrals, the accent and the visual.
- **Moments.** One or two places where the screen gets rich color, material and detail, chosen from what the product shows. A rendered card or device inside the preview, a chart whose colors each mean a series, an object from the world placed next to the content. Write what they are.
- **Signature.** One small detail only this product would have, used consistently. A live status dot for a monitoring tool, keycaps for a developer tool, hand drawn underlines for a teaching app, a route line for a delivery app. One detail, not five.

The examples here only show the shape of an answer. Derive yours from the product in front of you, even when an example happens to fit.

If the product already has a real brand, like a logo file, a color or a typeface that is not slop, keep it and build the direction around it. A violet to blue gradient, sparkles and glow are slop even when they sit in the logo, so they do not count as brand unless the user says they do.

## 1. Spacing

- Everything sits on a 4px grid. Margins, paddings, gaps and fixed heights are multiples of 4, so 28 or 104 are fine even though they are not in the token list. A 2px step is fine for nudges inside small controls, and an odd value that exactly centers something stays.
- Same thing, same size. All rows in a list share one height and one gap, all cards in a row share one padding.
- Space shows grouping. Space inside a group is smaller than space between groups, so a list reads as one block and sections read as separate ones.
- Things line up. Icons sit in one column, labels start on one line, numbers align right in one column. Nothing is nudged off the line with a stray translate or odd margin.
- Padding follows density. Compact panels and sidebars around 16, cards 20 to 24, page edges 24 to 32.
- Navigation is the densest part of an app. Rows are 32 to 36 tall with 2 to 4 between them, icons in one column, labels on one line. A section label sits closer to its own items than to the section above it, like 24 above and 8 below. Measure the sidebar after the pass, it is where spacing breaks most often.
- Remove one-off values that break the rhythm, like `mt-[13px]` or `py-[11px]`, and replace them with steps from the scale.

## 2. Color

- Build from one neutral ramp, tinted toward the world from the direction. Pick graphite, warm or ink from the tokens, or tint your own the same way. Background, raised surfaces, borders and text all come from that ramp.
- In apps and dashboards the backgrounds, surfaces, borders and text stay neutral, the graphite ramp or something just as grey. People look at them for hours and the content has to carry the color. A screen whose background reads as orange, brown, blue or green has gone too far. The world shows in the accent, the charts and the moments, not in the surfaces. Landing pages can tint their surfaces further toward the world.
- Three text roles, primary, secondary and muted. Not ten slightly different lavenders.
- In the chrome, one accent, used rarely. It marks the primary action, the selection or the one number that matters.
- The moments from the direction are the exception. Inside them color can be rich, several hues in a chart, a rendered object with real materials, an image with its own light, as long as it stays inside the world and each color means something.
- If the brand has a real color, it becomes the accent and leaves the surfaces. If there is no real brand color, take the accent from the world.
- Accent with text on it reaches 4.5 to 1 contrast. If it does not, darken it or put dark text on it. Accent used as text or ink on a light surface needs the same contrast, so use a darker shade of it there.
- On dark themes the primary button can be an off white from the ramp with dark text, and the accent can live in a smaller place like the selection or a key figure.
- Semantic colors only carry meaning, like green for a good change and red for an error, and they are toned down to sit inside the palette.
- Remove hue gradients on surfaces, gradient text, colored glows and colored shadows, radial color washes and blobs behind content, and neon borders.
- Borders are quiet hairlines, the text color of the ramp at 6 to 10% opacity.
- On dark themes depth comes from surface steps and hairlines, not from shadows. On light themes shadows are neutral, soft and small.
- A gradient is allowed only as a small tone shift inside one neutral, like an active row going from #2b2b2b to #1f1f1f. Never from one hue to another.

## 3. Icons

- Every emoji used as an icon or as decoration in a label becomes a line icon from one set. Use the set the project already has, otherwise lucide.
- One size and one stroke everywhere, 16 or 18px with a 1.5 stroke.
- Icons take the color of their text role, usually secondary or muted. They never get their own colors.
- The icon box has the same width in every row and the gap to the label is fixed, 8 or 10, so labels align.
- Drop icons that add nothing, like an emoji in every card title or before every section label. Categories that need color get a small status dot.

## 4. Copy

- Headlines say what the product does for whom, in plain words, so they could not fit another product. Use the facts already on the page and do not invent new ones.
- No exclamation marks in interface text, and never `!!`.
- No greeting headlines like `Welcome back, Damir! 👋`. The title names the context, like the page name or the period, for example `October 2026`.
- Short labels. `Search`, not `Search anything...`.
- A change says what it compares to, like `+12% vs last month` or `3 fewer vs last month`.
- Headlines, subheads, labels, buttons and captions end without a period. Only paragraphs of several sentences keep their periods.
- No hype words like supercharge, seamless, unlock, magic, revolutionize or game-changing, and no `AI-powered` on everything.
- Claims that cannot be checked become quiet and specific if the user confirms they are real, and are removed otherwise. Ask, and list them in the report.
- Mock data looks real, with plausible numbers and names, never `[X]` or `123,456`.
- Badges like `PRO`, `New ✨` or `Beta 🚀` go away unless the product really needs them, and then they are quiet text.

## 5. Type

- Choose type for the character in the direction, from the families in the tokens. Keep the project's font when it is part of a real brand. A default like Inter that nobody chose may be swapped when another family fits the character better. One family for the interface, plus at most one partner, a mono for figures and meta or a display face for large headlines.
- A few sizes from a scale and two weights, 400 and 500, with 600 at most for rare emphasis. No 700 to 900 headings, no gradient text.
- Hierarchy comes from size and color, not from weight.
- Sentence case everywhere. Labels like `NAVIGATION` or `PAID THIS MONTH` with wide tracking become `Navigation` and `Paid this month`.
- Small text never gets negative letter spacing. Tight tracking is only for large display text.
- Numbers use `tabular-nums` and one format across the screen.
- No italic for emphasis.

## 6. Layout

- Keep the sections and their order. Inside a section, alignment and proportions may change when that makes the screen clearer.
- Apps and dashboards keep real app proportions. The shell fills the viewport, a sidebar of 240 to 280 and fluid content, usually capped around 1440 to 1600 wide, and the page is as long as its content. Never shrink an app into a narrow centered column.
- The strongest landing hero is a scene: one image fills the hero edge to edge, its subject on one side, the headline on the calm empty part, with the product view rising from the bottom edge. Without a scene, use an asymmetric split, or text over a large product view below it. Everything stacked and centered is the template default.
- Long headlines align left. Centered text works for one or two short lines.
- One primary action and at most one secondary action next to it.
- Navigation stays quiet. Logo, the existing links, one button. On small screens the links collapse into one menu button.
- Compose the first screen as a whole, without a dead empty band.
- On small screens everything stacks in reading order. A dense preview gets simpler on mobile, with fewer rows and columns, instead of being zoomed down. No text in it goes below 11px.

## 7. Details

- Nested radius. An inner radius equals the outer radius minus the padding between them, never less than 4. Controls 8 to 10, cards 12 to 16, panels 14 to 20. Not everything is a pill.
- Counts and meta become quiet text, often mono and muted, instead of glowing pills.
- Keyboard shortcuts become small keycaps.
- Charts sit on a muted grid with muted mono labels. No rainbow bars inside one series, no glowing bars, no uppercase day labels.
- Charts have a hierarchy. One main chart is clearly the biggest thing on the screen. Anything else that shows data is smaller and different in kind, like a ranked list with thin bars or a short table.
- One accent per chart. The thing that matters gets the accent, everything else sits in neutral steps of the ramp. Several hues only when the chart really has to tell series apart.
- Stat cards are numbers. A label, a big figure and a change with what it compares to. No sparklines, tallies, mini bars or icons added to fill them.
- Vary the sizes. Give the grid a rhythm, like three or four compact stats in a row above one wide chart, or a wide chart next to a narrow list.
- Pick the chart type for the data. A trend is a line, a comparison is bars, a share is one stacked bar or a list with bars, a single goal is a progress bar.
- The active state is a small surface step with a hairline highlight, not a gradient with a glow.
- Hover and focus states exist and stay inside the palette. A visible focus ring for keyboard users.
- The logo is the product name in the main family, plus a simple mark if there is one. No gradient wordmark and no sparkle tile.
- The signature detail from the direction appears where it belongs and nowhere else.

## 8. Visuals

- Decorative filler goes. Glossy blobs, orbs, nebulas, floating cubes, glowing grids, holographic brains and robots say nothing about the product.
- Dashboards and app screens almost never need generated images. Their moments come from the product itself: a chart drawn with care, figures set beautifully, real content, a status that feels alive.
- A landing hero gets a visual that shows something true: a scene from the world in the direction, or a preview built in code of what the page already promises, with plausible data.
- If you cannot generate an image, build what you can in code, write the prompts for the rest and leave empty slots of the right size.

## 9. Motion

- Remove motion that loops for no reason, like `animate-pulse` or `animate-ping` on things that are not live, shimmer on headings, breathing glows, floating elements and parallax.
- Remove `transition-all`, bouncy springs, `hover:scale` on cards and anything that moves more than a few pixels on hover.
- Keep motion that explains something. A hover is a quick color or surface change, a press is a tiny scale down, a menu fades and rises a few pixels, a changed number tweens.
- Transition color, background, border, opacity and transform, and name them, like `transition-colors`. Never animate width, height, top, left, margins or large blurs.
- One easing curve and a few durations across the screen, from the tokens.
- At most one entrance on load, a short fade and rise for the main content with a small stagger.

## Do not

- Do not rename the product. Keep a real logo as it is. When the logo itself is slop, redraw it flat: the wordmark alone in the new type, or a simple glyph in one solid color.
- Do not change what the product is. Keep its features, content and the order of sections unless the user asks for more.
- Do not replace removed decoration with new decoration, and do not swap one trend for another like glass, grain, noise, neon or bento grids.
- Do not invent features, claims or data.
- Do not fall back to the same look for every product. The direction decides the palette tint, type and visual, not habit.

## Checklist

- [ ] The direction is written and every pass follows it
- [ ] Every spacing value is on the 4px scale and equal things have equal sizes
- [ ] Icons, labels and numbers each sit in one aligned column
- [ ] One tinted neutral ramp, three text roles, one accent with enough contrast
- [ ] No hue gradients, gradient text, glows, colored shadows or color blobs
- [ ] No emoji left in the interface
- [ ] One icon set at one size and stroke
- [ ] Type chosen for the character, weights 400 to 600, no uppercase tracked labels, no italic, no negative tracking on small text
- [ ] No exclamation marks, no trailing periods on short strings, no greeting headline, no unverified claims
- [ ] Numbers in one format with tabular figures
- [ ] Nested radii add up
- [ ] Table row states read apart: header, value in use, selection and keyboard focus are each recognizable
- [ ] Buttons share the control radius
- [ ] A hero has a real visual or a product preview with at least one moment, never filler and never a labeled placeholder
- [ ] The first screen is composed as a whole with no dead empty band
- [ ] No looping or bouncy motion, one easing curve, no animated layout properties
- [ ] Template check. If you swapped the product name for another product's, would the screen still fit? If yes, push the direction harder in the copy, the visual and the signature detail
- [ ] (AB5 Hub) No calculation, data, permission or business rule changed; only presentation

## Appendix A — Signs of slop

Go through every group and note each sign you find with where it lives. Each line pairs the sign with its fix.

### Surfaces and color

- Purple to blue or violet to pink gradients on backgrounds, cards, buttons or the active nav item → one neutral surface, accent only where it means something
- Gradient text in headings, numbers or the logo → solid primary text color
- Colored glows, like `shadow-[0_0_20px_rgba(139,92,246,0.5)]`, `drop-shadow` on emoji or glowing pills → remove, depth from surface steps and hairlines
- Radial color washes or blurred blobs behind content → remove
- Neon or high contrast colored borders → hairline at 6 to 10% opacity
- Many near identical tints of the same hue for text → three text roles from one neutral ramp
- Every element highlighted, so nothing stands out → one accent used once or twice per screen
- Glass cards with a white inner highlight and a colored shadow → plain raised surface with a hairline

### Type

- Headings at weight 800 or 900 → 400 to 500 and size for hierarchy
- Uppercase labels with wide tracking → sentence case at normal or slightly open tracking
- Too many sizes and weights on one screen → a few sizes from the scale, weights 400 and 500
- Numbers in mixed formats → one format, tabular figures
- Negative letter spacing on small text → zero or slightly positive
- Italic used for emphasis → color or weight instead

### Icons

- Emoji as nav icons, label decoration or status → one line icon set or nothing
- Emoji inside pills and counts → plain number
- Icons in many sizes and colors → one size, one stroke, text role color
- Icons nudged off the column → same icon box width in every row
- A sparkle ✨ for anything AI → remove or use a plain icon only where it explains something

### Spacing

- Arbitrary values, like `mt-[13px]`, `ml-[7px]`, `h-[31px]` → steps on the 4px scale
- Rows in one list with different heights or gaps → one height, one gap
- Groups that sit closer to their neighbours than to their own items → smaller gaps inside groups, bigger between them
- Uneven padding inside sibling cards → one padding
- Big empty gaps above a section and cramped space below it → balanced rhythm

### Copy

- Greeting headlines → the page or period as the title
- Exclamation marks and `!!` → plain statement
- Changes without a reference → `+12% vs last month`
- Wordy placeholders → `Search`
- Hype words → what the thing actually does
- Trailing periods on labels and buttons → none
- Fake looking data → plausible numbers

### Components

- Glowing pills for counts, plans, shortcuts or status → quiet mono text or a keycap
- `PRO`, `New ✨`, `Beta 🚀` badges everywhere → remove or one quiet text badge
- Every element a full pill → radius by size, nested radius math
- Charts with rainbow bars, glowing bars, pill shaped bars or uppercase day labels → one or two series, muted grid and mono labels, one highlight color
- Every chart in several shades of the accent, so nothing leads → neutral steps with the accent only on the one thing that matters
- Sparklines, tallies or mini bars added to every stat card → the number, its label and its change
- Equal cards side by side, each with the same chart or layout → one main chart, compact stats, varied widths
- Logo as a gradient tile with a sparkle or a glossy orb → product name as text plus a simple flat mark

### Landing pages and heroes

- A pill badge above the headline → remove, or a quiet text link if it is real news
- A headline that could fit any product → say what the product does for whom
- Gradient or shimmer on the headline → solid text
- Floating blobs, orbs, grids and glowing lines behind the hero → plain background or one real product visual
- Everything stacked and centered → an asymmetric split or text over a large product view
- Three or more buttons → one primary and at most one secondary action
- Unsourced social proof → ask if it is real, then make it quiet and specific or remove it
- Feature cards with an emoji, a bold title and a vague line each → fewer features, concrete copy, line icons or none

### Visuals

- Glossy 3D blobs, orbs or a purple nebula as the hero visual → the product itself or one concrete metaphor
- Stock robots, glowing brains or holograms for anything AI → remove, or show what the AI actually produces
- Text or fake buttons baked into an image → real text in the page
- A visual on every section → one visual where it helps

### Motion

- `animate-pulse`, `animate-ping` or breathing glows on things that are not live → static
- `transition-all` and `hover:scale` on cards and buttons → color or surface step on hover, a tiny scale down on press
- Bouncy springs and overshoot → one ease-out curve
- Everything flying in on load from different directions → one short fade and rise with a small stagger
- Animating width, height, top or left → transform and opacity

### Template look

These are not slop, but they are what a cleaned up screen falls back to when nobody made a decision.

- Pure grey page, Inter, white text and the old brand color on one button, on a product whose world is warm or bright → a ramp tinted toward the world and an accent from it
- A headline that would fit another product → say what this product does, with its own nouns
- Every product getting the same layout, type and palette → let the direction choose

## Appendix B — Tokens

Starting values for each pass. When the project already has a good system, keep its values and only fix how they are used.

### Spacing scale

4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96, 128

- Inside a control: 4 to 12
- Between related items, like rows in a list: 2 to 8
- Between groups: 12 to 24
- Between sections: 32 to 64, landing sections 80 to 128
- Row heights: 32 compact, 36 default, 40 to 44 touch

### App layout

- Sidebar 240 to 280 wide, content fluid with page padding 24 to 32, capped around 1440 to 1600.
- Top bar or page header 56 to 64 tall.
- Navigation rows 32 to 36, gap 2 to 4, section labels 24 above and 8 below.
- Stat cards in a row share one height, usually 3 or 4 per row, numbers only.
- The main chart spans at least two thirds of the content width and is 280 to 360 tall. A second data block next to it is a list or table, narrower.

### Neutral ramps

For apps and dashboards use graphite, or a ramp just as grey, for every surface.

Dark — Graphite / Warm / Ink:
- Deepest surface: #0f0f10 / #12110f / #07080d
- Page background: #141415 / #161513 / #0b0d14
- Card: #19191b / #1c1a18 / #11141c
- Raised (active row, input): #232325 / #262421 / #1a1e28
- Hairline: primary text at 8%
- Primary text: #ededed / #efe9de / #eef0f5
- Secondary text: #a1a1a6 / #aaa398 / #a3a9b8
- Muted text and icons: #85858b / #8a847a / #7a8296

Light — Graphite / Warm / Ink:
- Page background: #fafafa / #f7f4ee / #f5f7fa
- Card: #ffffff / #fdfbf7 / #ffffff
- Raised: #f4f4f5 / #efe9df / #eceff4
- Hairline: primary text at 8%
- Primary text: #171717 / #1f1b16 / #111827
- Secondary text: #525252 / #5e554a / #4b5565
- Muted text and icons: #737373 / #7b7266 / #6b7487

Muted text is for meta and captions only. Semantic colors: positive #4cc38a dark, #16a34a light; negative #e5484d dark, #dc2626 light.

### Accent

- Keep a real brand color (AB5: red is the brand color, used sparingly for the logo and the active menu item; the focus accent is signal yellow, see the color roles above). A hue-to-hue glow gradient is slop, not a brand color.
- Text on the accent reaches 4.5 to 1 contrast.
- The accent covers a few percent of the screen: primary action, selection, one key figure.

### Buttons

- Hero buttons 44 to 48 tall, navigation buttons 32 to 36, padding 16 to 20 on the sides.
- Primary on light: primary text color as fill with white text, or the accent. Secondary: raised surface with a hairline.

### Type families

- Precise, technical, calm: Geist, Inter, IBM Plex Sans; partner Geist Mono, IBM Plex Mono, JetBrains Mono for figures and meta
- Warm, friendly, human: Instrument Sans, DM Sans, Figtree; partner Instrument Serif or Newsreader for hero headline only
- Editorial: Inter or Instrument Sans; partner Newsreader, Instrument Serif or Fraunces for headlines
- Playful, bold: Space Grotesk, Bricolage Grotesque; a mono for small labels

### Type scale

- Small labels, meta, counts: 12 / 16, weight 400, mono welcome
- Secondary text, captions: 13 to 14 / 20, 400
- Body, nav items: 14 to 15 / 20 to 22, 400 to 500
- Card figures: 28 to 32 / 1, 500, tabular
- Page title: 28 to 36 / 1.15, 400 to 500
- Hero headline: 56 to 72 desktop, 36 to 44 mobile / 1.02 to 1.08, 400 to 500

Letter spacing is 0 under 16px. Display text from 40px can go to -0.02em, from 56px to -0.03em.

### Radius

- Keycap, tag, small button: 4 to 6
- Row, input, button: 8 to 10
- Card: 12 to 16
- Panel or window: 14 to 20

Nested radius: inner = outer − padding, never below 4.

### Icons

lucide, 16 or 18px, stroke 1.5, muted or secondary text color, 8 to 10px gap to the label.

### Depth

- Dark: surface steps plus a hairline; active row can carry `inset 0 1px 0 rgba(255,255,255,0.12)`.
- Light: `0 1px 2px rgba(0,0,0,0.05)` for small things, `0 8px 24px rgba(0,0,0,0.06)` for floating ones.

### Motion

One easing curve: `cubic-bezier(0.22, 1, 0.36, 1)`. Hover, press, toggles 120 to 180ms; menus, popovers 160 to 220ms; entrances 300 to 500ms; stagger 40 to 60ms, at most six items. Rise 6 to 12px, press scale 0.97 to 0.98.

---

Adapted from unslop by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0. Keep this credit in copies and adaptations.
