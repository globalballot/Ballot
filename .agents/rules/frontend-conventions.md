---
trigger: glob
globs: "*.ts, *.tsx, *.css"
description: "Frontend conventions for Next.js App Router, Tailwind CSS, accessibility, and timezone handling."
---
# Frontend & UI Conventions
1. Default to React Server Components; add `"use client"` only for interactive forms, countdown timers, and auth widgets.
2. Use semantic HTML (`main`, `nav`, `article`, `fieldset`, `legend`) and visible `<label>` elements on all form controls for WCAG accessibility.
3. All poll deadlines must be received as ISO-8601 UTC strings and formatted in the browser using `Intl.DateTimeFormat` so global users see accurate local times.
4. Keep bundles minimal: prefer native `fetch`, Tailwind utility classes, and lightweight icons (`lucide-react`) over heavy UI component libraries.
5. Validate all external inputs and route params with `zod` schemas located in `src/lib/validators/`.
