#!/bin/sh
# Films a cut of the reel at 3840x2160 and leaves it as reel.mp4 in the folder given: 1920x1080 at 60
# frames per second.
set -eu
out=$1
cut=${2:-sky-post/cuts/maps.cut}
size=${3:-3840x2160}
mkdir -p "$out"
rm -f "$out/reel.bgra" "$out/master.mkv"
mkfifo "$out/reel.bgra"
encoder=
# Without a film to read, as after a mistake in the cut, the encoder would wait for ever.
trap '[ -z "$encoder" ] || kill "$encoder" 2>/dev/null; rm -f "$out/reel.bgra" "$out/master.mkv" "$out"/pass*' EXIT

# Without these a player has to guess the colours, and most guess wrong at this size.
tags="-color_range tv -color_primaries bt709 -color_trc bt709 -colorspace bt709"
props="setsar=1,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709"

# Four pixels become one, and what falls between two of the 256 levels is dithered, so the night does
# not turn into bands.
ffmpeg -v error -y -f rawvideo -pixel_format bgra -video_size "$size" -framerate 60 -i "$out/reel.bgra" \
    -vf "scale=1920:1080:flags=bicubic+accurate_rnd+full_chroma_inp:out_color_matrix=bt709:out_range=tv:sws_dither=ed,format=yuv420p,$props" \
    -c:v libx264 -preset ultrafast -qp 0 $tags "$out/master.mkv" &
encoder=$!
./build/sky-post --reel "$out" --cut "$cut" --size "$size"
wait "$encoder"
encoder=

# The game mixes quietly, with room for its loudest moment. A phone needs more, and the rope and the
# landings a little more than the music they play under.
sound="[1:a]volume=8dB[effects];[2:a]volume=5dB[music];[effects][music]amix=inputs=2:normalize=0,alimiter=limit=0.8:level=false,aresample=48000:filter_size=64:phase_shift=10[mix]"

for pass in 1 2; do
    target="-an -f null -"
    [ "$pass" = 2 ] && target="-filter_complex $sound -map [mix] -c:a aac_at -b:a 320k -ac 2 -movflags +faststart $out/reel.mp4"
    ffmpeg -v error -y -i "$out/master.mkv" -i "$out/reel.wav" -i "$out/music.wav" -map 0:v -vf "$props" \
        -c:v libx264 -preset slow -profile:v high -level:v 4.2 -b:v 27M -maxrate 40M -bufsize 40M \
        -aq-mode 3 -bf 2 -g 60 -flags +cgop $tags -pass "$pass" -passlogfile "$out/pass" $target
done
