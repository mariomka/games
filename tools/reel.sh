#!/bin/sh
# Films the reel at 3840x2160 and makes two films of it in the folder given, both at 60 frames per
# second: reel.mp4, 1920x1080, and reel-light.mp4, 1280x720 and under 15 MB.
set -eu
out=$1
size=${2:-3840x2160}
mkdir -p "$out"
rm -f "$out/reel.bgra" "$out/master.mkv"
mkfifo "$out/reel.bgra"
trap 'rm -f "$out/reel.bgra" "$out/master.mkv" "$out"/pass*' EXIT

# Without these a player has to guess the colours, and most guess wrong at this size.
tags="-color_range tv -color_primaries bt709 -color_trc bt709 -colorspace bt709"
props="setsar=1,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709"

# Four pixels become one, and what falls between two of the 256 levels is dithered, so the night does
# not turn into bands.
ffmpeg -v error -y -f rawvideo -pixel_format bgra -video_size "$size" -framerate 60 -i "$out/reel.bgra" \
    -vf "scale=1920:1080:flags=bicubic+accurate_rnd+full_chroma_inp:out_color_matrix=bt709:out_range=tv:sws_dither=ed,format=yuv420p,$props" \
    -c:v libx264 -preset ultrafast -qp 0 $tags "$out/master.mkv" &
encoder=$!
./build/sky-post --reel "$out" --size "$size"
wait "$encoder"

# The game mixes quietly, with room for its loudest moment. A phone needs more.
sound="volume=5dB,alimiter=limit=0.84:level=false,aresample=48000:filter_size=64:phase_shift=10"

# encode NAME FILTER RATE PEAK SOUND_RATE
encode() {
    for pass in 1 2; do
        target="-an -f null -"
        [ "$pass" = 2 ] && target="-map 1:a -af $sound -c:a aac_at -b:a $5 -ac 2 -movflags +faststart $out/$1.mp4"
        ffmpeg -v error -y -i "$out/master.mkv" -i "$out/reel.wav" -map 0:v -vf "$2$props" \
            -c:v libx264 -preset slow -profile:v high -level:v 4.2 -b:v "$3" -maxrate "$4" -bufsize "$4" \
            -aq-mode 3 -bf 2 -g 60 -flags +cgop $tags -pass "$pass" -passlogfile "$out/pass-$1" $target
    done
}
encode reel "" 24600k 40M 320k
encode reel-light "scale=1280:720:flags=lanczos+accurate_rnd:sws_dither=ed," 3550k 8M 160k
