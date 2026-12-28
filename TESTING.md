# Testing protocol: website and web portal

This covers the marketing site (`/`, `/support`, `/privacy`, `/terms`) and the officer web portal (`/portal`).
Follow it for every change, whether a person or an AI agent made it.

## 1. The checks, in order

Run all of these before you commit. Stop and fix at the first one that fails.

1. **Types.** `npx tsc --noEmit -p .` Nothing should come back.
2. **Build.** `npm run build`. It must say "Compiled successfully" with no errors.
3. **End-to-end tests.** `npm run test:e2e`.
   - These are Playwright tests in `e2e/`, run at three screen sizes: desktop 1440×900, laptop 1280×800 and phone (Pixel 7).
   - The first run needs a browser: `npx playwright install chromium`.
   - The tests build their own copy of the site into `.next-e2e` and serve it on port 3210, so they never clash with `npm run dev`.
   - They blank the Supabase settings, so the portal runs on its sample data. They never sign in or touch the real database.
   - `npm run test:e2e:ui` opens Playwright's window to watch or debug a test.
4. **Look at it.** Tests catch breakage, not ugliness. Open every page you changed at these sizes:
   - **Desktop and laptop:** 1440×900 and 1280×800.
   - **Phones:** 390 wide and 375×667 (iPhone SE).
   - **Portal:** check it in both Light and Dark (the switch is at the bottom of its sidebar).

   For anything that moves (hovers, tabs, scrolling), watch it happen as well as checking the end state.
   **Scroll it in Safari too**, not only Chrome. Blends, masks and big soft shadows that Chrome shrugs off can bring Safari to a crawl.

## 2. What the tests already cover

**Site (`e2e/site.spec.ts`):**
- The home page loads with no errors and no sideways scrolling.
- On a computer every one-screen section (`.cr-page`) fits one screen. Bands (`.cr-band`: Highlights, Officers, Setup, FAQ) are as tall as their content.
- The nav's Web portal link opens the portal.
- Officers: the web portal tile and four tools from the app, and the Pause button stops the recordings.
- Setup has three numbered steps, each with its screen (one green card on a computer, a card per step on a phone), and picking a step holds it.
- The FAQ opens and closes.
- Nothing on the home page is called new and no version number shows (4.0 is the first public version).
- The CR watermark is on the first section only.
- The web portal tile steps through its pages.
- Support, privacy and terms load.
- The cover shows two phones from the 3D model with nothing floating over them, and the recordings play inside the 3D frame.
- The big phones stand on a still reflection (no live mirror, no blend), recordings play only while on screen, and the setup ring rests until its section is on screen.
- The cover's two phones turn gently towards the pointer while it is over them (the front one more), and settle back when it moves off them.
- On a fresh visit, the opening screen is plain, like the app's launch screen: the logo standing still in the middle of flat Emerald, nothing moving, then the page.
- Every home page section after the cover starts with an eyebrow.
- Terms and Privacy read like the company documents: the running header, particulars with the last-updated date, the notice, “Section 1” headings, and contents links that all land.
- The policies match the app: Off, Medium and Max; no fee placeholder; deletion under Profile › Privacy and safety.
- The copy rules below hold on every page tested.
- Pictures are sharp: the cover phones, the phone frames, the recordings and the portal pages have at least as many pixels as the screen shows; on a 3x phone the Highlights cards and the setup screens load their 3x files, and a 1x computer loads the smaller ones.
- Scrolling stays light: section backgrounds use no blending or masks (Safari can barely scroll past those), fades give their layer back once the page is at rest, recordings start only when the page is still, and the map's labels aren't drawn until a school is pointed at.
- The nav takes the colour of the section under it.
- Loading: each page preloads its first screen's fonts, the opening screen needs no files of its own, and files in `public/` are cached for a while.

**Phones and tablets (`e2e/mobile.spec.ts`):**
- The menu closes on a tap outside it and on a link, and fits the screen with its button showing.
- In the waiting room, Return goes to the next field and sends from Phone; on a tablet the four fields sit two by two.
- The feature and security buttons' labels are centred and fit; the roles phones are a readable size; the Needs attention screen stays inside its tile.

**Portal (`e2e/portal.spec.ts`):**
- Every page loads in Light and in Dark with no errors and no sideways scrolling.
- No page mentions "Admin mode".
- A voucher opens and goes back to the list.
- A security log entry opens the captured screen, and Mark reviewed works.
- The theme choice is remembered.
- Phones get the computers-only note instead of the portal.
- The roles grid shows the app’s ten powers, and a role with Admin shows the rest as “Comes with Admin”.
- An open Medium poll shows only how many voted; an anonymous poll names no one, in the page or its CSV.
- Role pickers never offer the top role or a role above yours; Suspend leaves out you and the top-role holder.
- A required voucher lists only the people on it.

