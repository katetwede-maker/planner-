# Kate's Planner

A calm task planner: By EOD, REAcT, Work, Athletics, Wellness and Michael.

- Live at https://katetwede-maker.github.io/planner-/
- Sign-in and syncing use Firebase (project `kate-s-planner`). Tasks live in Firestore under each user's own account, protected by the Firestore rules. Nothing personal is stored in this repository.
- `widget/Planner-EOD-widget.js` is the By EOD home-screen widget for the Scriptable app on iPhone.
- Pocket tasks: Claude reads action items from Kate's Pocket recordings and adds them to `inbox/pocket.json`, encrypted with the planner's public key (`tools/pocket_inbox.py`). Only the signed-in planner can decrypt them; it files each one in the right section (Settings & data › Pocket tasks).
