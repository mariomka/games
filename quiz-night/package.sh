#!/bin/sh
set -eu

name='¡Lo tengo!'
app="build/$name.app"
resources="$app/Contents/Resources"
bin="$app/Contents/MacOS"
icons=build/Quiz.iconset
mkdir -p "$bin" "$resources/quiz-night/art" "$resources/quiz-night/questions" "$resources/sky-post/art" "$icons"

cp quiz-night/Info.plist "$app/Contents"
cp build/quiz-night "$bin/$name.new"
mv "$bin/$name.new" "$bin/$name"
cp quiz-night/art/*.png "$resources/quiz-night/art"
cp quiz-night/questions/*.tsv "$resources/quiz-night/questions"
cp sky-post/art/wood.png "$resources/sky-post/art"

for size in 16 32 128 256 512; do
    icon="$icons/icon_${size}x$size"
    sips -Z "$size" quiz-night/art/icon.png --out "$icon.png" >/dev/null
    sips -Z "$((size * 2))" quiz-night/art/icon.png --out "$icon@2x.png" >/dev/null
done
iconutil -c icns "$icons" -o "$resources/Quiz.icns"
plutil -lint "$app/Contents/Info.plist"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
printf '%s\n' "$app"
