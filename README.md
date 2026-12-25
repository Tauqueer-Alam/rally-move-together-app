# Rally

**[Open Rally in a browser](https://rally-move-together.vercel.app/)** · [Interview guide](docs/interview.md)

Rally is a mobile web app for beginners who want to move with friends on different schedules. Each move earns a trail step. Follow another person to earn two. At ten steps, the squad reaches a new peak. There is no daily deadline.

<p align="center">
  <img src="docs/onboarding.webp" width="24%" alt="Try changing who goes next to compare two steps with three">
  <img src="docs/today.webp" width="24%" alt="Today's suggested walk and the shared mountain trail">
  <img src="docs/ai-chat.webp" width="24%" alt="Rally AI suggests a two-minute desk stretch with a timer and follow-up replies">
  <img src="docs/challenge.webp" width="24%" alt="Two friends completing a shared challenge">
</p>

## Try the one-minute test

On a first visit, press **Next** and switch between **You again** and **A friend**. Two moves by the same person earn two steps. Passing the second turn to a friend earns three. The preview uses the live scoring rule and leaves your trail untouched.

The tour has **Back** and **Skip** controls. Pick **Edit profile → Replay introduction** to revisit it. Direct invitations open the join form immediately, and returning users can resume a workout without going through the tour. The interface respects reduced motion preferences.

Why keep time out of the score? A beginner who can spare one minute can contribute as much as someone with fifteen. In [the scoring test](tests/core.test.mjs), four activities and fifteen durations give each turn 60 possibilities. Testing both turn orders for each pair covers 7,200 cases. This verifies the scoring rule. How it affects motivation is still an open question.

## Run locally

Use **Node.js 24 or newer**. The core app runs without dependencies, sign-in or an API key. AI chat and the optional weekly reflection use Gemini.

```sh
node server.mjs
```

Open [Rally locally](http://127.0.0.1:4173). Windows users can also double-click **Start Rally.cmd**. Keep the server window open. A new browser starts on a private trail at 0/10. Save a move to earn your first step, or start a new squad to climb with friends.

## Try the optional Coach

Open **Coach** in the header. Choose your energy or type “I missed three days and have five minutes.” The plan updates as you type. Adjust your time, try another eligible activity or start the timer. When you finish, pick an optional effort rating, save the move and tap **See next plan**. You can also rate your most recent saved move under **Coach → My week**.

Coach estimates a duration on the device from up to five similar rated moves. A “Too hard” rating shortens the next suggestion down to a minimum of one minute. The weekly view includes total minutes and active days. The squad challenge reflects the current shared climb. Check-ins and ratings stay local, and clearing the ratings keeps your history. Coach does not change Today or the separate Ask Rally flow.

## Enable Gemini chat

1. Put `GEMINI_API_KEY` in a local `.env` next to `server.mjs` or set it in the service environment. Restart the server. Keep the key out of browser code, screenshots, submissions and version control. The default model is `gemini-3.1-flash-lite`. The optional `GEMINI_MODEL` setting accepts a compatible Gemini model name.
2. On **Today**, tap the assistant’s greeting to open the chat, or choose **2 min stretch** or **Plan my week** to send a request. You can also type “I have two minutes before an exam and need to stay seated” into **Message Rally**. Try **Make it shorter** and start the timer. You can also open **Coach → AI chat**. Only the user can start or save a move.
3. Try “Plan a week around my exams and remind me at 7 PM.” Review the seven days, change the time if needed, then choose **Save to My week**. The device stores the plan, start date and reminder settings. Open **Coach → My week** to start a move, change reminders or remove the schedule.
4. Try “Challenge a friend to a two-minute walk.” Gemini proposes a move. Pick a squadmate in Rally, review the time and confirm the invitation.

The browser sends the message, weekday and up to three recent exchanges to the Rally server for Gemini. Avoid personal details. Rally excludes profile data, ratings, invite codes and squad credentials from the AI request. Leaving the chat clears the browser transcript. Rally does not store chat text on the server. Provider processing and usage limits apply.

The server validates tool names, activities, durations and reminder times. Gemini can propose a move, week, reminder or challenge, open a report preview or reply with text. Review suggestions before confirming. My plan remains available when Gemini is slow or unavailable. The tests mock Google and do not require a key.

## Weekly reports and reminders

**Progress → Weekly report** shows a local summary of the last seven calendar days, including today. With no entries, try a clearly marked sample. **Generate AI report** sends the displayed totals and weekday to Gemini in a separate request. The totals include active days, minutes, counts per activity and counts by local time of day. Morning ends at noon and evening starts at 5 PM. No raw events, chat, names, ratings or squad IDs are included. Review the suggested week before saving it. The reflection disappears when you leave.

Rally shows a reminder inside the app on planned move days at or after the chosen local time. It skips rest days and matching moves you have already completed. Dismiss it for the day or turn it off in **Coach → My week**. For alerts outside Rally, download the [iCalendar](https://www.rfc-editor.org/rfc/rfc5545) file, import it and check the calendar’s alert settings. The file includes future activities with alerts at their start times. Imported events are independent copies. Edit or delete them in your calendar.

## Friend challenges

In **Squad**, choose **Challenge a friend**. The recipient can accept or decline. Each participant saves the same activity for at least the agreed time after acceptance. Both earn **Trail partners** under Progress. Only one pending or active challenge is allowed per pair, and ending it preserves earned steps. The squad can see challenge details and completion status. Like other moves, completion is self-reported.

For a rehearsal without a server, the **offline HTML copy** includes a fictional squad. Open **Squad → Try a sample invite**, accept and choose **Simulate friend’s move**. Complete your part to see the badge.

## Try it in two browsers

1. Choose **Squad → Start a squad**, enter a squad name and nickname, create the squad and copy the invite link.
2. Open the link on another phone or in a private window. Pick another nickname and join. Localhost invitations only work on the same computer.
3. In the first window, choose **Moves → Ask Rally → 2 min at my desk**. Start the guided stretch. To log a completed stretch, choose **See instructions & adjust time → I already did this**.
4. Before saving, choose **Leave a trail note**. Pick a message, choose **Halfway**, attach and save. Check the second window for the activity. An active squad checks for updates about every five seconds. Checks slow down during inactivity and pause after three minutes, during moves, in hidden tabs and while dialogs are open. Tap **Refresh squad** to check immediately.
5. In the second window, choose **Today → Swap → 1 min → Easy walk** and start. At 30 seconds, the note opens. Send a cheer, finish and save. The climb reaches three steps.
6. Choose **Story card** to download a 1080 × 1920 PNG or share through a supported device. The card omits names, messages and private codes. Reopen any card from **Progress**.

The newest note from a friend since your last saved move appears in your next timer. You can read earlier notes in the activity feed. The timer uses the note at the start of the session even if another member saves a move while you exercise.

## Tests and offline copy

```sh
pnpm install --frozen-lockfile
node --test tests/*.test.mjs
node scripts/portable.mjs
```

Install the Blob SDK for the cloud adapter tests. They use simulated storage and Gemini responses. The last command creates `submission/Rally-Offline.html` with all assets included. My plan, Ask Rally, practice challenges, weekly totals and PNG downloads work offline. Shared squads and Gemini require the server.

## Deploy on Vercel

1. Use Node 24. Run `vercel link` in the project folder and select the intended project. The root `vercel.json` serves `public/` and two server functions under `api/`.
2. Connect a **private** Vercel Blob store to production. Confirm `BLOB_READ_WRITE_TOKEN` is available to the functions. Keep the same store across releases to retain squads.
3. Set `GEMINI_API_KEY` as a sensitive production environment variable. Keep keys out of the static site and source archive. The local SQLite file and `.env` are excluded by `.vercelignore`.
4. Run `vercel deploy --prod` and open the public alias in a signed-out browser. Start a squad, join in a second browser and check that a move survives reload. Leave with both profiles to remove the test squad.

Production limits Gemini to 12 generations per public IP address and 60 across the deployment per UTC day. Requests count before contacting Gemini, even if the provider fails. A shared counter stores a daily keyed digest of the address. Each running instance also limits bursts to eight AI requests per address and twelve generations in total per minute, with up to three in flight. People on one Wi-Fi network may share an allowance. When AI is unavailable, try **Coach → My plan**. Monitor hosting, storage and Gemini usage before inviting a large group.

For self-hosting, run `node server.mjs` or the included Dockerfile. Set `HOST=0.0.0.0` and the host's assigned `PORT`. Mount persistent storage and set `DB_PATH=/data/rally.sqlite`. The container user needs write access. This alternative uses SQLite and per-process AI limits.

## Code map

| File | Responsibility |
| --- | --- |
| public/core.js | Activities, friend challenges, scoring, sample data and daily suggestions |
| public/insights.js | Seven-day totals, reminder timing and calendar export |
| public/planner.js | On-device text matching and checks for time and movement limits |
| public/coach.js | Personal duration model, comeback limits, weekly insights and squad challenges |
| public/chat.js | Temporary chat, follow-up prompts, timer and weekly schedule cards |
| gemini.mjs | Server-side Gemini requests, tool validation, budget and failure handling |
| public/story.js | Local story rendering and export fields |
| public/app.js | Screens, timer, local history, invitations and sync |
| public/style.css | Mobile layout, challenge palette and transitions |
| public/icons.js | Inline SVG icon set |
| server.mjs | Local static files and SQLite storage |
| service.mjs | Shared request validation, membership, scoring and rate limits |
| api/ and cloud.mjs | Vercel functions, private Blob storage and shared daily AI budget |
| tests/ | Behavior and HTTP integration tests |

## Data and access

Each squad has one private record. Any holder of an invitation can join until the six places fill. Members can see nicknames, avatars, moves, times, challenges, preset notes and cheers. Share codes only with trusted friends. Rally keeps the latest 300 shared moves and up to 60 closed challenges. The trail total continues across older moves.

Membership uses a random browser credential. Production stores its hash. Personal history, plans, ratings and preferences stay in the browser. There is no sign-in recovery or automatic membership expiry. **Squad → Leave this squad** removes your membership, moves, cheers and challenges from the shared record while keeping the climb total. The last person to leave deletes the squad. **Profile → Privacy & data → Clear this device** removes the local copy and all access on that browser. Leave squads first if you also want to remove your shared activity.

Ask Rally compares short text with 40 example phrases using TF-IDF and cosine similarity. It understands a limited vocabulary. A low match falls back to the daily suggestion or another eligible move. Check the result before starting. Ask Rally requests stay on this device.

Manrope is bundled under the [SIL Open Font License](public/assets/OFL.txt). Codex assisted with design, implementation and tests. OpenAI Image Generation produced the [original art](docs/art-prompts.md).
