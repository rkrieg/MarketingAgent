# Maestro for Ads Manager

Shows Maestro's budget calls on the matching campaigns and ad sets in Meta Ads Manager. Read-only: it never clicks or changes anything in Meta. See `PLAN.md` → "Maestro in Ads Manager".

## Install (unpacked)

1. Open `chrome://extensions` and turn on **Developer mode** (top right).
2. Click **Load unpacked** and pick this `extension` folder.
3. Pin the Maestro icon, click it, and paste a personal key from Maestro's Claude page.
4. Open Ads Manager. Rows with a call today get a tag. Hover a tag for why; click it to keep the card open.

After changing a file here, click the reload icon on the extension in `chrome://extensions`, then reload the Ads Manager tab.

## Against a local Maestro

Run `npm run dev` (port 3000), then in the side panel's settings set the Maestro address to `http://localhost:3000`.
