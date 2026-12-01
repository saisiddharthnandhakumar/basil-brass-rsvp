# Review: Basil & Brass demo (94 s, 1920x1080, 30 fps, narrated)

**Creative calls**
- Built storyline A, "One dinner, start to finish": one real event (EV-01, run live on production on 1 Dec 2026), followed from upload to the Final headcount email.
- Storylines B (the executive's spreadsheet, before and after) and C (final email first) were not built; see STORYLINES.md.
- Narrated with Gemini TTS (voice Charon). HeyGen voices needed a paid Pro plan, so they weren't used. Scenes were stretched to fit each line (84 s → 94 s), and key moments land on their words.

**Real vs rebuilt**
- Real 2x captures of the live app: the home page, and the dashboard mid-run (countdown 3:36, seats 4 of 4, the projected waitlist).
- Rebuilt from the real message text in the database: the invite, the six replies and their readings, the escalation and the Final headcount email (the report lines are verbatim).
- An example broken file: the rejected-file panel uses the app's real error message formats. The cursor drag and the "Ready to send" state reproduce the real UI states.

**Measured**
- `hyperframes check` passes: 0 errors.
- Warnings kept on purpose:
  - (no sound warning any more: the Gemini voiceover is on track 1)
  - `text_below_floor`: small UI text inside the real screen captures and on the upload overlay. The key lines are at or above 28 px.
  - `data-hold` on four scenes, where the stillness is deliberate narration time.
- Looked at the review beat sheet and the seam strips. Fixed the long dark dip at upload→checked and the blank frame at replies→seats.
- Audio was measured, not heard: -15.1 LUFS integrated, -2.7 dBTP true peak, voice only (no music bed).

**Weakest shot**
- The seats scene: a push onto a static capture. With more time I'd rebuild the seat squares filling party by party (VIP first) instead of ringing the waitlist line.
