#!/bin/zsh
# full rebuild of every audio asset (about 2 minutes; needs ffmpeg and a Kokoro speech server: KOKORO=host:port [PARAKEET=host:port])
cd ${0:a:h}/../..; node tools/audio/sfx.mjs & node tools/audio/voice.mjs &
for n in mech boot hangar tension foot drive boss victory ascent space finale; do node tools/audio/music.mjs $n & done; wait
node tools/audio/pack.mjs
