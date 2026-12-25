#!/bin/sh
# Films the reel at 3840x2160 and makes reel.mp4, 1920x1080 at 60 frames per second, in the folder given.
set -eu
out=$1
size=${2:-3840x2160}
mkdir -p "$out"
rm -f "$out/reel.bgra" "$out/reel.wav" "$out/picture.mp4"
mkfifo "$out/reel.bgra"
trap 'rm -f "$out/reel.bgra"' EXIT

# Fewer pixels are averaged from more, and what is left between two of the 256 levels is dithered, so
# the night does not turn into bands.
ffmpeg -v error -y -f rawvideo -pixel_format bgra -video_size "$size" -framerate 60 -i "$out/reel.bgra" \
    -vf "scale=1920:1080:flags=bicubic+accurate_rnd+full_chroma_inp:out_color_matrix=bt709:out_range=tv:sws_dither=ed,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709" \
    -c:v libx264 -preset slow -profile:v high -level:v 4.2 -crf 12 -maxrate 50M -bufsize 62M -aq-mode 3 -bf 2 -g 60 -flags +cgop \
    -color_range tv -color_primaries bt709 -color_trc bt709 -colorspace bt709 "$out/picture.mp4" &
encoder=$!
./build/sky-post --reel "$out" --size "$size"
wait "$encoder"

# The game mixes quietly, with room for its loudest moment. A phone needs more.
ffmpeg -v error -y -i "$out/picture.mp4" -i "$out/reel.wav" -map 0:v -map 1:a -c:v copy \
    -af "volume=5dB,alimiter=limit=0.84:level=false,aresample=48000:filter_size=64:phase_shift=10" \
    -c:a aac_at -b:a 320k -ac 2 -movflags +faststart "$out/reel.mp4"
rm "$out/picture.mp4"