**Portal against a fake Supabase (`e2e/portal-live.spec.ts`):**
- Runs on its own build on port 3211 (the sample is on 3210), pointed at `https://e2e-fake.supabase.co`.
- `e2e/fixtures/backend.ts` answers every table, function and storage call inside the browser from the fixture org in `e2e/fixtures/org.ts`, and records what was sent.
- Each test plants a signed-in session for one fixture member.
- A select naming a column a migration removed (or one a migration hasn’t added yet) gets a 400, as the real database answers.
- Sends at most 1,000 rows per answer, as Supabase does, so a read that forgets to ask for the rest shows up as a wrong count.
- A big org: every reply past row 1,000 counts, a long list draws every row, and names on screen don’t ask the site for their pages.
- A change reads back only the tables it touches, and a refused one goes back to what the server has.
- Covers the three access states, and checks the select lists and function calls the portal sends, the server’s waiting counts, and that a refusal is shown and the real state comes back.

## 3. Adding tests

- **New features:** every new page, button that changes something, or interaction gets a test in `e2e/`.
- **Bug fixes:** a fix gets a test that would have caught the bug.
- **Finding elements:**
  - Use roles and visible text (`getByRole("button", { name: "Mark reviewed" })`) before CSS classes.
  - Use a class only when there is no text, such as a thumbnail.
- **Shared helpers** (`e2e/helpers.ts`):
  - `watchErrors(page)`: fails the test on any page or console error.
  - `expectNoSideScroll(page)`: the page must not be wider than the screen.
  - `expectCopyRules(page)`: checks the copy rules below.
- **Skip by device, never delete:**
  - Hover tests are computer-only: `test.skip(isMobile, …)`.
  - Portal tests skip phones, because the portal is off on phones.
- **Waiting:** never wait a fixed time when you can wait for something on screen instead (`await expect(x).toBeVisible()`).

## 4. Testing the portal with real data (signed in)

The automated tests use sample data. To check live mode by hand:

1. Run `npm run dev`. It reads the real project's publishable key from `.env.local` or `.env.production`.
2. Open `http://localhost:3000/portal` and sign in with an officer test account, never a real member's.
3. **Read freely.** Every page, every tab and every drawer is safe to open.
4. **Change only test data.** Anything that writes, such as Mark reviewed, roles, suspensions, attendance or excuses, goes straight to the production database through the app's own functions. Only do it in a throw-away test org.
5. **Check the three access states:**
   - Signed out shows the sign-in screen.
   - Signed in without officer access shows "Can't open the portal".
   - Signed in as an officer shows the portal.
6. **Simulated states:** to check a state you can't easily reach (no org, a refused change), use Playwright's `page.route("**/*.supabase.co/**", …)` to return fake rows. Build with a fake `NEXT_PUBLIC_SUPABASE_URL` and plant a session under `localStorage["cr-portal-auth"]`.

## 5. Rules for any change

1. **Database:**
   - Changes to the Supabase database (tables, policies, functions, storage rules, migrations) are Samay's responsibility. Samay runs them, or Claude runs them through the Supabase MCP with Samay's explicit permission for that change.
   - Code may call the app's existing functions; it must not need new ones without asking.
   - Only the publishable key ever goes in the site, never the secret or service-role key.
2. **Merge before writing:**
   - Someone else may have edited a file since you last saw it.
   - Read its current version and build your change on top. Never overwrite someone else's work.
3. **Brand kit only** (the Chapter Room Brand Guide, December 2026, the same look as the Instagram posts and App Store graphics):
   - Colours: cream #F6F2E9, sage #87A787, emerald #123A2E, the green ground #1F3D31 → #0C1913 → #030605, and the tier ramp (#DFE7D7, #C6D6C1, #ACC5AB, #93B295, #7A9F80). On ivory, the accent is sage #4E7A54 for contrast. Brick is for app alerts only and never appears on the site.
   - Grounds: the green (`cr-g-emerald`) and ivory (`cr-g-ivory`) grounds carry the kit's corner grid, faint CR watermark and grain; the night ground (`cr-g-black`) is the bottom of the green. Cards are cream at about 5% with a 1.5px border at about 9%. No new colours, no extra glows, no gradients on cards.
   - The portal keeps the app's neutral greys.
   - Phones are the 3D iPhone model (`/kit/phone/`), never a drawn frame. Recordings come from the current build on the demo org; keep older clips that show “dues”, Greek-life words or a real organization off the page.
   - Terms and Privacy are laid out like the company's PDF documents (`components/LegalPage.tsx`, `app/legal.css`): Latin Modern Roman, “Section 1” headings, a particulars table and a notice.
4. **Section backgrounds:** two neighbouring sections on the home page never share a ground, on computers or on phones. Phones hide some sections, so check both (the order is in `app/page.tsx`).
5. **Copy:**
   - Write for every kind of student org, with no Greek-life words.
   - Say "membership fees", never "dues".
   - The portal never says "Admin mode".
   - Use curly apostrophes (’) in visible text.
6. **Approval:** don't ship visible changes nobody asked for. Show them first.
7. **Pushing:** push only when Liam says to.

## 6. Before you hand a change back

- [ ] The types check, the build and `npm run test:e2e` are all clean.
- [ ] You looked at every page you changed at desktop, laptop and phone sizes, and for the portal in Light and Dark.
- [ ] No sideways scrolling, no console errors, and nothing cut off or overlapping.
- [ ] Copy and colour rules hold.
- [ ] New behaviour has a test.
