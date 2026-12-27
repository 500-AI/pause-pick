# Pause Pick

A small offline editor for checking pauses before you shorten them. Listen to each splice, keep the beats that matter, and save a WAV. The editor runs in your browser, with no service, API key, analytics, or external assets.

![Pause Pick desktop showing two detected gaps in a ten-second keyboard recording](review-1280.png)

## Try it

Download and extract the folder. Open `index.html` directly in a modern browser with `style.css` and `app.js` alongside it. No build step is needed. You can disconnect from the internet before opening it.

1. Try **Original** and **Edited** with the built-in synthetic keyboard clip. Press the same button again to stop playback.
2. Use the play button beside a gap to hear your decision in context. The preview includes up to 0.8 seconds on each side of the edit.
3. Uncheck a pause to preserve it completely. Set **Leave per gap** to adjust the total amount of quiet time that remains in each selected gap.
4. Choose **Open audio** or drop your own recording onto the page. Listen for quiet syllables or breaths and adjust **Below** and **At least** if needed. Changing either detection setting resets your gap selections.
5. **Save WAV** downloads the edited audio. The source file stays untouched. Unsaved edits disappear on reload.

| Keyboard demo | Result |
| --- | ---: |
| Original, with 1.4 s and 1.8 s pauses | 10.0 s |
| Leave 0.20 s in each gap | 7.2 s |
| Keep the first pause in full, leave 0.20 s in the second | 8.4 s |
| Remove both pauses entirely | 6.8 s |

## How it works

The editor checks the peak amplitude in successive 10 ms windows across **both** channels. At the defaults, a gap must stay below −48 dBFS for at least 450 ms. The selected gap is shortened from its center, leaving 100 ms on each side. Entirely quiet clips are preserved. Leading and trailing pauses may also be selected. The waveform shows original positions throughout playback.

This is a level detector. It cannot tell a quiet word from room tone. Loud background noise can hide pauses, and raising the threshold too far may remove soft sounds. There is no crossfade. Check each edit before using it in production.

- Input formats depend on the browser's decoder. Try PCM WAV for best compatibility.
- Supports mono or stereo clips up to five minutes and 32 MiB. Audio is decoded in memory, so start with shorter clips on mobile.
- The original preview, edited preview and download use 48 kHz, 16-bit PCM WAV. Decoding may resample the input. The export contains audio only.
- Tested in desktop Chrome, including viewport widths of 390 and 320 pixels. [Mobile layout](review-390.png).

## Development checks

The application itself has no package dependencies. For the optional regression tests, install Playwright and its Chromium browser in a development environment, then run:

```sh
node tests/browser.cjs
```

Set `CHROME=1` to use an installed Chrome browser. Optionally set `REVIEW` to an existing directory to save screenshots. The tests load the app over a local file URL, fail on outbound HTTP requests, exercise each preview and the gap controls, inspect downloaded WAV sample counts, and verify a stereo fixture with sound only on the right, a fully silent clip, and a malformed file.
