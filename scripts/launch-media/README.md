# Launch video and pictures

Films the real examples of a running site and writes the launch material. No
recorded files belong in this folder.

```bash
pnpm site:build
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist/site
# In a second terminal:
node scripts/launch-media/record.mjs http://127.0.0.1:4173 /tmp/launch-media
```

The site must include `/blog/demos/stable-update/index.html`. You need `ffmpeg`,
the Inter and DejaVu Sans Mono fonts, and Playwright's Chromium. Pass
`--browser <path>` to use another Chromium.

| Result                                                                                | Size        |
| ------------------------------------------------------------------------------------- | ----------- |
| `launch-video.mp4`, no sound                                                          | 1920 x 1080 |
| `stable-update-loop.mp4`, one scene as a loop                                         | 1280 x 720  |
| `still-1-stable-update.png`, `still-2-service-map.png`, `still-3-knowledge-graph.png` | 1920 x 1080 |
| `still-4-agent-replay.png`                                                            | 1920 x 1080 |
| `poster.png`, the graph of the start page                                             | 1920 x 1080 |
| `social-card.png`                                                                     | 1200 x 630  |

## Change something

- [scenes.mjs](scenes.mjs) says what happens: page, clicks, captions and camera.
  Film one scene again with `--scene service-map`. The others are kept in the
  system's temporary folder.
- [stage.html](stage.html) draws the frame around it: captions, cursor and end
  card. Add `--compose-only` to see a change there without filming.
- [recorder.mjs](recorder.mjs) stops the page's clock and takes one screenshot
  for each 1/30 second, so a slow computer gives the same video.

The run in the agent replay is staged. Never call it a recording.

Look at the result before you use it, at full size and at 640 pixels wide.
