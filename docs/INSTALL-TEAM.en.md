# GTM QA Checker 0.5.0: install and link to the Tracking Hub

One page. Do this once per Chrome profile. It takes about five minutes.

## 1. Install

1. Unzip `gtm-qa-checker-0.5.0.zip` into a folder that stays where it is, for example `C:\Tools\gtm-qa-checker`. The folder must contain `manifest.json` directly.
2. Open `chrome://extensions` and turn on "Developer mode" (top right).
3. Click "Load unpacked" and choose that folder.
4. Open or reload tagmanager.google.com. The purple "QA" button appears bottom right.

Already have an older version? Unzip the new ZIP into the same folder (replace all files), click the reload arrow on "GTM QA Checker" in `chrome://extensions`, then reload the GTM tab. Settings and exceptions are kept.

## 2. Paste the setup text

1. In your own Chrome profile, signed in with your own account, open the Tracking Hub and go to the page "Link the extension" (German: "Extension koppeln", address ends with `/extension-koppeln`).
2. Click "Copy setup text". The text is the same for everyone and holds the Hub address and its public key. Nothing is typed by hand.
3. In the profile where the extension runs: QA button, tab "Settings", field "Tracking Hub: setup text". Paste it there.
4. The extension then shows "Set up for" followed by the Hub host.

## 3. Link

1. In "Settings" turn on the switch "Tracking Hub: send 'not an error' and thumb markings to the team's knowledge base and fetch the team's markings".
2. Click "Link with the Tracking Hub". The extension shows a code with 8 characters. A code is valid for 10 minutes.
3. On the Hub page "Link the extension", type the code into "Code from the extension" and click "Confirm link". The page says "You are linking as" with your address before you confirm.
4. Go back to the extension.

Good to know:

- Each Chrome profile is linked separately. If you work in several profiles (for example reports@ and a second shared one), link each of them once. All of them run under your name.
- The Google account of the profile does not matter. What counts is who confirms the code in the Hub.
- A shared account (reports@) cannot confirm a code in the Hub. Confirm with your own Hub login.
- To stop a profile: Hub page "Link the extension", list "My links", disconnect that row.

## 4. How you see that it works

- "Settings" shows "Tracking Hub: linked as" with your address.
- On the Hub page the link appears under "My links", and "Picked up" is filled.
- Open a container, tab "QA", run the check. Below the result there is a line that starts with "Tracking Hub:".
- Mark a finding as "Not an error" and give a reason. The extension answers "Sent to the Tracking Hub." A colleague who is linked sees the finding hidden with your name, the date and your reason.
- If it says "Not sent to the Tracking Hub yet", the marking waits in the outbox and is handed in later. Nothing is lost.

## Rules while we test

- Test markings start the reason with `TEST`.
- With the Hub switch on, a marking counts for the whole team. Always give the reason.
- The extension only reads in Tag Manager. It never saves or publishes.

## What the extension stores and sends

- Settings and exceptions stay locally in the Chrome profile (chrome.storage.local). There is no AI API key in the
  extension any more: AI (summary, Preview review) runs through the Tracking Hub with the device password of the link.
  Before it goes there, e-mails, phone numbers, code, secret and personal fields and URL queries are removed. The Hub
  decides whether AI is on and how many requests a person has per day.
- The device password from the link to the Hub stays stored in the profile for good, until the link is disconnected in the Hub (page "Link the extension", list "My links"). That is why each profile is linked only once.
- Something goes to the Hub only with the Tracking Hub switch on:
  - "Not an error" and thumb markings, with the reason,
  - after a full QA run (not with "only changed"), per rule only the number of findings with the container id (GTM-...), the rule state and the extension version. No tag names, no values, no reasons.
- With the switch off nothing is sent or fetched.

## Problems

- "That is not a setup text from the Tracking Hub": copy it again from the Hub page.
- "Linking did not work": start again with "Link with the Tracking Hub". The old code is void.
- "The Hub does not know this code, or it has expired": ask the extension for a new code.
- Anything else: tell Daniel or Jaro, with the container, what you clicked and the message you saw. [?] The channel for error reports is not decided yet.
