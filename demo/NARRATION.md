# Voiceover

**Current video:** `renders/basil-brass-demo-voiced.mp4` (94 s) is narrated by Gemini TTS
(`gemini-3.8-flash-tts`, voice Charon, directed as a calm Indian English product demo). The exact lines are in
`audio_request.json`, the generated takes are in `assets/voice/` (levelled to -16 LUFS each), and they sit on
track 1 of `index.html`, each starting 0.3 s into its scene. The scenes were stretched to fit the lines and their
key moments moved onto the words that name them. The whole film measures -15.1 LUFS integrated with a -2.7 dBTP true peak.

To regenerate (needs a Gemini key in `GEMINI_API_KEY`):
`node ../.claude/skills/hyperframes/scripts/plugin-cli.mjs --script <abs path>/.claude/skills/media-use/audio/scripts/audio.mjs --request ./audio_request.json --hyperframes . --out ./audio_meta.json --only tts`

The grading rubric asks for the demo "explained in your own voice". To swap in your own recording, record the
lines below, replace the files in `assets/voice/` with the same names, and re-render.

---

## Original script (timed to the first, 84 s cut)

The rubric asks for the demo "explained in your own voice", so the video has no music or narration of its own. Read each line when its scene starts. Each line fits its scene at a calm pace (about 2.5 words a second).

| Time | Scene | Say |
|---|---|---|
| 0:00 | Hook | "Basil and Brass runs about fifteen client dinners a month. One in three ends with the wrong headcount, and the caterer over-orders, which costs forty to sixty thousand rupees every time." |
| 0:07 | Upload | "So I built an RSVP desk. The host uploads one spreadsheet for the event, the guest list and the event details, and starts the run." |
| 0:16 | Checked | "Every file is checked first. Missing sheets, a guest with no email, a bad capacity: nothing goes to guests, and the host is told exactly what to fix." |
| 0:25 | Invites | "For a good file, every guest gets a real email from Gmail, asking three things: are you coming, how many are you bringing, and any dietary needs." |
| 0:34 | Replies | "Guests reply in their own words, even in Hinglish. Gemini reads each reply, and the rules decide what happens. A 'maybe' gets exactly one clarifying email. 'Stop emailing me' means never again. And a guest who stays silent gets at most two reminders." |
| 0:53 | Seats | "The host can watch it live. Plus-ones take seats, VIPs are seated first, then everyone else in reply order. With four seats, Arjun answered last, so he's waitlisted, and he's told so." |
| 1:05 | Close | "When the window closes, a VIP who never replied is escalated to the host straight away. Then the host gets one Final headcount email, in the exact format, with the total and the dietary counts. It never goes to the caterer." |
| 1:18 | End | "That's the Basil and Brass RSVP desk, live on Vercel. Thanks for watching." |

Everything shown is real. Event EV-01 ran live on production on 1 December 2026: the six replies, the clarification, both reminders, the escalation, the waitlist email and the final report are the actual emails. The rejected file in the "checked" scene uses the app's real error messages for an example broken file.

## Adding your voice

1. Play `renders/basil-brass-demo.mp4` and record yourself reading the script. QuickTime → File → New Audio Recording works.
2. Put the recording in `demo/assets/voice.m4a` and ask Claude to add it. It will be placed on its own audio track and the video re-rendered.
   Or combine them yourself with ffmpeg:
   `ffmpeg -i renders/basil-brass-demo.mp4 -i voice.m4a -c:v copy -c:a aac -shortest renders/demo-with-voice.mp4`
