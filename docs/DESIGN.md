# User experience, visual research and discoverability

## Project design direction

Careplank — Healthcare appointments and care coordination.

Privacy-aware mobile coordination of appointments, shared records and communication using synthetic patient data. The platform supports workflows and does not make clinical decisions.

Use mobile-first, role-specific navigation and accessible primary workflows. Device capabilities: Secure storage, push, camera/microphone permissions, WebRTC local signaling, accessible mobile flows. Provide companion website/operations console where required by the product. Native interaction, permission prompts, offline draft status, and responsive web pages should support actual user tasks.

Roles: Patient, invited caregiver, clinician, clinic scheduler, records administrator, administrator.

- Research at least three relevant Awwwards/product examples and domain workflows in M1, document inspiration and decisions, create original identity, information architecture, states, typography, spacing, tokens and accessible prototype. Use realistic assets where appropriate with licensing and attribution. Prioritize user task completion and originality.
- Build responsive light/dark/system themes, keyboard-friendly controls, appropriate touch target sizes, visible focus, color-independent status and screen reader semantics. Use motion with purpose and reduced-motion alternatives. Add Three.js/3D or Lenis-style scroll only if it meaningfully communicates product behavior and respects accessibility/device capability. Do not place ornamental motion in critical transactions/tasks.
- Design loading, empty, validation, permission denied, 404, error, offline and reconnect behavior. Cache safe shell/public content, protect private data, distinguish pending offline drafts from confirmed server mutations, reconcile versioned updates and revalidate permissions, prices, deadlines, capacity and transaction state.
- Public web surfaces use meaningful headings, stable clean slugs, breadcrumbs where appropriate, real 404 status, canonical URLs, title/description, OG metadata, sitemap/robots and JSON-LD that matches visible content. Restrict private pages with authorization and noindex. Generate public-only llms.txt/llms-full.txt from accurate documentation.
- Use public/private cache headers, fingerprinted assets, ETags, negotiated gzip/Brotli, compression of images, byte budgets, pagination/virtualized lists where needed, scoped cache keys and invalidation after writes. Native apps measure launch and resource use; web measures Core Web Vitals and slow/network-failure states. Avoid shared cache leaks.
- At release capture actual consistent viewport screenshot grids in 2x2/3x3 layout for key role workflows, alt text, polished original logo, diagrams and setup. Include UI screenshots in README and wiki alongside actual test/benchmark evidence.

## Hospital visual system

The landing page and sign-in screens use a miniature hospital scene with fictional characters. The workspace uses matching illustrations in the navigation and care summary. Manrope is self-hosted under the included OFL. The scene is a responsive WebP with pointer-driven perspective. Reduced motion disables tilt, animated reveals and the syringe spray.

| Token | Color |
|---|---|
| Page | #F3F8FF |
| Surface | #FFFFFF |
| Ink and navigation | #102853 |
| Primary action | #195BE1 |
| Ice surface | #E8F2FF |
| Supporting text | #435B7B |

The homepage prioritizes one action, one image and plain-language capabilities. The care workspace groups counts in a single panel, gives the upcoming appointment priority, and presents providers as a compact list with reachable availability actions. The sidebar, status indicators, text scale and forms share light/dark/system tokens. Authenticated routes keep their existing role permissions.

The design references include patient-focused editorial composition and clear navigation from healthcare design work, the typography and layout curation at Siteinspire, and restrained contemporary art direction from Godly and other curated galleries. Careplank's artwork, composition and interface are original.

## Sources

- [Awwwards 3D gallery](https://www.awwwards.com/websites/3d/), including [CLAWFOLIO](https://www.awwwards.com/sites/clawfolio) and [LightOrigins](https://www.awwwards.com/sites/lightorigins)
- [Awwwards performance and usability guidance](https://www.awwwards.com/mobile-excellence-guidelines.pdf)
- [Awwwards offline PWA design](https://pwa-book.awwwards.com/chapter-6)
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- [Core Web Vitals](https://web.dev/articles/vitals)
- [Hunter Healthcare redesign](https://gordonstudio.co.uk/works/hunter-healthcare)
- [Godly website design gallery](https://godly.design/sites/)
- [Siteinspire design gallery](https://www.siteinspire.com/)
- [Land-book gallery overview](https://www.plusuidesign.com/resources/land-book/)
