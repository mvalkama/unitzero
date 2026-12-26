#!/bin/zsh
# contact sheet of spectrograms: tools/audio/sheet.sh out.png name name ... (log-less, 0-24k left..., stop kHz via STOP)
out=$1; shift; d=${0:a:h}/../../node_modules/.cache/mechaudio; t=$(mktemp -d); i=0
for n in $@; do ffmpeg -v error -y -i $d/$n.wav -lavfi "aformat=channel_layouts=mono,showspectrumpic=s=560x220:legend=0:fscale=log:start=20:stop=${STOP:-20000}:scale=log:drange=75" $t/$(printf %03d $i).png; echo "$i $n"; i=$((i+1)); done
ffmpeg -v error -y -framerate 1 -i $t/%03d.png -vf "tile=${COLS:-3}x$(( (i+${COLS:-3}-1)/${COLS:-3} )):padding=6:color=white" -frames:v 1 $out
