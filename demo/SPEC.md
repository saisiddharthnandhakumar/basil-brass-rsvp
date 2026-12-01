GOAL:    a grader watching once can say what the app does, that it really emails people, and that every brief rule (reminders, one clarification, opt-out, capacity, VIP first, waitlist, escalation, exact report) is handled.
OUTPUT:  HyperFrames, 1920 x 1080, 30 fps
TIME:    88 s x 30 = 2640 frames. No music. A picture track for the student's voiceover (NARRATION.md).
LOOK:    ground #f7f9f7 (the app's), panels #ffffff with a 1 px #e4e7e4 edge, ink #111a14, muted #59625b.
         Accent basil #2f6e3b: only on what the system decides (a reading stamp, a seat, the final total). Brass #b08a3e only in the mark.
         Hook and end card on a full basil field #2f6e3b with #f7f9f7 type.
         Display: DM Sans 700, 96–120 px, tracking -0.03em. Body: DM Sans 500, 30–40 px. Report text: system mono 30 px (it is the real email body).
         Medium: the real product. Screens are 2x captures of the live app. Emails and reply cards are rebuilt from the real message text in the database, as white sheets 1 px edged, radius 12.
         No shadows except a 0 24px 48px rgba(17,26,20,.10) under a card while it is moving forward.
OBJECTS: the spreadsheet file chip (xlsx glyph and real filename), the dropzone, the Start RSVP run button, email cards (From, Subject, body),
         reply cards (guest name and ID, their words in quotes, the reading stamp), seat squares (VIP dark basil, guest basil, plus-one pale), the cursor (white arrow, 1.5 px ink edge, 64 px).
MOTION:  arrivals expo.out 0.6–0.9 s; camera power2.inOut 0.8–1.2 s; exits power3.in, 40% shorter. Stagger list items 0.08 s.
         Titles: per word, blur 6 px → 0 and opacity 0 → 1, 0.13 s each, 0.07 s apart; once landed they hold still.
SHOTS:
  s1 hook       0–7    basil field: "One event in three" / "gets the wrong headcount" / "₹40,000–60,000 of food, every time". Line 3 lands at 3.2 s. Exits by flooding to the app ground.
  s2 upload     7–18   the real home page, full frame. The cursor carries the file chip into the dropzone; the camera pushes 1.7× onto the dropzone; the chip settles in; the cursor clicks "Start RSVP run"; zoom through the button.
  s3 checked    18–27  a bad file first: the real rejection list (row and guest named), with "No emails went to guests" stamped. Line: "Checked before anyone is emailed".
  s4 invites    27–36  six guest rows (real names) fold into six email cards, all with the real subject "[EV-01] RSVP: Annual Client Dinner". One opens: the three questions.
  s5 replies    36–58  six reply cards in their real words, each stamped with its reading. G002's "maybe" gets the one clarifying email, then "Yes, I'll be there. Just me." G006's stop is stamped "Never emailed again". G005 is silent and gets Reminder 1 and Reminder 2.
  s6 seats      58–70  the real live dashboard; push 1.8× onto Seats: 4 of 4, "Would be waitlisted: G002". Line: "VIPs first, then reply order".
  s7 close      70–83  the countdown hits 0:00. The ESCALATION [G005] email lands, then the Final headcount email types its real lines; the total "4" and the dietary lines get the accent. Line: "One email to the host. Never the caterer."
  s8 end        83–88  basil field, the mark draws in, "Basil & Brass RSVP desk" and the live URL. Hold 2.5 s.
BANNED:  dark void, glow, particles, gradients, glass; three cards in a row; a title over a dimmed screenshot; the logo docked in a corner; every element fading and sliding up; text moving while read; invented UI or numbers.
QA:      t=4 (hook readable), t=12 (dropzone at 1.7×, text ≥ 28 px), t=22 (rejection list readable), t=33 (subject readable), t=48 (reading stamps readable), t=64 (seat squares and the waitlist line readable), t=79 (the report fully readable), t=86 (URL readable).
