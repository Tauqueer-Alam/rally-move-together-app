# Rally interview guide

[Open the live app](https://rally-move-together.vercel.app/). For a two-person walkthrough, choose **Squad → Start a squad**, enter a squad name and nickname, and open the invite in a private window. Use a different nickname there. Open **Squad → Leave this squad** in each window when you finish.

## Open with the one-minute test

**“What if the friend with the least time could contribute just as much?”** On the second screen of the introduction, select **You again** and then **A friend**. Show the score changing from two to three. The exercise and time stay the same. If you have already used this browser, choose **Edit profile → Replay introduction**.

Gemini can suggest a shorter move, but the score depends only on who went last. To demonstrate the rule from the source directory, run `node --test --test-name-pattern="one-minute test" tests/core.test.mjs`. The test tries 60 different moves and durations on each turn, both with and without a handoff. These are 7,200 software cases. A real pilot would be needed to learn whether the bonus helps beginners return.

## Walk through the app

Start with a concrete problem. Two friends can each spare five minutes, but they cannot find the same five minutes. Rally makes each friend’s activity set up the next turn.

- Open the trail. Every saved move contributes one step. Switching people contributes one extra step, whether the move lasted one minute or fifteen.
- On Today, tap **2 min stretch** beneath Rally’s greeting. When the assistant suggests a desk stretch, tap **Make it shorter**. Start the one-minute timer. Point out that Gemini proposes the move while you decide when to begin. A fresh visitor starts at 0/10.
- Try “Plan my week and remind me at 7 PM.” Show the editable time and the seven-day plan. Explain that reminders appear inside Rally. Users can import the calendar download for alerts outside the app.
- In **Squad → Challenge a friend**, invite the second member to stretch for a minute. Accept in the other window. Once both save a matching move, they earn Trail partners. For an offline rehearsal, the downloaded HTML includes **Try a sample invite** and a simulated partner.
- Open **Progress → Weekly report**. Review the totals before sharing them. With a new profile, use the sample week. Show one Gemini suggestion and review the proposed schedule.
- For a live demo, prepare a squad and a private browser window. In the first window log a completed move, attach a note for **Halfway** and save. In the other, start a one-minute walk. While the timer runs, explain the relay. At 30 seconds the note opens. Cheer back. Keep the first window on Today to see the cheer.
- Show **Progress → Share latest move**. This exports a story image without exposing an invite code. Point out the rolling week and shorter suggestions after a missed day.
- Close with a question to test. Does a turn bonus help both friends come back, or does it make them feel pressured?

## Be ready to explain the code

- **Why a separate Coach?** A beginner can still start a move in one tap. Coach is for someone who wants help choosing and wants the next suggestion to reflect what happened last time.
- **What does Coach learn?** My plan estimates a comfortable duration with distance-weighted nearest-neighbor regression. Of the last 40 ratings, it uses up to five close matches based on activity, time, energy and recency. The target shifts down for “Too hard” and up for “Too easy”. Those shifts are design assumptions. Time limits, a one-minute minimum and the three-minute comeback cap apply independently.
- **Why use Gemini?** It interprets requests and revisions like “same idea, but shorter”. A model call selects a function and proposes its arguments. The server checks them before Rally shows an action. Gemini can draft challenges and reminders. The user chooses the friend and confirms the action. Gemini cannot log activities or change a squad.
- **What does Gemini see?** In chat it gets the request, weekday and up to three recent exchanges. A separate weekly report sends only the previewed activity totals and weekday after consent. Ratings stay on this device. Gemini can make mistakes, and calls can time out or reach quota.
- **What makes the challenge fair?** The server checks membership and who received each invite. After acceptance, only new matching saves of sufficient length count. Retrying a save cannot fill another slot. The badge celebrates participation without changing the scoring rule.
- **How do I show learning quickly?** In Coach, open My week after a move is saved. Compare “Just right” with “Too hard” on that move. The next duration updates immediately. Show how to clear ratings while keeping completed moves.

- **Why a relay?** A leaderboard ranks people by effort. This rule gives friends a reason to switch turns, treats short and long moves equally and still lets a solo player finish.
- **What prevents double counting?** A workout receives an ID at start. A repeated save with that ID returns the original event. The server computes the score using the last saved member. If two people finish together, save order determines the bonus.
- **How does the timer survive refresh?** It saves an end time. Pause saves the remaining milliseconds. The screen recomputes the display from the clock. The user confirms completion.
- **How does Ask Rally work?** Codex helped write the app and OpenAI generated the art. The text matcher runs locally. It gives uncommon words like “desk” extra weight, compares the query with 40 examples and ranks the four moves using the two best matching examples for each. It checks explicit limits such as “no walking”. When the score is low, it falls back to preferences and history. A downside is limited understanding of unfamiliar phrasing.
- **What happens to a trail note?** The server accepts a phrase ID and a checkpoint ID. A friend’s timer remembers the latest eligible note at the start. The checkpoint is a fraction of that friend’s timer. Halfway is 30 seconds into a minute or 150 seconds into five minutes. The sender never needs to know the other person’s schedule.
- **What goes into a story?** The browser draws a PNG using the saved move, time, date and climb state. A move that crosses a peak shows the completed peak. The app shares only if the user chooses a destination.
- **How does hosting work?** Vercel serves the interface and runs two server functions. Private Blob storage holds each shared squad. Version checks and retries protect simultaneous updates. Gemini uses a server secret, with up to 12 generations per public IP and 60 overall per UTC day. My plan keeps working when AI is unavailable.
- **What are the limits?** Activity is self-reported. A lost browser session has no sign-in recovery. Friends can leave and remove their shared activity. For a larger rollout, test storage usage and add member management, invite revocation and incremental updates.
- **How would you test it?** Compare return on another day for pairs using a bonus versus pairs using plain shared logging. Ask participants if taking a turn felt like pressure. There are no field results yet.

## Practice making a change

Add a phrase to the end of `phrases` in `public/core.js`. Existing notes use array positions, so preserve the order. Restart the server so both server and browser know the new phrase. Run `node --test tests/*.test.mjs` and rebuild the offline version with `node scripts/portable.mjs`. For a simpler change, edit one cue inside `moves` and refresh.

Use this as a rehearsal guide. Only describe work you understand and actually performed as your own. Keep AI attribution and add any personal edits or feedback you gathered.
