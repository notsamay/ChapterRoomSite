# Chapter Room website and web portal

Next.js 14 site for joinchapterroom.com, with the officer web portal at `/portal`.

Before handing back any change, follow `TESTING.md`. In short:

1. Run `npx tsc --noEmit -p .`
2. Run `npm run build`
3. Run `npm run test:e2e`
4. Look at what you changed at desktop, laptop and phone sizes. For the portal, look at it in Light and in Dark too.

Its "Rules for any change" section applies to every edit. The most important of those rules:

- Merge with the current file before writing.
- Database changes are Samay's responsibility: only Samay runs them (tables, policies, functions, storage rules, cron jobs, migrations). Write migration files for him and never run them yourself.
- Use brand colours only.
- Write for every student org, and say "membership fees", never "dues".
- Push only when asked.
