# Webtoon bilingual double-tap

A small userscript for reading [WEBTOON](https://www.webtoons.com) comics in a language you are
learning. Double-tap a panel and the same spot opens in a second language: English, or Spanish if
you read in English. Double-tap again and you are back.

Optionally, **➕** saves the panel you tapped to [Memory Journeys](https://www.memory-journeys.com)
as a picture to remember the word by. See the article
[Every story is a journey](https://www.memory-journeys.com/posts/quick-add-from-any-site)
([en español](https://www.memory-journeys.com/es/posts/quick-add-from-any-site)).

## Install

1. Get a userscript manager:
   - **iPhone / iPad**: [Userscripts](https://apps.apple.com/app/userscripts/id1463298887) (free).
     Turn it on in Settings → Apps → Safari → Extensions, and allow it on webtoons.com.
   - **Computer**: [Tampermonkey](https://www.tampermonkey.net) or
     [Violentmonkey](https://violentmonkey.github.io).
2. Open **[webtoon-bilingual.user.js](https://github.com/memory-journeys/webtoon-bilingual/raw/main/webtoon-bilingual.user.js)**.
   Your userscript manager shows the code and asks to install it. On iPhone, tap **aA** →
   **Userscripts** → **Install**.
3. Open an episode on webtoons.com. On a phone, choose **aA → Request Desktop Website**: the phone
   version shows only part of each episode and keeps sending you to the app.

## Use

- **Double-tap** a panel (double-click on a computer): the same spot in the second language.
- **Double-tap again** or **✕**: back where you were.
- **📌 Fix**: if the second language shows a slightly different spot, scroll it to the right one and tap
  📌 Fix. It is remembered for that episode.
- **➕**: saves the panel to Memory Journeys (you must be signed in there in the same browser).

- **EN / ES tag**: tap it to choose the second language (kept per reading language).

Other series: the first time, the script asks for the series number in the second language. Open
the series in that language on webtoons.com and copy the number after `title_no=` in the address.
*Omniscient Reader* in English and Spanish is already known.

## What the script can do

It is one readable file with no dependencies and no special permissions (`@grant none`).

- **Runs only** on WEBTOON's reading pages (`webtoons.com/*/viewer`).
- **Reads** the second language's version of the episode you are on, from webtoons.com, as your browser
  would. It shows only what WEBTOON shows you anyway; it doesn't unlock anything.
- **Remembers** in your browser (`localStorage` on webtoons.com): 📌 Fix corrections and the
  series numbers you entered, and your choice of second language. Nothing is sent anywhere.
- **Sends a picture only when you tap ➕**: it cuts out the panel, opens
  `https://www.memory-journeys.com/quick-add` and hands the picture to that page only. Nothing else
  is sent: no browsing history, no WEBTOON account data.
- **No tracking, no analytics, no other servers.**

## How it finds the same spot

A WEBTOON episode is one tall strip of pictures, cut into slices. Different languages are cut
differently (the Spanish one also starts with a warning picture), but under the slices it is the
same strip: a point N pixels down in one language is N pixels down in the other. The script reads
the second language's list of pictures, shows them in a layer above the page, and scrolls it to the
same point. Checked on *Omniscient Reader* (Spanish ↔ English); other series may need 📌 Fix.

## License

MIT. Not affiliated with WEBTOON or NAVER.
