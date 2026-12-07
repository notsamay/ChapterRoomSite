# Chapter Room website and web portal

Next.js 14 site for joinchapterroom.com, with the officer web portal at `/portal`.

Before handing back any change, follow `TESTING.md`. In short:

1. Run `npx tsc --noEmit -p .`
2. Run `npm run build`
3. Run `npm run test:e2e`
4. Look at what you changed at desktop, laptop and phone sizes. For the portal, look at it in Light and in Dark too.

Its "Rules for any change" section applies to every edit. The most important of those rules:

- Merge with the current file before writing.
- Database changes are Samay's responsibility (tables, policies, functions, storage rules, cron jobs, migrations). Samay runs them, or Claude runs them through the Supabase MCP with Samay's explicit permission for that change. Otherwise write the migration file and don't run it.
- Use brand colours only.
- Write for every student org, and say "membership fees", never "dues".
- Push only when asked.
