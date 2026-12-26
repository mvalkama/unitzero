#!/bin/bash
# tools/sheet2.sh out name1 name2 ... -> 2-column contact sheet of shots/p_<name>.png
cd "$(dirname "$0")/../shots"; o=$1; shift; n=$#; a=(); f=""; g=""; l=""; i=0
for x in "$@"; do a+=(-i "p_$x.png"); f+="[$i]scale=800:-1[s$i];"; g+="[s$i]"; l+="$(( (i%2)*800 ))_$(( (i/2)*450 ))|"; i=$((i+1)); done
ffmpeg -y -loglevel error "${a[@]}" -filter_complex "${f}${g}xstack=inputs=${n}:layout=${l%|}:fill=black" "$o.png"
